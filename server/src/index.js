const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const dotenv = require('dotenv');
const path = require('path');
const pool = require('./config/db');
const submissionWatcher = require('./services/submissionWatcher');

dotenv.config();

const app = express();
const server = http.createServer(app);

// Socket.io for Real-time Duels & Challonge Brackets
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
const authRoutes = require('./routes/authRoutes');
const duelRoutes = require('./routes/duelRoutes');
const tournamentRoutes = require('./routes/tournamentRoutes');
const userRoutes = require('./routes/userRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/duels', duelRoutes);
app.use('/api/tournaments', tournamentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Health Check Endpoint (Essential for AWS EC2 Target Group / Elastic Load Balancer)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    platform: '3adela (عديلة)',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Active duel countdowns map: roomId -> { countdownTimer, seconds }
const duelRooms = new Map();

// Real-time WebSocket Event Handlers
io.on('connection', (socket) => {
  console.log(`[Socket.io] Player connected: ${socket.id}`);

  // 1. Join a duel match room
  socket.on('join_duel_room', async ({ roomId, user }) => {
    socket.join(`room_${roomId}`);
    console.log(`[Socket.io] User ${user?.username || socket.id} joined duel room_${roomId}`);

    try {
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar
         FROM matches m
         LEFT JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ?`,
        [roomId]
      );
      if (matches.length > 0) {
        const match = matches[0];
        let problems = [];
        try {
          problems = typeof match.problem_tags === 'string' ? JSON.parse(match.problem_tags) : match.problem_tags;
        } catch (e) {
          problems = [{ id: 'p_1', name: match.problem_name, contestId: match.cf_contest_id, index: match.cf_index, rating: match.problem_rating, url: match.problem_url }];
        }
        // Broadcast updated state to all in room so player 2 appears immediately
        io.to(`room_${roomId}`).emit('match_state_updated', { ...match, problems });
      }
    } catch (e) {
      console.error('[Socket Join Sync Error]', e);
    }
  });

  // 2. Real-time Ready Toggle & 5-Second Countdown
  socket.on('toggle_ready', async ({ roomId, userId, isReady }) => {
    try {
      const [matches] = await pool.query('SELECT * FROM matches WHERE id = ?', [roomId]);
      if (matches.length === 0) return;
      const match = matches[0];

      let p1Ready = Boolean(match.p1_ready);
      let p2Ready = Boolean(match.p2_ready);

      if (match.player1_id === userId) {
        p1Ready = Boolean(isReady);
        await pool.query('UPDATE matches SET p1_ready = ? WHERE id = ?', [p1Ready, roomId]);
      } else if (match.player2_id === userId) {
        p2Ready = Boolean(isReady);
        await pool.query('UPDATE matches SET p2_ready = ? WHERE id = ?', [p2Ready, roomId]);
      }

      // Broadcast ready status update to both players
      io.to(`room_${roomId}`).emit('ready_status_changed', { p1Ready, p2Ready });

      // Check if BOTH are ready and player 2 exists and match hasn't started yet
      if (p1Ready && p2Ready && match.player2_id && !match.start_time) {
        let roomData = duelRooms.get(String(roomId));
        if (!roomData) {
          roomData = { countdownTimer: null };
          duelRooms.set(String(roomId), roomData);
        }

        if (!roomData.countdownTimer) {
          let count = 5;
          io.to(`room_${roomId}`).emit('duel_countdown_tick', { secondsLeft: count });

          roomData.countdownTimer = setInterval(async () => {
            count -= 1;
            if (count > 0) {
              io.to(`room_${roomId}`).emit('duel_countdown_tick', { secondsLeft: count });
            } else {
              clearInterval(roomData.countdownTimer);
              roomData.countdownTimer = null;
              duelRooms.delete(String(roomId));

              // Match officially starts!
              await pool.query('UPDATE matches SET start_time = NOW() WHERE id = ?', [roomId]);

              // Fetch updated match with problems to reveal
              const [updated] = await pool.query(
                `SELECT m.*, 
                        u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                        u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar
                 FROM matches m
                 LEFT JOIN users u1 ON m.player1_id = u1.id
                 LEFT JOIN users u2 ON m.player2_id = u2.id
                 WHERE m.id = ?`,
                [roomId]
              );

              if (updated.length > 0) {
                const updatedMatch = updated[0];
                let problems = [];
                try {
                  problems = typeof updatedMatch.problem_tags === 'string' ? JSON.parse(updatedMatch.problem_tags) : updatedMatch.problem_tags;
                } catch (e) {
                  problems = [{ id: 'p_1', name: updatedMatch.problem_name, contestId: updatedMatch.cf_contest_id, index: updatedMatch.cf_index, rating: updatedMatch.problem_rating, url: updatedMatch.problem_url }];
                }
                io.to(`room_${roomId}`).emit('duel_started', {
                  startTime: updatedMatch.start_time,
                  match: { ...updatedMatch, problems }
                });
              }
            }
          }, 1000);
        }
      } else {
        // One player became not-ready -> cancel any pending countdown
        const roomData = duelRooms.get(String(roomId));
        if (roomData && roomData.countdownTimer) {
          clearInterval(roomData.countdownTimer);
          roomData.countdownTimer = null;
          duelRooms.delete(String(roomId));
          io.to(`room_${roomId}`).emit('duel_countdown_cancelled', {
            message: 'تم إلغاء العد التنازلي لإلغاء أحد المتنافسين الاستعداد.'
          });
        }
      }
    } catch (e) {
      console.error('[Socket Toggle Ready Error]', e);
    }
  });

  // 3. Real-time chat inside duel room (persisted in DB)
  socket.on('duel_chat_message', async ({ roomId, userId, sender, text }) => {
    if (!text || !roomId) return;
    try {
      await pool.query(
        'INSERT INTO duel_messages (match_id, sender_id, sender_name, message) VALUES (?, ?, ?, ?)',
        [roomId, userId || null, sender || 'مبارز', text]
      );
    } catch (e) {
      console.error('[Chat Insert Error]', e.message);
    }

    io.to(`room_${roomId}`).emit('new_chat_message', {
      sender,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  // 4. Leave Room Event
  socket.on('leave_duel_room', ({ roomId, userId, username }) => {
    socket.leave(`room_${roomId}`);
    const roomData = duelRooms.get(String(roomId));
    if (roomData && roomData.countdownTimer) {
      clearInterval(roomData.countdownTimer);
      roomData.countdownTimer = null;
      duelRooms.delete(String(roomId));
      io.to(`room_${roomId}`).emit('duel_countdown_cancelled', {
        message: `${username || 'الخصم'} غادر الغرفة.`
      });
    }
    socket.to(`room_${roomId}`).emit('player_left', { userId, username });
  });

  // 5. Submission notification event
  socket.on('duel_submission_event', ({ roomId, player, verdict, status }) => {
    io.to(`room_${roomId}`).emit('submission_status_updated', {
      player,
      verdict,
      status
    });
  });

  // 6. Bracket match advancement broadcast
  socket.on('bracket_updated', ({ tournamentId, matchId, winnerName }) => {
    io.emit('live_bracket_changed', { tournamentId, matchId, winnerName });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Player disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`=================================================`);
  console.log(` ⚔️  3adela Arena Server running on port ${PORT}  ⚔️`);
  console.log(`   Philosophy: "عديلة • خلصت" (Fair CP Duels)   `);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'} `);
  console.log(`   Health Check: http://localhost:${PORT}/api/health `);
  console.log(`=================================================`);

  // Start background Codeforces live submission watcher
  submissionWatcher.setIo(io);
  submissionWatcher.start(3500);
});

module.exports = { app, server, io };


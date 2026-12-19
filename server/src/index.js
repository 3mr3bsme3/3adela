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
app.use(express.json({ limit: '2mb' }));
app.set('io', io);
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
const authRoutes = require('./routes/authRoutes');
const duelRoutes = require('./routes/duelRoutes');
const tournamentRoutes = require('./routes/tournamentRoutes');
const userRoutes = require('./routes/userRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const teamDuelRoutes = require('./routes/teamDuelRoutes');
const rankedDuelRoutes = require('./routes/rankedDuelRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/duels', duelRoutes);
app.use('/api/team-duels', teamDuelRoutes);
app.use('/api/tournaments', tournamentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ranked', rankedDuelRoutes);

// Health Check Endpoint (Essential for AWS EC2 Target Group / Elastic Load Balancer)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    platform: '3adela (عديلة)',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Serve built React SPA static files when running inside Docker / ECS
const clientDistPath = path.join(__dirname, '../../client/dist');
const fs = require('fs');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

// Active duel countdowns map: roomId -> { countdownTimer, seconds }
const duelRooms = new Map();

// Ranked Matchmaker (in-memory queue)
const rankedMatchmaker = require('./services/rankedMatchmaker');

// Real-time WebSocket Event Handlers
io.on('connection', (socket) => {
  console.log(`[Socket.io] Player connected: ${socket.id}`);

  // 1. Join a duel match room
  socket.on('join_duel_room', async ({ roomId, user }) => {
    socket.join(`room_${roomId}`);
    socket.data.duelRoomId = roomId;
    socket.data.user = user;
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
  socket.on('leave_duel_room', async ({ roomId, userId, username }) => {
    socket.leave(`room_${roomId}`);
    socket.data.duelRoomId = null;

    const roomData = duelRooms.get(String(roomId));
    if (roomData && roomData.countdownTimer) {
      clearInterval(roomData.countdownTimer);
      roomData.countdownTimer = null;
      duelRooms.delete(String(roomId));
      io.to(`room_${roomId}`).emit('duel_countdown_cancelled', {
        message: `${username || 'المنافس'} غادر الغرفة.`
      });
    }

    // Broadcast player_left to remaining members in the room
    socket.to(`room_${roomId}`).emit('player_left', { userId, username });

    // If match was in progress and has 2 players, award win to remaining player!
    try {
      const [existingMatches] = await pool.query('SELECT * FROM matches WHERE id = ?', [roomId]);
      if (existingMatches.length > 0) {
        const match = existingMatches[0];
        if (match.result === 'in_progress' && (match.start_time || match.player2_id) && userId && match.player2_id) {
          await submissionWatcher.concludeByForfeit(roomId, userId, io);
        }
      }
    } catch (forfeitErr) {
      console.error('[Socket Forfeit On Leave Error]', forfeitErr);
    }

    // Fetch refreshed match state from DB to sync player slots and emit match_state_updated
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
        io.to(`room_${roomId}`).emit('match_state_updated', { ...match, problems });
      }
    } catch (e) {
      console.error('[Socket Leave Sync Error]', e);
    }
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

  // Tournament Spectator Events
  socket.on('join_tournament_spectator', ({ tournamentId, user }) => {
    socket.join(`tournament_${tournamentId}`);
    socket.data.tourneyId = tournamentId;
    socket.data.tourneySpectator = user;
    io.to(`tournament_${tournamentId}`).emit('spectator_joined', { tournamentId, user });
  });

  socket.on('leave_tournament_spectator', ({ tournamentId, user }) => {
    socket.leave(`tournament_${tournamentId}`);
    io.to(`tournament_${tournamentId}`).emit('spectator_left', { tournamentId, user });
  });

  // 7. LiveKit & WebRTC Media Signaling (Camera, Mic, Screen Share)
  socket.on('join_media_room', ({ roomId, userId }) => {
    if (!roomId) return;
    if (userId && !socket.data.user) {
      socket.data.user = { id: userId };
    }
    socket.join(`media_room_${roomId}`);
    socket.to(`media_room_${roomId}`).to(`room_${roomId}`).to(`team_room_${roomId}`).emit('peer_joined_media', {
      roomId,
      userId: userId || socket.data.user?.id
    });
  });

  socket.on('media_signal', ({ roomId, senderId, targetUserId, signal, type }) => {
    socket.to(`media_room_${roomId}`).to(`room_${roomId}`).to(`team_room_${roomId}`).emit('media_signal', {
      senderId: senderId || socket.data.user?.id,
      senderName: socket.data.user?.display_name || socket.data.user?.username,
      targetUserId,
      signal,
      type
    });
  });

  socket.on('media_state_changed', ({ roomId, userId, isCameraOn, isMicOn, isScreenShareOn }) => {
    io.to(`media_room_${roomId}`).to(`room_${roomId}`).to(`team_room_${roomId}`).emit('media_state_updated', {
      userId,
      isCameraOn,
      isMicOn,
      isScreenShareOn
    });
  });

  // =========================================================================
  // TEAM DUELS WEBSOCKET HANDLERS
  // =========================================================================
  socket.on('join_team_duel_room', async ({ roomId, user }) => {
    socket.join(`team_room_${roomId}`);
    socket.data.teamDuelId = roomId;
    socket.data.user = user;

    try {
      const teamDuelController = require('./controllers/teamDuelController');
      const mockReq = { params: { id: roomId } };
      const mockRes = {
        json: (data) => {
          io.to(`team_room_${roomId}`).emit('team_duel_state_updated', data);
        },
        status: () => mockRes
      };
      await teamDuelController.getTeamDuelDetails(mockReq, mockRes);
    } catch (e) {
      console.error('[Socket Join Team Duel Error]', e);
    }
  });

  socket.on('team_duel_toggle_ready', async ({ roomId, userId, isReady }) => {
    try {
      await pool.query(
        'UPDATE team_duel_members SET is_ready = ? WHERE team_duel_id = ? AND user_id = ?',
        [Boolean(isReady), roomId, userId]
      );

      const [members] = await pool.query(
        'SELECT team_idx, is_ready FROM team_duel_members WHERE team_duel_id = ?',
        [roomId]
      );
      const [duels] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [roomId]);
      if (duels.length === 0) return;
      const duel = duels[0];

      const distinctTeams = new Set(members.map(m => m.team_idx));
      const allReady = members.length >= 2 && distinctTeams.size >= 2 && members.every(m => Boolean(m.is_ready));

      const teamDuelController = require('./controllers/teamDuelController');
      const mockReq = { params: { id: roomId } };
      const mockRes = {
        json: (data) => {
          io.to(`team_room_${roomId}`).emit('team_duel_state_updated', data);
        },
        status: () => mockRes
      };
      await teamDuelController.getTeamDuelDetails(mockReq, mockRes);

      if (allReady && !duel.start_time) {
        let roomData = duelRooms.get(`team_${roomId}`);
        if (!roomData) {
          roomData = { countdownTimer: null };
          duelRooms.set(`team_${roomId}`, roomData);
        }

        if (!roomData.countdownTimer) {
          let count = 5;
          io.to(`team_room_${roomId}`).emit('team_duel_countdown_tick', { secondsLeft: count });

          roomData.countdownTimer = setInterval(async () => {
            count -= 1;
            if (count > 0) {
              io.to(`team_room_${roomId}`).emit('team_duel_countdown_tick', { secondsLeft: count });
            } else {
              clearInterval(roomData.countdownTimer);
              roomData.countdownTimer = null;
              duelRooms.delete(`team_${roomId}`);

              // Match officially starts!
              await pool.query('UPDATE team_duels SET start_time = NOW() WHERE id = ?', [roomId]);
              io.to(`team_room_${roomId}`).emit('team_duel_started', {
                startTime: new Date().toISOString()
              });
              await teamDuelController.getTeamDuelDetails(mockReq, mockRes);
            }
          }, 1000);
        }
      } else {
        const roomData = duelRooms.get(`team_${roomId}`);
        if (roomData && roomData.countdownTimer) {
          clearInterval(roomData.countdownTimer);
          roomData.countdownTimer = null;
          duelRooms.delete(`team_${roomId}`);
          io.to(`team_room_${roomId}`).emit('team_duel_countdown_cancelled', {
            message: 'تم إلغاء العد التنازلي لإلغاء أحد الأعضاء الاستعداد.'
          });
        }
      }
    } catch (e) {
      console.error('[Socket Team Ready Error]', e);
    }
  });

  socket.on('team_duel_chat_message', async ({ roomId, teamIdx, sender, text }) => {
    if (!text || !roomId) return;
    try {
      await pool.query(
        'INSERT INTO team_duel_messages (team_duel_id, team_idx, sender_name, message) VALUES (?, ?, ?, ?)',
        [roomId, teamIdx ?? -1, sender || 'مبارز', text]
      );
    } catch (e) {
      console.error('[Team Chat Insert Error]', e.message);
    }

    io.to(`team_room_${roomId}`).emit('team_duel_new_chat', {
      teamIdx: teamIdx ?? -1,
      sender,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  socket.on('leave_team_duel_room', async ({ roomId, userId, username }) => {
    socket.leave(`team_room_${roomId}`);
    socket.data.teamDuelId = null;
    socket.to(`team_room_${roomId}`).emit('team_player_left', { userId, username });

    try {
      const teamDuelController = require('./controllers/teamDuelController');
      const mockReq = { params: { id: roomId } };
      const mockRes = {
        json: (data) => {
          io.to(`team_room_${roomId}`).emit('team_duel_state_updated', data);
        },
        status: () => mockRes
      };
      await teamDuelController.getTeamDuelDetails(mockReq, mockRes);
    } catch (e) {}
  });

  // ==================== RANKED DUEL SOCKET EVENTS ====================

  // Player is ready for ranked matchmaking
  socket.on('ranked_ready', async ({ user }) => {
    if (!user?.id) return;

    socket.data.rankedUserId = user.id;
    console.log(`[Ranked] Player ${user.displayName || user.username} clicked Ready (rating: ${user.duelRating || 1200})`);

    // Fetch latest user data from DB
    try {
      const pool = require('./config/db');
      const [rows] = await pool.query(
        'SELECT id, username, display_name, cf_handle, duel_rating, ranked_points, avatar_url FROM users WHERE id = ?',
        [user.id]
      );
      if (rows.length === 0) return;
      const dbUser = rows[0];

      const userInfo = {
        username: dbUser.username,
        displayName: dbUser.display_name || dbUser.username,
        cfHandle: dbUser.cf_handle,
        rating: dbUser.duel_rating || 1200,
        rankedPoints: dbUser.ranked_points || 0,
        avatarUrl: dbUser.avatar_url || null
      };

      socket.emit('ranked_searching', {
        message: 'جارٍ البحث عن خصم مناسب...',
        userRating: userInfo.rating
      });

      const match = await rankedMatchmaker.addToQueue(user.id, userInfo, socket);

      if (!match) {
        // Still in queue, notify user
        socket.emit('ranked_searching', {
          message: 'لم يُعثر على خصم بعد، جارٍ المتابعة...',
          userRating: userInfo.rating
        });
      }
    } catch (err) {
      console.error('[Ranked Socket Error]', err.message);
      socket.emit('ranked_error', { message: 'حدث خطأ أثناء الانضمام للبحث.' });
    }
  });

  // Player cancels ranked search
  socket.on('ranked_cancel', ({ userId }) => {
    if (!userId) return;
    const removed = rankedMatchmaker.removeFromQueue(userId);
    socket.data.rankedUserId = null;
    if (removed) {
      socket.emit('ranked_cancelled', { message: 'تم إلغاء البحث.' });
      console.log(`[Ranked] Player ${userId} cancelled matchmaking.`);
    }
  });

  // Join a ranked duel room (for real-time updates after match found)
  socket.on('join_ranked_room', ({ duelId, user }) => {
    socket.join(`ranked_room_${duelId}`);
    socket.data.rankedRoomId = duelId;
    if (user?.id) socket.data.rankedUserId = user.id;
    console.log(`[Ranked] Player ${user?.username} joined ranked_room_${duelId}`);
  });

  socket.on('leave_ranked_room', ({ duelId }) => {
    socket.leave(`ranked_room_${duelId}`);
    socket.data.rankedRoomId = null;
  });

  socket.on('forfeit_ranked_duel', async ({ duelId, userId }) => {
    if (!duelId || !userId) return;
    try {
      await rankedMatchmaker.forfeitRankedDuel(duelId, userId);
    } catch (e) {
      console.error('[Forfeit Ranked Error]', e.message);
    }
  });

  socket.on('trigger_ranked_check', async ({ duelId }) => {
    try {
      await rankedMatchmaker.checkRankedDuels(submissionWatcher);
    } catch (e) {}
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Player disconnected: ${socket.id}`);
    if (socket.data.duelRoomId && socket.data.user) {
      const roomId = socket.data.duelRoomId;
      const user = socket.data.user;
      io.to(`room_${roomId}`).emit('player_disconnected', {
        userId: user.id,
        username: user.display_name || user.username
      });
    }
    if (socket.data.teamDuelId && socket.data.user) {
      const roomId = socket.data.teamDuelId;
      const user = socket.data.user;
      io.to(`team_room_${roomId}`).emit('team_player_left', {
        userId: user.id,
        username: user.display_name || user.username
      });
    }
    // Remove from ranked matchmaking queue if still in it
    if (socket.data.rankedUserId) {
      rankedMatchmaker.removeFromQueue(socket.data.rankedUserId);
    }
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

  // Connect ranked matchmaker to socket.io and start ranked submission checking
  rankedMatchmaker.setIo(io);
  setInterval(() => {
    rankedMatchmaker.checkRankedDuels(submissionWatcher).catch(() => {});
  }, 4000);
});

module.exports = { app, server, io };



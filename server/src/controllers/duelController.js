const pool = require('../config/db');
const codeforcesService = require('../services/codeforcesService');
const eloService = require('../services/eloService');
const submissionWatcher = require('../services/submissionWatcher');

/**
 * Clashforces-style Duel Controller
 */
class DuelController {
  /**
   * Create a new duel room (requires verified CF handle)
   */
  async createDuelRoom(req, res) {
    try {
      const userId = req.user.id;

      // 1. Verify user has CF verified
      const [users] = await pool.query('SELECT cf_handle, cf_verified, duel_rating FROM users WHERE id = ?', [userId]);
      if (users.length === 0 || !users[0].cf_verified || !users[0].cf_handle) {
        return res.status(403).json({
          message: 'يجب عليك أولاً ربط وتوثيق حسابك على Codeforces قبل إنشاء أو دخول أي دويل.'
        });
      }

      const {
        problemCount = 1,
        minRating = 1000,
        maxRating = 1500,
        tags = [],
        durationMinutes,
        isRanked = true
      } = req.body;

      // Cancel any abandoned unstarted empty rooms created by this user
      await pool.query(
        `UPDATE matches SET result = 'cancelled' 
         WHERE player1_id = ? AND start_time IS NULL AND result = 'in_progress' AND player2_id IS NULL`,
        [userId]
      );

      const pCount = Math.max(1, parseInt(problemCount, 10) || 1);
      // Duration strictly proportional to problem count: 15 minutes per problem by default
      const finalDurationMinutes = durationMinutes ? parseInt(durationMinutes, 10) : (pCount * 15);
      const durationSeconds = finalDurationMinutes * 60;

      // 2. Fetch problems matching criteria and strictly slice to pCount
      const fetchedProblems = await codeforcesService.getRandomProblems(
        pCount,
        parseInt(minRating, 10),
        parseInt(maxRating, 10),
        tags
      );
      const problems = fetchedProblems.slice(0, pCount);

      // 3. Generate unique room code
      const roomCode = 'CF-' + Math.random().toString(36).substring(2, 8).toUpperCase();

      const mainProblem = problems[0] || {};
      const [result] = await pool.query(
        `INSERT INTO matches (
           room_code, player1_id, cf_contest_id, cf_index, problem_name, 
           problem_rating, problem_tags, problem_url, duration_seconds, is_ranked, result
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress')`,
        [
          roomCode,
          userId,
          mainProblem.contestId || 1899,
          mainProblem.index || 'A',
          mainProblem.name || 'Competitive Duel',
          mainProblem.rating || 1200,
          JSON.stringify(problems), // store strictly selected problems list in JSON
          mainProblem.url || '',
          durationSeconds,
          isRanked
        ]
      );

      return res.status(201).json({
        message: 'تم إنشاء غرفة الدويل بنجاح.',
        matchId: result.insertId,
        roomCode,
        problems
      });
    } catch (error) {
      console.error('[Duel Create Error]', error);
      return res.status(500).json({ message: 'حدث خطأ أثناء إنشاء الغرفة', error: error.message });
    }
  }

  /**
   * Join an existing duel room
   */
  async joinDuelRoom(req, res) {
    try {
      const userId = req.user.id;

      // Check CF verified
      const [users] = await pool.query('SELECT cf_handle, cf_verified FROM users WHERE id = ?', [userId]);
      if (users.length === 0 || !users[0].cf_verified || !users[0].cf_handle) {
        return res.status(403).json({
          message: 'يجب ربط وتوثيق حساب Codeforces أولاً للدخول في الدويل.'
        });
      }

      const { roomCode } = req.body;
      const [matches] = await pool.query(
        'SELECT * FROM matches WHERE room_code = ? AND result = "in_progress"',
        [roomCode]
      );
      if (matches.length === 0) {
        return res.status(404).json({ message: 'الغرفة غير موجودة أو انتهت المبارزة بالفعل.' });
      }

      const match = matches[0];
      if (match.player1_id === userId) {
        return res.json({ message: 'أنت منشئ هذه الغرفة.', matchId: match.id, roomCode: match.room_code });
      }

      if (match.player2_id && match.player2_id !== userId) {
        return res.status(400).json({ message: 'الغرفة ممتلئة باثنين من اللاعبين بالفعل.' });
      }

      // Assign Player 2
      await pool.query('UPDATE matches SET player2_id = ? WHERE id = ?', [userId, match.id]);

      return res.json({
        message: 'تم الانضمام للغرفة بنجاح.',
        matchId: match.id,
        roomCode: match.room_code
      });
    } catch (error) {
      console.error('[Duel Join Error]', error);
      return res.status(500).json({ message: 'فشل الانضمام للغرفة', error: error.message });
    }
  }

  /**
   * Get Duel Details
   */
  async getDuelDetails(req, res) {
    try {
      const { id } = req.params;
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar
         FROM matches m
         LEFT JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ? OR m.room_code = ?`,
        [id, id]
      );

      if (matches.length === 0) {
        return res.status(404).json({ message: 'المبارزة غير موجودة' });
      }

      const match = matches[0];
      let problems = [];
      if (Array.isArray(match.problem_tags)) {
        problems = match.problem_tags;
      } else if (typeof match.problem_tags === 'string') {
        try { problems = JSON.parse(match.problem_tags); } catch (e) { problems = []; }
      }
      if (!Array.isArray(problems) || problems.length === 0) {
        problems = [{
          id: 'p_1',
          name: match.problem_name,
          contestId: match.cf_contest_id,
          index: match.cf_index,
          rating: match.problem_rating,
          url: match.problem_url
        }];
      }

      return res.json({
        ...match,
        problems
      });
    } catch (error) {
      return res.status(500).json({ message: 'فشل جلب بيانات الدويل', error: error.message });
    }
  }

  /**
   * Start match (Triggered when both players press Ready)
   */
  async startMatch(req, res) {
    try {
      const { id } = req.params;
      await pool.query('UPDATE matches SET start_time = NOW() WHERE id = ?', [id]);
      return res.json({ success: true, message: 'بدأت المبارزة الآن! تم تفعيل التايمر.' });
    } catch (error) {
      return res.status(500).json({ message: 'فشل بدء المبارزة' });
    }
  }

  /**
   * Check submissions & detect winner via Codeforces API
   */
  async checkDuelSubmissions(req, res) {
    try {
      const { id } = req.params;
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username, u1.duel_rating AS p1_rating,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username, u2.duel_rating AS p2_rating
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ?`,
        [id]
      );

      if (matches.length === 0) return res.status(404).json({ message: 'المبارزة غير موجودة' });
      const match = matches[0];

      if (match.result !== 'in_progress' || !match.player2_id || !match.start_time) {
        return res.json({ status: match.result, winner_id: match.winner_id });
      }

      // Delegate to submissionWatcher for thorough checking & live broadcasting
      const submissionWatcher = require('../services/submissionWatcher');
      await submissionWatcher.checkMatchSubmissions(match);

      // Fetch refreshed match
      const [refreshed] = await pool.query('SELECT * FROM matches WHERE id = ?', [id]);
      const current = refreshed[0];

      return res.json({
        status: current.result,
        winner_id: current.winner_id,
        start_time: current.start_time,
        end_time: current.end_time
      });
    } catch (error) {
      console.error('[Poll Error]', error);
      return res.status(500).json({ message: 'فشل فحص الحلول', error: error.message });
    }
  }

  /**
   * Get active duel for logged-in user if exists
   */
  async getActiveDuel(req, res) {
    try {
      const userId = req.user.id;
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar
         FROM matches m
         LEFT JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE (m.player1_id = ? OR m.player2_id = ?) 
           AND m.result = 'in_progress'
         ORDER BY m.id DESC LIMIT 1`,
        [userId, userId]
      );

      if (matches.length === 0) {
        return res.json({ activeDuel: null });
      }

      const match = matches[0];
      let problems = [];
      if (Array.isArray(match.problem_tags)) {
        problems = match.problem_tags;
      } else if (typeof match.problem_tags === 'string') {
        try { problems = JSON.parse(match.problem_tags); } catch (e) { problems = []; }
      }
      if (!Array.isArray(problems) || problems.length === 0) {
        problems = [{
          id: 'p_1',
          name: match.problem_name,
          contestId: match.cf_contest_id,
          index: match.cf_index,
          rating: match.problem_rating,
          url: match.problem_url
        }];
      }

      return res.json({
        activeDuel: {
          ...match,
          problems
        }
      });
    } catch (error) {
      console.error('[Get Active Duel Error]', error);
      return res.status(500).json({ message: 'فشل استرجاع المبارزة النشطة', error: error.message });
    }
  }

  /**
   * Leave or Cancel Duel
   */
  async leaveOrCancelDuel(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const [matches] = await pool.query('SELECT * FROM matches WHERE id = ?', [id]);
      if (matches.length === 0) return res.status(404).json({ message: 'المبارزة غير موجودة' });
      const match = matches[0];

      // If match has started, or both players are engaged in the duel, leaving is an immediate forfeit!
      if (match.result === 'in_progress' && (match.start_time || match.player2_id)) {
        if (match.player2_id) {
          const outcome = await submissionWatcher.concludeByForfeit(match.id, userId);
          return res.json({
            message: 'انسحبت من المبارزة وتم إعلان منافسك فائزاً.',
            forfeited: true,
            outcome
          });
        }
      }

      if (match.player1_id === userId && !match.start_time) {
        // If Player 2 is already in the room, promote Player 2 to Host so the room stays active!
        if (match.player2_id) {
          await pool.query(
            `UPDATE matches 
             SET player1_id = player2_id, player2_id = NULL, p1_ready = p2_ready, p2_ready = FALSE 
             WHERE id = ?`,
            [id]
          );
          return res.json({ message: 'تمت المغادرة، وأصبح المنافس هو مضيف الغرفة.', transferred: true });
        } else {
          // If Player 1 is alone: check if explicit cancellation requested
          const isExplicitCancel = req.query.cancel === 'true' || req.body?.cancel === true;
          if (isExplicitCancel) {
            await pool.query('UPDATE matches SET result = "cancelled" WHERE id = ?', [id]);
            return res.json({ message: 'تم إلغاء الغرفة بنجاح.', cancelled: true });
          } else {
            // Player just stepped out/navigated; keep room alive so others or creator can enter!
            return res.json({ message: 'تمت المغادرة مع إبقاء الغرفة مفتوحة.', left: true });
          }
        }
      } else if (match.player2_id === userId && !match.start_time) {
        await pool.query('UPDATE matches SET player2_id = NULL, p2_ready = FALSE WHERE id = ?', [id]);
        return res.json({ message: 'تمت مغادرة الغرفة بنجاح.', left: true });
      }

      return res.json({ message: 'تم الخروج' });
    } catch (error) {
      console.error('[Leave Duel Error]', error);
      return res.status(500).json({ message: 'حدث خطأ أثناء المغادرة', error: error.message });
    }
  }

  /**
   * Update Duel Room Settings before the match starts (duration, problem count, rating range, tags)
   */
  async updateDuelSettings(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const [matches] = await pool.query('SELECT * FROM matches WHERE id = ?', [id]);
      if (matches.length === 0) {
        return res.status(404).json({ message: 'المبارزة غير موجودة.' });
      }

      const match = matches[0];
      if (match.result !== 'in_progress' || match.start_time) {
        return res.status(400).json({ message: 'لا يمكن تعديل إعدادات الغرفة بعد بدء المبارزة.' });
      }

      if (match.player1_id !== userId && match.player2_id !== userId) {
        return res.status(403).json({ message: 'غير مصرح لك بتعديل إعدادات هذه الغرفة.' });
      }

      const {
        problemCount = 1,
        minRating = 1000,
        maxRating = 1400,
        tags = [],
        durationMinutes = 15
      } = req.body;

      const pCount = Math.max(1, parseInt(problemCount, 10) || 1);
      const finalDurationMinutes = Math.max(5, parseInt(durationMinutes, 10) || (pCount * 15));
      const durationSeconds = finalDurationMinutes * 60;

      const fetchedProblems = await codeforcesService.getRandomProblems(
        pCount,
        parseInt(minRating, 10) || 800,
        parseInt(maxRating, 10) || 3500,
        Array.isArray(tags) ? tags : []
      );
      const problems = fetchedProblems.slice(0, pCount);
      const mainProblem = problems[0] || {};

      await pool.query(
        `UPDATE matches
         SET cf_contest_id = ?,
             cf_index = ?,
             problem_name = ?,
             problem_rating = ?,
             problem_tags = ?,
             problem_url = ?,
             duration_seconds = ?,
             p1_ready = FALSE,
             p2_ready = FALSE
         WHERE id = ?`,
        [
          mainProblem.contestId || 1899,
          mainProblem.index || 'A',
          mainProblem.name || 'Competitive Duel',
          mainProblem.rating || 1200,
          JSON.stringify(problems),
          mainProblem.url || '',
          durationSeconds,
          id
        ]
      );

      const [updatedRows] = await pool.query(
        `SELECT m.*, 
                u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar
         FROM matches m
         LEFT JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ?`,
        [id]
      );

      const updatedMatch = {
        ...updatedRows[0],
        problems
      };

      return res.json({
        message: 'تم تحديث إعدادات الغرفة والمسائل بنجاح.',
        match: updatedMatch
      });
    } catch (error) {
      console.error('[Update Duel Settings Error]', error);
      return res.status(500).json({ message: 'فشل تحديث إعدادات الغرفة.', error: error.message });
    }
  }

  /**
   * Get all live submissions for a match
   */
  async getMatchSubmissions(req, res) {
    try {
      const { id } = req.params;
      const [submissions] = await pool.query(
        `SELECT s.*, u.display_name, u.username, u.cf_handle
         FROM submissions s
         JOIN users u ON s.user_id = u.id
         WHERE s.match_id = ?
         ORDER BY s.submitted_at DESC`,
        [id]
      );
      return res.json(submissions);
    } catch (error) {
      console.error('[Get Submissions Error]', error);
      return res.status(500).json({ message: 'فشل جلب سجل الحلول', error: error.message });
    }
  }

  /**
   * Get all persistent chat messages for a match
   */
  async getDuelChat(req, res) {
    try {
      const { id } = req.params;
      const [messages] = await pool.query(
        `SELECT sender_name AS sender, message AS text, 
                DATE_FORMAT(created_at, '%H:%i') AS time 
         FROM duel_messages 
         WHERE match_id = ? 
         ORDER BY id ASC`,
        [id]
      );
      return res.json(messages);
    } catch (error) {
      console.error('[Get Chat Error]', error);
      return res.status(500).json({ message: 'فشل جلب رسائل الشات', error: error.message });
    }
  }

  /**
   * Generate LiveKit Cloud JWT Access Token for Audio/Video/ScreenShare
   */
  async getLivekitToken(req, res) {
    try {
      const { id } = req.params;
      const user = req.user;
      const [matches] = await pool.query('SELECT * FROM matches WHERE id = ?', [id]);
      if (matches.length === 0) {
        return res.status(404).json({ message: 'المبارزة غير موجودة' });
      }

      const match = matches[0];
      const isParticipant = match.player1_id === user.id || match.player2_id === user.id;

      const livekitUrl = process.env.LIVEKIT_URL;
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;

      // Check if LiveKit credentials are configured
      if (!livekitUrl || !apiKey || !apiSecret || apiKey.includes('your_') || livekitUrl.includes('your-project')) {
        return res.json({
          provider: 'webrtc',
          url: null,
          token: null,
          roomName: `3adela_duel_${id}`,
          message: 'LiveKit Cloud credentials not set in .env. Falling back to native WebRTC P2P.'
        });
      }

      const { AccessToken } = require('livekit-server-sdk');
      const at = new AccessToken(apiKey, apiSecret, {
        identity: String(user.id),
        name: user.display_name || user.username || `Player_${user.id}`,
        ttl: '2h'
      });

      at.addGrant({
        roomJoin: true,
        room: `3adela_duel_${id}`,
        canPublish: isParticipant,
        canSubscribe: true,
        canPublishData: true
      });

      const token = await at.toJwt();
      return res.json({
        provider: 'livekit',
        url: livekitUrl,
        token,
        roomName: `3adela_duel_${id}`
      });
    } catch (error) {
      console.error('[LiveKit Token Error]', error);
      return res.status(500).json({ message: 'فشل استخراج توكن LiveKit', error: error.message });
    }
  }

  /**
   * Standalone AI Fair-Play Code Analyzer (calls AWS API Gateway -> Lambda -> SageMaker)
   */
  async analyzeCodeStandalone(req, res) {
    try {
      const fairPlayService = require('../services/fairPlayService');
      const { code } = req.body || {};
      if (!code || typeof code !== 'string' || code.trim().length < 10) {
        return res.status(400).json({ message: 'يرجى إدخال كود لا يقل عن 10 أحرف للفحص.' });
      }
      const analysis = await fairPlayService.analyzeCode(code);
      return res.json({ status: 'ok', analysis });
    } catch (error) {
      console.error('[FairPlay Standalone Error]', error.message);
      return res.status(500).json({ message: 'فشل فحص الكود عبر خدمة AI Fair-Play', error: error.message });
    }
  }

  /**
   * AI Fair-Play Check inside an active Duel Room.
   * If the submitted code is classified as AI_GENERATED, the submitting/suspect player
   * immediately loses and the opponent wins!
   */
  async fairPlayCheckDuel(req, res) {
    try {
      const fairPlayService = require('../services/fairPlayService');
      const submissionWatcher = require('../services/submissionWatcher');
      const { id } = req.params;
      const { code, suspectUserId } = req.body || {};
      const userId = req.user.id;

      if (!code || typeof code !== 'string' || code.trim().length < 10) {
        return res.status(400).json({ message: 'يرجى لصق كود لا يقل عن 10 أحرف لفحص النزاهة.' });
      }

      const [matches] = await pool.query('SELECT * FROM matches WHERE id = ?', [id]);
      if (matches.length === 0) {
        return res.status(404).json({ message: 'المبارزة غير موجودة.' });
      }
      const match = matches[0];
      const isParticipant = Number(match.player1_id) === Number(userId) || Number(match.player2_id) === Number(userId);
      if (!isParticipant) {
        return res.status(403).json({ message: 'غير مصرح لك بفحص هذه المبارزة.' });
      }

      const analysis = await fairPlayService.analyzeCode(code);
      const io = req.app.get('io');

      const targetId = suspectUserId ? Number(suspectUserId) : Number(userId);

      if (io) {
        io.to(`room_${match.id}`).emit('duel_fairplay_event', {
          matchId: match.id,
          userId: targetId,
          ...analysis
        });
      }

      let outcome = null;
      let verifiedWin = false;
      if (
        match.player2_id &&
        analysis.verdict === 'AI_GENERATED' &&
        analysis.ai_probability >= 0.55
      ) {
        outcome = await submissionWatcher.concludeByAiCheat(match.id, targetId, analysis, io, true);
      } else if (analysis.verdict === 'HUMAN_WRITTEN') {
        verifiedWin = await submissionWatcher.markFairPlayVerifiedAndConclude(match.id, targetId, analysis, io);
      }

      return res.json({
        status: 'ok',
        analysis,
        disqualified: Boolean(outcome),
        verifiedWin,
        outcome
      });
    } catch (error) {
      console.error('[FairPlay Duel Check Error]', error.message);
      return res.status(500).json({ message: 'فشل فحص النزاهة بالذكاء الاصطناعي', error: error.message });
    }
  }
}

module.exports = new DuelController();

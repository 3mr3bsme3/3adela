const crypto = require('crypto');
const pool = require('../config/db');
const bracketService = require('../services/bracketService');
const codeforcesService = require('../services/codeforcesService');

function generateUniqueCode(prefix = 'TRN') {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/**
 * TournamentController
 * Manages Tournaments (Single Elimination 16/32/64 & Round-Robin Leagues)
 */
class TournamentController {
  /**
   * 1. List all tournaments with participant counts
   */
  async listTournaments(req, res) {
    try {
      const [tournaments] = await pool.query(
        `SELECT t.*, 
                u.username AS organizer_name,
                u.display_name AS organizer_display,
                COUNT(tp.id) AS participants_count
         FROM tournaments t
         JOIN users u ON t.organizer_id = u.id
         LEFT JOIN tournament_participants tp ON t.id = tp.tournament_id
         GROUP BY t.id
         ORDER BY t.created_at DESC`
      );

      return res.json(tournaments);
    } catch (error) {
      console.error('[Tournaments List Error]', error);
      return res.status(500).json({ message: 'فشل جلب قائمة البطولات', error: error.message });
    }
  }

  /**
   * 2. Get Tournament Bracket Tree, Matches & Participants
   */
  async getTournamentBracket(req, res) {
    try {
      const { id } = req.params;

      const [tourneys] = await pool.query(
        `SELECT t.*, u.username as organizer_name, u.display_name as organizer_display
         FROM tournaments t
         JOIN users u ON t.organizer_id = u.id
         WHERE t.id = ?`,
        [id]
      );
      if (tourneys.length === 0) {
        return res.status(404).json({ message: 'البطولة غير موجودة.' });
      }
      const tournament = tourneys[0];
      if (tournament.problems && typeof tournament.problems === 'string') {
        try { tournament.problems = JSON.parse(tournament.problems); } catch (e) {}
      }
      if (tournament.problem_tags && typeof tournament.problem_tags === 'string') {
        try { tournament.problem_tags = JSON.parse(tournament.problem_tags); } catch (e) {}
      }

      // Rounds
      const [rounds] = await pool.query(
        'SELECT * FROM tournament_rounds WHERE tournament_id = ? ORDER BY round_number ASC',
        [id]
      );

      // Matches with user details
      const [matches] = await pool.query(
        `SELECT tm.*,
                u1.username AS player1_name, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar,
                w.username AS winner_name, w.display_name AS winner_display
         FROM tournament_matches tm
         LEFT JOIN users u1 ON tm.player1_id = u1.id
         LEFT JOIN users u2 ON tm.player2_id = u2.id
         LEFT JOIN users w ON tm.winner_id = w.id
         WHERE tm.tournament_id = ?
         ORDER BY tm.round_id ASC, tm.slot_number ASC`,
        [id]
      );

      // Parse problems on matches if stored as string
      matches.forEach(m => {
        if (m.problems && typeof m.problems === 'string') {
          try { m.problems = JSON.parse(m.problems); } catch (e) {}
        }
      });

      // Group matches by round for clean Challonge bracket rendering
      const bracketTree = rounds.map(r => ({
        round_id: r.id,
        round_number: r.round_number,
        round_name: r.round_name,
        bracket_side: r.bracket_side,
        matches: matches.filter(m => m.round_id === r.id)
      }));

      // Participants (المتنافسون في القرعة)
      const [participants] = await pool.query(
        `SELECT tp.*, u.username, u.display_name, u.cf_handle, u.duel_rating, u.avatar_url
         FROM tournament_participants tp
         JOIN users u ON tp.user_id = u.id
         WHERE tp.tournament_id = ?
         ORDER BY tp.seed ASC, tp.registered_at ASC`,
        [id]
      );

      // Spectators (المشاهدون والجمهور)
      const [spectators] = await pool.query(
        `SELECT ts.*, u.username, u.display_name, u.avatar_url, u.cf_handle, u.duel_rating
         FROM tournament_spectators ts
         JOIN users u ON ts.user_id = u.id
         WHERE ts.tournament_id = ?
         ORDER BY ts.joined_at DESC`,
        [id]
      );

      // If Round-Robin / League, compute live League Standings Table
      let standings = [];
      if (tournament.format === 'round_robin' || tournament.format === 'league') {
        const statsMap = {};
        participants.forEach(p => {
          statsMap[p.user_id] = {
            userId: p.user_id,
            username: p.username,
            displayName: p.display_name || p.username,
            cfHandle: p.cf_handle,
            rating: p.duel_rating || 1200,
            avatarUrl: p.avatar_url || null,
            played: 0,
            won: 0,
            drawn: 0,
            lost: 0,
            points: 0,
            problemsSolved: 0
          };
        });

        matches.forEach(m => {
          if (m.status === 'completed' && m.player1_id && m.player2_id) {
            const p1 = statsMap[m.player1_id];
            const p2 = statsMap[m.player2_id];
            if (p1 && p2) {
              p1.played += 1;
              p2.played += 1;
              p1.problemsSolved += (m.score1 || 0);
              p2.problemsSolved += (m.score2 || 0);

              if (m.winner_id === m.player1_id) {
                p1.won += 1;
                p1.points += 3;
                p2.lost += 1;
              } else if (m.winner_id === m.player2_id) {
                p2.won += 1;
                p2.points += 3;
                p1.lost += 1;
              } else {
                p1.drawn += 1;
                p2.drawn += 1;
                p1.points += 1;
                p2.points += 1;
              }
            }
          }
        });

        standings = Object.values(statsMap).sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.won !== a.won) return b.won - a.won;
          return b.problemsSolved - a.problemsSolved;
        });
      }

      return res.json({
        tournament,
        rounds,
        bracketTree,
        participants,
        spectators,
        standings
      });
    } catch (error) {
      console.error('[Bracket Fetch Error]', error);
      return res.status(500).json({ message: 'فشل جلب شجرة البطولة', error: error.message });
    }
  }

  /**
   * 3. Look up Tournament by Invite Code or Spectator Code
   */
  async getTournamentByCode(req, res) {
    try {
      const { code } = req.params;
      const cleanCode = code ? code.trim().toUpperCase() : '';

      const [tourneys] = await pool.query(
        `SELECT id, invite_code, spectator_code FROM tournaments 
         WHERE UPPER(invite_code) = ? OR UPPER(spectator_code) = ? LIMIT 1`,
        [cleanCode, cleanCode]
      );

      if (tourneys.length === 0) {
        return res.status(404).json({ message: 'كود البطولة غير صحيح أو غير موجود.' });
      }

      const match = tourneys[0];
      const isSpectator = cleanCode === (match.spectator_code || '').toUpperCase();

      return res.json({
        tournamentId: match.id,
        isSpectator,
        role: isSpectator ? 'spectator' : 'participant'
      });
    } catch (error) {
      console.error('[Get Tournament By Code Error]', error);
      return res.status(500).json({ message: 'فشل البحث عن كود البطولة', error: error.message });
    }
  }

  /**
   * 4. Create a new Tournament with invite & spectator codes
   */
  async createTournament(req, res) {
    try {
      const organizerId = req.user.id;
      const {
        name,
        description,
        format = 'single_elimination',
        field_size = 16,
        problem_count = 3,
        match_duration_minutes = 45,
        problem_tags = []
      } = req.body;

      if (!name || !name.trim()) {
        return res.status(400).json({ message: 'اسم البطولة مطلوب.' });
      }

      const validSizes = [4, 6, 8, 10, 12, 16, 32, 64];
      const parsedSize = parseInt(field_size, 10);
      const chosenSize = validSizes.includes(parsedSize) ? parsedSize : 16;

      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now();
      const inviteCode = generateUniqueCode('TRN');
      const spectatorCode = generateUniqueCode('SPEC');

      const [resInsert] = await pool.query(
        `INSERT INTO tournaments (
           slug, invite_code, spectator_code, name, description, organizer_id, 
           format, field_size, problem_count, problem_tags, match_duration_minutes, 
           status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registration_open')`,
        [
          slug,
          inviteCode,
          spectatorCode,
          name.trim(),
          description || '',
          organizerId,
          format,
          chosenSize,
          Math.min(10, Math.max(1, parseInt(problem_count, 10) || 3)),
          JSON.stringify(problem_tags || []),
          Math.min(180, Math.max(15, parseInt(match_duration_minutes, 10) || 45))
        ]
      );

      const tournamentId = resInsert.insertId;

      // Automatically register organizer as first participant
      await pool.query(
        `INSERT INTO tournament_participants (tournament_id, user_id, seed, status)
         VALUES (?, ?, 1, 'registered')`,
        [tournamentId, organizerId]
      );

      return res.status(201).json({
        message: 'تم إنشاء البطولة بنجاح!',
        tournamentId,
        slug,
        inviteCode,
        spectatorCode
      });
    } catch (error) {
      console.error('[Tournament Create Error]', error);
      return res.status(500).json({ message: 'فشل إنشاء البطولة', error: error.message });
    }
  }

  /**
   * 5. Join a Tournament as a Participant
   */
  async joinTournament(req, res) {
    try {
      const userId = req.user.id;
      const { tournamentId, inviteCode } = req.body;

      let querySql = 'SELECT * FROM tournaments WHERE id = ?';
      let queryParams = [tournamentId];

      if (inviteCode && !tournamentId) {
        querySql = 'SELECT * FROM tournaments WHERE UPPER(invite_code) = ?';
        queryParams = [inviteCode.trim().toUpperCase()];
      }

      const [tourneys] = await pool.query(querySql, queryParams);
      if (tourneys.length === 0) {
        return res.status(404).json({ message: 'البطولة غير موجودة.' });
      }

      const tournament = tourneys[0];
      if (tournament.status !== 'registration_open' && tournament.status !== 'draft') {
        return res.status(400).json({ message: 'التسجيل في هذه البطولة مغلق أو البطولة جارية بالفعل.' });
      }

      // Check current participant count
      const [[countRow]] = await pool.query(
        'SELECT COUNT(*) as count FROM tournament_participants WHERE tournament_id = ?',
        [tournament.id]
      );

      if (Number(countRow.count) >= tournament.field_size) {
        return res.status(400).json({ message: 'البطولة ممتلئة بالكامل.' });
      }

      // Check if already registered
      const [existing] = await pool.query(
        'SELECT id FROM tournament_participants WHERE tournament_id = ? AND user_id = ?',
        [tournament.id, userId]
      );
      if (existing.length > 0) {
        return res.json({
          message: 'أنت مسجل بالفعل في هذه البطولة.',
          tournamentId: tournament.id
        });
      }

      const nextSeed = Number(countRow.count) + 1;
      await pool.query(
        `INSERT INTO tournament_participants (tournament_id, user_id, seed, status)
         VALUES (?, ?, ?, 'registered')`,
        [tournament.id, userId, nextSeed]
      );

      // Remove from spectators if previously watching
      await pool.query(
        'DELETE FROM tournament_spectators WHERE tournament_id = ? AND user_id = ?',
        [tournament.id, userId]
      );

      return res.json({
        message: 'تم الانضمام للبطولة بنجاح!',
        tournamentId: tournament.id,
        currentCount: nextSeed,
        maxCount: tournament.field_size
      });
    } catch (error) {
      console.error('[Tournament Join Error]', error);
      return res.status(500).json({ message: 'فشل الانضمام للبطولة', error: error.message });
    }
  }

  /**
   * 6. Start Tournament: Random Seeding & Dynamic Problem Selection by Average Rating
   */
  async startTournament(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const [tourneys] = await pool.query('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (tourneys.length === 0) {
        return res.status(404).json({ message: 'البطولة غير موجودة.' });
      }
      const tournament = tourneys[0];

      if (tournament.organizer_id !== userId && req.user.role !== 'admin') {
        return res.status(403).json({ message: 'فقط منشئ البطولة يمكنه بدء المنافسات.' });
      }

      if (tournament.status === 'in_progress') {
        return res.status(400).json({ message: 'البطولة جارية بالفعل.' });
      }

      // Fetch all participants with their ratings
      const [participants] = await pool.query(
        `SELECT tp.*, u.username, u.cf_handle, u.duel_rating
         FROM tournament_participants tp
         JOIN users u ON tp.user_id = u.id
         WHERE tp.tournament_id = ?`,
        [id]
      );

      if (participants.length < 2) {
        return res.status(400).json({ message: 'يجب وجود متسابقين على الأقل لبدء البطولة.' });
      }

      // 1. Calculate Average Rating of all participants
      const avgRating = Math.round(
        participants.reduce((sum, p) => sum + (p.duel_rating || 1200), 0) / participants.length
      );
      const minProblemRating = Math.max(800, avgRating - 150);
      const maxProblemRating = avgRating + 250;

      // 2. Fetch random CP problems based on average rating
      let tags = [];
      if (tournament.problem_tags) {
        try {
          tags = typeof tournament.problem_tags === 'string'
            ? JSON.parse(tournament.problem_tags)
            : tournament.problem_tags;
        } catch (e) {}
      }

      const problemCount = tournament.problem_count || 3;
      const problems = await codeforcesService.getRandomProblems(
        problemCount,
        minProblemRating,
        maxProblemRating,
        tags
      );

      // Save problems and computed ratings to tournament
      await pool.query(
        `UPDATE tournaments 
         SET problems = ?, problem_min_rating = ?, problem_max_rating = ?
         WHERE id = ?`,
        [JSON.stringify(problems), minProblemRating, maxProblemRating, id]
      );

      // 3. Randomize Seeding (التوزيع العشوائي للمشاركين)
      const shuffled = [...participants].sort(() => 0.5 - Math.random());
      for (let i = 0; i < shuffled.length; i++) {
        await pool.query(
          'UPDATE tournament_participants SET seed = ? WHERE id = ?',
          [i + 1, shuffled[i].id]
        );
      }

      // 4. Generate Bracket Matches or League Schedule
      if (tournament.format === 'round_robin' || tournament.format === 'league') {
        await bracketService.generateRoundRobin(id, shuffled, problems);
      } else {
        await bracketService.generateSingleElimination(id, tournament.field_size, problems);
      }

      return res.json({
        message: 'انطلقت البطولة بنجاح! تم إجراء القرعة وتحديد المسائل المناسبة للمشاركين.',
        avgRating,
        problemsCount: problems.length
      });
    } catch (error) {
      console.error('[Tournament Start Error]', error);
      return res.status(500).json({ message: 'فشل بدء البطولة', error: error.message });
    }
  }

  /**
   * 7. Advance winner in tournament match
   */
  async advanceMatchWinner(req, res) {
    try {
      const { matchId } = req.params;
      const { winnerId, score1 = 1, score2 = 0 } = req.body;

      await bracketService.advanceWinner(matchId, winnerId, score1, score2);
      return res.json({ success: true, message: 'تم تسجيل النتيجة وتأهيل الفائز للجولة القادمة!' });
    } catch (error) {
      console.error('[Advance Match Error]', error);
      return res.status(500).json({ message: 'فشل تسجيل نتيجة المباراة', error: error.message });
    }
  }

  /**
   * 8. Register User as a Spectator (Viewer)
   */
  async registerSpectator(req, res) {
    try {
      const { id } = req.params;
      const userId = req.user ? req.user.id : null;

      if (userId) {
        // Do not add if user is already a competitor/participant
        const [isPart] = await pool.query(
          'SELECT id FROM tournament_participants WHERE tournament_id = ? AND user_id = ?',
          [id, userId]
        );
        if (isPart.length === 0) {
          await pool.query(
            'INSERT IGNORE INTO tournament_spectators (tournament_id, user_id) VALUES (?, ?)',
            [id, userId]
          );
        }
      }

      return res.json({ success: true, message: 'أنت الآن في قائمة المشاهدين.' });
    } catch (error) {
      console.error('[Register Spectator Error]', error);
      return res.status(500).json({ message: 'فشل التسجيل في قائمة المشاهدين', error: error.message });
    }
  }
}

module.exports = new TournamentController();

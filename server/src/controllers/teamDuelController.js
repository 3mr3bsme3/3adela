const pool = require('../config/db');
const codeforcesService = require('../services/codeforcesService');

const DEFAULT_TEAM_NAMES = ['Alpha (الأزرق)', 'Beta (الوردي)', 'Gamma (الأخضر)', 'Delta (الذهبي)'];
const TEAM_COLORS = ['cyan', 'pink', 'emerald', 'amber'];

class TeamDuelController {
  /**
   * 1. Create a Team Duel
   */
  async createTeamDuel(req, res) {
    try {
      const userId = req.user.id;

      // 1. Verify CF verified
      const [users] = await pool.query('SELECT cf_handle, cf_verified FROM users WHERE id = ?', [userId]);
      if (users.length === 0 || !users[0].cf_verified || !users[0].cf_handle) {
        return res.status(403).json({
          message: 'يجب ربط وتوثيق حسابك على Codeforces أولاً قبل إنشاء مبارزة الفرق.'
        });
      }

      const {
        title = 'مبارزة الفرق التنافسية',
        teamCount = 2,
        membersPerTeam = 2,
        problemCount = 3,
        durationMinutes = 60,
        minRating = 1000,
        maxRating = 1600,
        tags = []
      } = req.body;

      const teamsNum = Math.min(4, Math.max(2, parseInt(teamCount, 10) || 2));
      const membersNum = Math.min(5, Math.max(1, parseInt(membersPerTeam, 10) || 2));
      const pCount = Math.min(14, Math.max(1, parseInt(problemCount, 10) || 3));
      const durationMins = Math.min(300, Math.max(10, parseInt(durationMinutes, 10) || 60)); // up to 5 hours (300 mins)
      const durationSeconds = durationMins * 60;

      // 2. Fetch Codeforces problems up to pCount
      const fetched = await codeforcesService.getRandomProblems(
        pCount,
        parseInt(minRating, 10) || 800,
        parseInt(maxRating, 10) || 3500,
        Array.isArray(tags) ? tags : []
      );
      const problems = fetched.slice(0, pCount);

      // 3. Generate unique room code (e.g. TM-9F2B8A)
      const roomCode = 'TM-' + Math.random().toString(36).substring(2, 8).toUpperCase();

      const [result] = await pool.query(
        `INSERT INTO team_duels (
          room_code, title, creator_id, team_count, members_per_team,
          problem_count, duration_seconds, min_rating, max_rating,
          tags, problems, result
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress')`,
        [
          roomCode,
          title,
          userId,
          teamsNum,
          membersNum,
          pCount,
          durationSeconds,
          parseInt(minRating, 10) || 1000,
          parseInt(maxRating, 10) || 1600,
          JSON.stringify(tags),
          JSON.stringify(problems)
        ]
      );

      const teamDuelId = result.insertId;

      // 4. Add creator to Team 0 (Team Alpha) — creator always starts in team 0
      await pool.query(
        `INSERT INTO team_duel_members (team_duel_id, team_idx, user_id, is_ready)
         VALUES (?, 0, ?, FALSE)`,
        [teamDuelId, userId]
      );

      return res.status(201).json({
        message: 'تم إنشاء غرفة مبارزة الفرق بنجاح.',
        teamDuelId,
        roomCode
      });
    } catch (error) {
      console.error('[Create Team Duel Error]', error);
      return res.status(500).json({ message: 'فشل إنشاء مبارزة الفرق', error: error.message });
    }
  }

  /**
   * 2. Join a Team Duel Room
   */
  async joinTeamDuel(req, res) {
    try {
      const userId = req.user.id;

      // Check CF verified
      const [users] = await pool.query('SELECT cf_handle, cf_verified FROM users WHERE id = ?', [userId]);
      if (users.length === 0 || !users[0].cf_verified || !users[0].cf_handle) {
        return res.status(403).json({
          message: 'يجب ربط وتوثيق حساب Codeforces أولاً للدخول في مبارزة الفرق.'
        });
      }

      const { roomCode, targetTeamIdx } = req.body;
      let cleanCode = (roomCode || '').trim().toUpperCase();

      if (cleanCode.startsWith('SPEC-')) {
        cleanCode = cleanCode.replace(/^SPEC-/, '');
        return res.status(400).json({
          message: 'هذا كود مخصص للمشاهدة فقط. يرجى إدخاله في تبويب "مشاهدة مباراة" لمتابعة التحدي لايف.'
        });
      }

      const [duels] = await pool.query(
        'SELECT * FROM team_duels WHERE room_code = ? AND result = "in_progress"',
        [cleanCode]
      );
      if (duels.length === 0) {
        return res.status(404).json({ message: 'الغرفة غير موجودة أو انتهت المبارزة.' });
      }

      const duel = duels[0];

      // If duel has already started, no new players can join
      if (duel.start_time) {
        return res.status(400).json({
          message: 'بدأت المبارزة بالفعل والوقت يعمل! لا يمكن الانضمام كلاعب بعد بدء التحدي، يمكنك استخدام كود المشاهدة فقط لمتابعة المبارزة.'
        });
      }

      // Check if user is already a member
      const [existing] = await pool.query(
        'SELECT * FROM team_duel_members WHERE team_duel_id = ? AND user_id = ?',
        [duel.id, userId]
      );

      if (existing.length > 0) {
        return res.json({
          message: 'أنت موجود في هذه الغرفة بالفعل.',
          teamDuelId: duel.id,
          roomCode: duel.room_code
        });
      }

      // Determine initial team: if targetTeamIdx specified, validate slot availability
      let selectedTeam = -1; // -1 = waiting lobby

      if (targetTeamIdx !== undefined && targetTeamIdx !== null) {
        const reqTeam = parseInt(targetTeamIdx, 10);
        if (isNaN(reqTeam) || reqTeam < 0 || reqTeam >= duel.team_count) {
          return res.status(400).json({ message: 'الفريق المطلوب غير موجود في هذه الغرفة.' });
        }

        // Check slot availability in target team
        const [[slotCount]] = await pool.query(
          'SELECT COUNT(*) as count FROM team_duel_members WHERE team_duel_id = ? AND team_idx = ?',
          [duel.id, reqTeam]
        );

        if (Number(slotCount.count) >= duel.members_per_team) {
          const defaultTeamNames = ['فريق ألفا (Alpha)', 'فريق بيتا (Beta)', 'فريق جاما (Gamma)', 'فريق دلتا (Delta)'];
          let teamLabel = defaultTeamNames[reqTeam] || `الفريق ${reqTeam + 1}`;
          try {
            const customNames = duel.team_names ? (typeof duel.team_names === 'string' ? JSON.parse(duel.team_names) : duel.team_names) : {};
            if (customNames[reqTeam]) teamLabel = customNames[reqTeam];
          } catch (e) {}

          return res.status(400).json({
            message: `فريق "${teamLabel}" ممتلئ بالفعل (${duel.members_per_team}/${duel.members_per_team} لاعبين). لا يمكن الانضمام إليه.`
          });
        }

        selectedTeam = reqTeam;
      } else {
        // If no specific team requested, check if all teams in the room are already full
        const [[totalAssigned]] = await pool.query(
          'SELECT COUNT(*) as count FROM team_duel_members WHERE team_duel_id = ? AND team_idx >= 0',
          [duel.id]
        );
        const totalCapacity = duel.team_count * duel.members_per_team;
        if (Number(totalAssigned.count) >= totalCapacity) {
          return res.status(400).json({
            message: `جميع فرق هذه الغرفة ممتلئة بالكامل (${totalCapacity}/${totalCapacity} لاعبين). لا يمكن الانضمام كلاعب إضافي.`
          });
        }
      }

      // Insert member
      await pool.query(
        `INSERT INTO team_duel_members (team_duel_id, team_idx, user_id, is_ready)
         VALUES (?, ?, ?, FALSE)`,
        [duel.id, selectedTeam, userId]
      );

      return res.json({
        message: selectedTeam === -1 ? 'تم الانضمام للغرفة. اختر فريقك من صالة الانتظار.' : 'تم الانضمام للغرفة بنجاح.',
        teamDuelId: duel.id,
        roomCode: duel.room_code,
        teamIdx: selectedTeam,
        inLobby: selectedTeam === -1
      });
    } catch (error) {
      console.error('[Join Team Duel Error]', error);
      return res.status(500).json({ message: 'فشل الانضمام لمبارزة الفرق', error: error.message });
    }
  }

  /**
   * 3. Get Team Duel Full Details
   */
  async getTeamDuelDetails(req, res) {
    try {
      const { id } = req.params;
      const cleanId = String(id).replace(/^SPEC-/i, '').split('?')[0].trim().toUpperCase();
      const [duels] = await pool.query(
        'SELECT * FROM team_duels WHERE id = ? OR room_code = ?',
        [cleanId, cleanId]
      );

      if (duels.length === 0) {
        return res.status(404).json({ message: 'مبارزة الفرق غير موجودة' });
      }

      const duel = duels[0];
      let problems = [];
      try {
        problems = typeof duel.problems === 'string' ? JSON.parse(duel.problems) : (duel.problems || []);
      } catch (e) { problems = []; }

      let tags = [];
      try {
        tags = typeof duel.tags === 'string' ? JSON.parse(duel.tags) : (duel.tags || []);
      } catch (e) { tags = []; }

      // Parse custom team names (if set by members)
      let customTeamNames = [];
      try {
        customTeamNames = typeof duel.team_names === 'string' ? JSON.parse(duel.team_names) : (duel.team_names || []);
      } catch (e) { customTeamNames = []; }

      // Fetch all members with user details (team_idx = -1 means waiting lobby)
      const [members] = await pool.query(
        `SELECT tm.*, 
                u.username, u.display_name, u.cf_handle, u.cf_rating, u.cf_rank_title, u.duel_rating, u.avatar_url
         FROM team_duel_members tm
         JOIN users u ON tm.user_id = u.id
         WHERE tm.team_duel_id = ?
         ORDER BY tm.team_idx ASC, tm.joined_at ASC`,
        [duel.id]
      );

      // Waiting lobby: players with team_idx = -1
      const waitingPlayers = members
        .filter(m => m.team_idx === -1)
        .map(m => ({
          id: m.user_id,
          username: m.username,
          displayName: m.display_name || m.username,
          cfHandle: m.cf_handle,
          duelRating: m.duel_rating,
          avatarUrl: m.avatar_url || null,
          isReady: false
        }));

      // Fetch all solves for this duel
      const [solves] = await pool.query(
        `SELECT tds.*, u.username, u.display_name
         FROM team_duel_solves tds
         JOIN users u ON tds.user_id = u.id
         WHERE tds.team_duel_id = ?
         ORDER BY tds.solved_at ASC`,
        [duel.id]
      );

      // Solves grouped by team
      const teamSolvesMap = {};
      for (let i = 0; i < duel.team_count; i++) teamSolvesMap[i] = [];

      solves.forEach(s => {
        if (teamSolvesMap[s.team_idx]) {
          teamSolvesMap[s.team_idx].push({
            problemIndex: s.problem_index,
            problemName: s.problem_name,
            userId: s.user_id,
            userName: s.display_name || s.username,
            solvedAt: s.solved_at
          });
        }
      });

      // Group members by team index (0 to team_count - 1)
      const teams = [];
      for (let i = 0; i < duel.team_count; i++) {
        teams.push({
          teamIdx: i,
          name: (customTeamNames[i]) || (DEFAULT_TEAM_NAMES[i] || `Team ${i + 1}`),
          color: TEAM_COLORS[i] || 'cyan',
          solves: teamSolvesMap[i] || [],
          solvesCount: (teamSolvesMap[i] || []).length,
          members: members.filter(m => m.team_idx === i).map(m => ({
            id: m.user_id,
            username: m.username,
            displayName: m.display_name || m.username,
            cfHandle: m.cf_handle,
            cfRating: m.cf_rating,
            cfRankTitle: m.cf_rank_title,
            duelRating: m.duel_rating,
            avatarUrl: m.avatar_url,
            isReady: Boolean(m.is_ready),
            joinedAt: m.joined_at
          }))
        });
      }

      // Enrich problems with solvedByTeams
      const enrichedProblems = problems.map(p => {
        const pIndex = `${p.contestId}${p.index}`.toUpperCase();
        const solvedByTeams = solves
          .filter(s => s.problem_index.toUpperCase() === pIndex)
          .map(s => ({
            teamIdx: s.team_idx,
            teamName: customTeamNames[s.team_idx] || DEFAULT_TEAM_NAMES[s.team_idx] || `الفريق ${s.team_idx + 1}`,
            userId: s.user_id,
            userName: s.display_name || s.username,
            solvedAt: s.solved_at
          }));

        return {
          ...p,
          problemIndex: pIndex,
          solvedByTeams
        };
      });

      return res.json({
        ...duel,
        problems: enrichedProblems,
        tags,
        teams,
        waitingPlayers,
        customTeamNames,
        allSolves: solves
      });
    } catch (error) {
      console.error('[Get Team Duel Details Error]', error);
      return res.status(500).json({ message: 'فشل جلب تفاصيل مبارزة الفرق', error: error.message });
    }
  }

  /**
   * Check submissions & evaluate winner on demand (manual poll or client interval)
   */
  async checkTeamDuelSubmissions(req, res) {
    try {
      const { id } = req.params;
      const cleanId = String(id).replace(/^SPEC-/i, '').split('?')[0].trim().toUpperCase();
      const [duels] = await pool.query(
        'SELECT * FROM team_duels WHERE id = ? OR room_code = ?',
        [cleanId, cleanId]
      );
      if (duels.length === 0) return res.status(404).json({ message: 'الغرفة غير موجودة' });
      const duel = duels[0];

      if (duel.result === 'in_progress' && duel.start_time) {
        const submissionWatcher = require('../services/submissionWatcher');
        await submissionWatcher.checkTeamDuelSubmissions(duel);
      }

      return this.getTeamDuelDetails(req, res);
    } catch (err) {
      console.error('[Check Team Duel Submissions Error]', err);
      return res.status(500).json({ message: 'فشل فحص الحلول', error: err.message });
    }
  }

  /**
   * 4. Rename Team (only by members of that team, before match starts)
   */
  async renameTeam(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const { teamIdx, newName } = req.body;

      if (!newName || String(newName).trim().length < 1) {
        return res.status(400).json({ message: 'اسم الفريق لا يمكن أن يكون فارغاً.' });
      }
      const trimmedName = String(newName).trim();
      if (trimmedName.length > 30) {
        return res.status(400).json({ message: 'اسم الفريق يجب ألا يتجاوز 30 حرفاً.' });
      }

      const [duels] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [id]);
      if (duels.length === 0) return res.status(404).json({ message: 'الغرفة غير موجودة' });
      const duel = duels[0];

      if (duel.start_time) {
        return res.status(400).json({ message: 'لا يمكن تغيير اسم الفريق بعد بدء المبارزة.' });
      }

      const tIdx = parseInt(teamIdx, 10);
      if (isNaN(tIdx) || tIdx < 0 || tIdx >= duel.team_count) {
        return res.status(400).json({ message: 'رقم الفريق غير صالح.' });
      }

      // Verify user is a member of this specific team
      const [membership] = await pool.query(
        'SELECT * FROM team_duel_members WHERE team_duel_id = ? AND user_id = ? AND team_idx = ?',
        [id, userId, tIdx]
      );
      if (membership.length === 0) {
        return res.status(403).json({ message: 'فقط أعضاء هذا الفريق يمكنهم تعديل اسمه.' });
      }

      // Load or initialize custom team names
      let customTeamNames = [];
      try {
        customTeamNames = typeof duel.team_names === 'string'
          ? JSON.parse(duel.team_names)
          : (Array.isArray(duel.team_names) ? duel.team_names : []);
      } catch (e) { customTeamNames = []; }

      while (customTeamNames.length <= tIdx) {
        customTeamNames.push(null);
      }
      customTeamNames[tIdx] = trimmedName;

      await pool.query('UPDATE team_duels SET team_names = ? WHERE id = ?', [JSON.stringify(customTeamNames), id]);

      return res.json({ message: 'تم تعديل اسم الفريق بنجاح.', customTeamNames });
    } catch (error) {
      console.error('[Rename Team Error]', error);
      return res.status(500).json({ message: 'فشل تعديل اسم الفريق', error: error.message });
    }
  }

  /**
   * 5. Switch Team
   */
  async switchTeam(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const { newTeamIdx } = req.body;

      const [duels] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [id]);
      if (duels.length === 0) return res.status(404).json({ message: 'الغرفة غير موجودة' });
      const duel = duels[0];

      if (duel.start_time) {
        return res.status(400).json({ message: 'لا يمكن تبديل الفريق بعد بدء المبارزة.' });
      }

      const targetIdx = parseInt(newTeamIdx, 10);
      if (isNaN(targetIdx) || targetIdx < 0 || targetIdx >= duel.team_count) {
        return res.status(400).json({ message: 'الفريق المطلوب غير صالح.' });
      }

      // Check slot availability in target team
      const [[countRow]] = await pool.query(
        'SELECT COUNT(*) as count FROM team_duel_members WHERE team_duel_id = ? AND team_idx = ?',
        [id, targetIdx]
      );
      if (Number(countRow.count) >= duel.members_per_team) {
        return res.status(400).json({ message: 'هذا الفريق ممتلئ بالفعل.' });
      }

      await pool.query(
        'UPDATE team_duel_members SET team_idx = ?, is_ready = FALSE WHERE team_duel_id = ? AND user_id = ?',
        [targetIdx, id, userId]
      );

      const defaultTeamNames = ['الفريق الأول', 'الفريق الثاني', 'الفريق الثالث', 'الفريق الرابع'];
      const customNames = duel.team_names ? JSON.parse(duel.team_names) : {};
      const teamLabel = customNames[targetIdx] || defaultTeamNames[targetIdx] || `الفريق ${targetIdx + 1}`;

      return res.json({
        message: `تم الانتقال إلى ${teamLabel} بنجاح.`,
        newTeamIdx: targetIdx
      });
    } catch (error) {
      console.error('[Switch Team Error]', error);
      return res.status(500).json({ message: 'فشل تبديل الفريق', error: error.message });
    }
  }

  /**
   * 5. Toggle Ready Status for Member
   */
  async toggleReady(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const [members] = await pool.query(
        'SELECT is_ready FROM team_duel_members WHERE team_duel_id = ? AND user_id = ?',
        [id, userId]
      );
      if (members.length === 0) return res.status(404).json({ message: 'أنت لست عضواً في هذه المبارزة.' });

      const nextReady = !members[0].is_ready;
      await pool.query(
        'UPDATE team_duel_members SET is_ready = ? WHERE team_duel_id = ? AND user_id = ?',
        [nextReady, id, userId]
      );

      return res.json({ isReady: nextReady });
    } catch (error) {
      console.error('[Toggle Ready Error]', error);
      return res.status(500).json({ message: 'فشل تعديل حالة الاستعداد' });
    }
  }

  /**
   * 6. Leave Team Duel
   */
  async leaveTeamDuel(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const isExplicitCancel = req.query.cancel === 'true';

      const [duels] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [id]);
      if (duels.length === 0) return res.status(404).json({ message: 'الغرفة غير موجودة' });
      const duel = duels[0];

      // Remove user
      await pool.query(
        'DELETE FROM team_duel_members WHERE team_duel_id = ? AND user_id = ?',
        [id, userId]
      );

      // Check remaining members
      const [remaining] = await pool.query(
        'SELECT * FROM team_duel_members WHERE team_duel_id = ?',
        [id]
      );

      if (remaining.length === 0 && isExplicitCancel) {
        await pool.query('UPDATE team_duels SET result = "cancelled" WHERE id = ?', [id]);
        return res.json({ message: 'تم إلغاء الغرفة.', cancelled: true });
      } else if (remaining.length > 0 && duel.creator_id === userId) {
        // Transfer creator to the first remaining member
        await pool.query('UPDATE team_duels SET creator_id = ? WHERE id = ?', [remaining[0].user_id, id]);
      }

      return res.json({ message: 'تمت مغادرة الغرفة بنجاح.', left: true });
    } catch (error) {
      console.error('[Leave Team Duel Error]', error);
      return res.status(500).json({ message: 'فشل مغادرة الغرفة', error: error.message });
    }
  }

  /**
   * 7. Get Active Team Duel for User
   */
  async getActiveTeamDuel(req, res) {
    try {
      const userId = req.user.id;
      const [rows] = await pool.query(
        `SELECT td.id, td.room_code, td.title, td.team_count, td.members_per_team, td.start_time
         FROM team_duel_members tm
         JOIN team_duels td ON tm.team_duel_id = td.id
         WHERE tm.user_id = ? AND td.result = 'in_progress'
         ORDER BY td.id DESC LIMIT 1`,
        [userId]
      );

      if (rows.length === 0) {
        return res.json({ activeTeamDuel: null });
      }

      return res.json({ activeTeamDuel: rows[0] });
    } catch (error) {
      return res.status(500).json({ message: 'فشل جلب المبارزة النشطة', error: error.message });
    }
  }

  /**
   * 8. Chat Messages
   */
  async getChat(req, res) {
    try {
      const { id } = req.params;
      const [messages] = await pool.query(
        `SELECT team_idx, sender_name AS sender, message AS text, 
                DATE_FORMAT(created_at, '%H:%i') AS time
         FROM team_duel_messages
         WHERE team_duel_id = ?
         ORDER BY id ASC`,
        [id]
      );
      return res.json(messages);
    } catch (error) {
      return res.status(500).json({ message: 'فشل جلب رسائل الشات' });
    }
  }

  /**
   * 9. LiveKit Cloud Access Token for Team Duel
   */
  async getLivekitToken(req, res) {
    try {
      const { id } = req.params;
      const user = req.user;

      const livekitUrl = process.env.LIVEKIT_URL;
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;

      if (!livekitUrl || !apiKey || !apiSecret || apiKey.includes('your_')) {
        return res.json({
          provider: 'webrtc',
          token: null,
          url: null,
          roomName: `3adela_team_duel_${id}`
        });
      }

      const { AccessToken } = require('livekit-server-sdk');
      const at = new AccessToken(apiKey, apiSecret, {
        identity: String(user.id),
        name: user.display_name || user.username || `Player_${user.id}`,
        ttl: '3h'
      });

      at.addGrant({
        roomJoin: true,
        room: `3adela_team_duel_${id}`,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true
      });

      const token = await at.toJwt();
      return res.json({
        provider: 'livekit',
        url: livekitUrl,
        token,
        roomName: `3adela_team_duel_${id}`
      });
    } catch (error) {
      return res.status(500).json({ message: 'فشل توليد توكن LiveKit' });
    }
  }
}

module.exports = new TeamDuelController();


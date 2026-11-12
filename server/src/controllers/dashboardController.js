const pool = require('../config/db');

/**
 * Placeholder XP-to-level formula (kept in one place as requested).
 * Returns cumulative XP required to reach a given level `n`.
 * Level 1 starts at 0 XP; each level requires `n * 500` XP.
 */
function xpForLevel(level) {
  const lvl = Math.max(1, Number(level) || 1);
  if (lvl <= 1) return 0;
  return (lvl - 1) * 500;
}

const FINISHED_RESULTS = ['win_p1', 'win_p2', 'draw', 'forfeit_p1', 'forfeit_p2'];

class DashboardController {
  /**
   * Public Guest Dashboard Payload
   */
  async getGuestDashboard(res) {
    try {
      const [
        [tournamentRows],
        [top5Rows],
        [badgeCountRows]
      ] = await Promise.all([
        pool.query(
          `SELECT t.id, t.name, t.slug, t.status, t.start_time, t.field_size,
                  (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id = t.id) AS participant_count
           FROM tournaments t
           WHERE t.status IN ('in_progress', 'registration_open')
           ORDER BY FIELD(t.status, 'in_progress', 'registration_open'), t.start_time ASC, t.id DESC
           LIMIT 1`
        ),
        pool.query(
          `SELECT id, display_name, username, duel_rating, level, avatar_url
           FROM users
           WHERE status = 'active'
           ORDER BY duel_rating DESC, xp DESC, id ASC
           LIMIT 5`
        ),
        pool.query(
          `SELECT COUNT(*) AS total_badges FROM badges`
        )
      ]);

      const top5 = top5Rows.map((u, idx) => ({
        rank: idx + 1,
        id: u.id,
        display_name: u.display_name || u.username,
        username: u.username,
        duel_rating: Number(u.duel_rating) || 1200,
        level: Number(u.level) || 1,
        avatar_url: u.avatar_url || null,
        isMe: false
      }));

      const tournament = tournamentRows.length > 0
        ? {
            id: tournamentRows[0].id,
            name: tournamentRows[0].name,
            slug: tournamentRows[0].slug,
            status: tournamentRows[0].status,
            start_time: tournamentRows[0].start_time,
            field_size: Number(tournamentRows[0].field_size) || 8,
            participant_count: Number(tournamentRows[0].participant_count) || 0,
            myStatus: null
          }
        : null;

      const totalBadges = Number(badgeCountRows?.[0]?.total_badges) || 0;

      return res.json({
        isGuest: true,
        player: null,
        activeDuel: null,
        liveTournamentMatch: null,
        stats: {
          totalDuels: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          winRate: 0,
          bestWinStreak: 0,
          currentWinStreak: 0,
          fastestSolveSeconds: null,
          globalRank: '-'
        },
        eloHistory: [],
        recentDuels: [],
        topicStats: [],
        difficultyStats: [
          { bucket: '800-1200', played: 0, won: 0 },
          { bucket: '1200-1600', played: 0, won: 0 },
          { bucket: '1600-2000', played: 0, won: 0 },
          { bucket: '2000+', played: 0, won: 0 }
        ],
        quests: [],
        tournament,
        leaderboard: {
          top5,
          myRankRow: null
        },
        badges: {
          recent: [],
          earnedBadges: 0,
          totalBadges
        }
      });
    } catch (guestErr) {
      console.error('[Dashboard Guest Endpoint Error]', guestErr);
      return res.status(500).json({
        message: 'فشل تحميل بيانات لوحة الإحصائيات.',
        error: guestErr.message
      });
    }
  }

  /**
   * GET /api/dashboard
   * Supports both authenticated users and guest visitors.
   */
  async getDashboard(req, res) {
    try {
      const userId = Number(req.user?.id);
      if (!userId || Number.isNaN(userId)) {
        return this.getGuestDashboard(res);
      }

      // Run all independent queries in parallel
      const [
        [userRows],
        [activeDuelRows],
        [liveTourneyMatchRows],
        [finishedMatches],
        [fastestSolveRows],
        [eloHistoryRows],
        [questRows],
        [tournamentRows],
        [top5Rows],
        [recentBadgeRows],
        [badgeCountRows]
      ] = await Promise.all([
        // 1. Player profile
        pool.query(
          `SELECT id, display_name, username, level, xp, coins, streak_days, avatar_url,
                  duel_rating, GREATEST(COALESCE(peak_duel_rating, 1200), COALESCE(duel_rating, 1200)) AS peak_duel_rating,
                  cf_handle, cf_rating, cf_rank_title
           FROM users
           WHERE id = ?
           LIMIT 1`,
          [userId]
        ),

        // 2. Active Duel (result = 'in_progress')
        pool.query(
          `SELECT m.id, m.room_code, m.start_time, m.duration_seconds,
                  CASE
                    WHEN m.player1_id = ? THEN COALESCE(u2.display_name, u2.username)
                    ELSE COALESCE(u1.display_name, u1.username)
                  END AS opponent_display_name
           FROM matches m
           LEFT JOIN users u1 ON m.player1_id = u1.id
           LEFT JOIN users u2 ON m.player2_id = u2.id
           WHERE m.result = 'in_progress'
             AND (m.player1_id = ? OR m.player2_id = ?)
           ORDER BY m.created_at DESC
           LIMIT 1`,
          [userId, userId, userId]
        ),

        // 3. Live or Ready Tournament Match
        pool.query(
          `SELECT tm.id, tm.status, tm.round_id,
                  t.name AS tournament_name, t.slug AS tournament_slug,
                  CASE
                    WHEN tm.player1_id = ? THEN COALESCE(u2.display_name, u2.username)
                    ELSE COALESCE(u1.display_name, u1.username)
                  END AS opponent_display_name
           FROM tournament_matches tm
           JOIN tournaments t ON tm.tournament_id = t.id
           LEFT JOIN users u1 ON tm.player1_id = u1.id
           LEFT JOIN users u2 ON tm.player2_id = u2.id
           WHERE (tm.player1_id = ? OR tm.player2_id = ?)
             AND tm.status IN ('live', 'ready')
           ORDER BY FIELD(tm.status, 'live', 'ready'), tm.updated_at DESC
           LIMIT 1`,
          [userId, userId, userId]
        ),

        // 4, 6, 7, 8. All finished matches for this user (chronological for streaks, tags, difficulty, recent 5)
        pool.query(
          `SELECT m.id, m.room_code, m.player1_id, m.player2_id, m.winner_id, m.result,
                  m.problem_name, m.problem_rating, m.problem_tags,
                  m.player1_rating_delta, m.player2_rating_delta,
                  m.start_time, m.end_time, m.created_at, m.updated_at,
                  COALESCE(u1.display_name, u1.username) AS p1_display,
                  COALESCE(u2.display_name, u2.username) AS p2_display,
                  u1.avatar_url AS p1_avatar,
                  u2.avatar_url AS p2_avatar
           FROM matches m
           LEFT JOIN users u1 ON m.player1_id = u1.id
           LEFT JOIN users u2 ON m.player2_id = u2.id
           WHERE (m.player1_id = ? OR m.player2_id = ?)
             AND m.result IN ('win_p1', 'win_p2', 'draw', 'forfeit_p1', 'forfeit_p2')
           ORDER BY COALESCE(m.end_time, m.updated_at, m.created_at) ASC, m.id ASC`,
          [userId, userId]
        ),

        // 4c. Fastest solve in seconds from submissions (verdict = 'OK')
        pool.query(
          `SELECT MIN(TIMESTAMPDIFF(SECOND, m.start_time, s.submitted_at)) AS fastest_seconds
           FROM submissions s
           JOIN matches m ON s.match_id = m.id
           WHERE s.user_id = ?
             AND s.verdict = 'OK'
             AND m.start_time IS NOT NULL
             AND s.submitted_at >= m.start_time`,
          [userId]
        ),

        // 5. Elo History (last 20 rows, ordered newest first then reversed to oldest first)
        pool.query(
          `SELECT new_rating, change_delta, created_at
           FROM rating_history
           WHERE user_id = ?
           ORDER BY created_at DESC, id DESC
           LIMIT 20`,
          [userId]
        ),

        // 9. Today's Quests (assigned_date = CURRENT_DATE, falling back to latest seeded date if DB was seeded before midnight)
        pool.query(
          `SELECT dq.id, dq.title, dq.description,
                  uq.current_progress, dq.target_count, uq.is_completed,
                  dq.xp_reward, dq.coins_reward
           FROM user_quests uq
           JOIN daily_quests dq ON uq.quest_id = dq.id
           WHERE uq.user_id = ?
             AND uq.assigned_date = COALESCE(
               (SELECT MAX(uq2.assigned_date) FROM user_quests uq2 WHERE uq2.user_id = ? AND uq2.assigned_date <= CURRENT_DATE()),
               CURRENT_DATE()
             )
           ORDER BY uq.is_completed ASC, dq.id ASC`,
          [userId, userId]
        ),

        // 10. Most relevant tournament ('in_progress' first, else 'registration_open')
        pool.query(
          `SELECT t.id, t.name, t.slug, t.status, t.start_time, t.field_size,
                  (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id = t.id) AS participant_count,
                  (SELECT tp2.status FROM tournament_participants tp2 WHERE tp2.tournament_id = t.id AND tp2.user_id = ? LIMIT 1) AS my_status
           FROM tournaments t
           WHERE t.status IN ('in_progress', 'registration_open')
           ORDER BY FIELD(t.status, 'in_progress', 'registration_open'), t.start_time ASC, t.id DESC
           LIMIT 1`,
          [userId]
        ),

        // 11. Leaderboard Top 5 active users by duel_rating
        pool.query(
          `SELECT id, display_name, username, duel_rating, level, avatar_url
           FROM users
           WHERE status = 'active'
           ORDER BY duel_rating DESC, xp DESC, id ASC
           LIMIT 5`
        ),

        // 12a. Last 3 awarded badges for the user
        pool.query(
          `SELECT b.id, b.code, b.name, b.description, b.icon_url, ub.awarded_at
           FROM user_badges ub
           JOIN badges b ON ub.badge_id = b.id
           WHERE ub.user_id = ?
           ORDER BY ub.awarded_at DESC, ub.id DESC
           LIMIT 3`,
          [userId]
        ),

        // 12b. Total badges vs earned badges counts
        pool.query(
          `SELECT
             (SELECT COUNT(*) FROM badges) AS total_badges,
             (SELECT COUNT(*) FROM user_badges WHERE user_id = ?) AS earned_badges`,
          [userId]
        )
      ]);

      if (!userRows || userRows.length === 0) {
        return this.getGuestDashboard(res);
      }

      const rawUser = userRows[0];
      const userLevel = Number(rawUser.level) || 1;
      const userXp = Number(rawUser.xp) || 0;
      const levelStartXp = xpForLevel(userLevel);
      const rawNextLevelXp = xpForLevel(userLevel + 1);
      // If seed XP is higher than the simple linear threshold for current level, scale target gracefully
      const nextLevelXp = userXp >= rawNextLevelXp
        ? Math.ceil((userXp + 1) / 500) * 500
        : rawNextLevelXp;

      // Global rank: 1 + count of active users with strictly higher duel_rating
      const [[rankRow]] = await pool.query(
        `SELECT 1 + COUNT(*) AS global_rank
         FROM users
         WHERE status = 'active' AND duel_rating > ?`,
        [rawUser.duel_rating || 1200]
      );
      const globalRank = Number(rankRow?.global_rank) || 1;

      const player = {
        id: rawUser.id,
        display_name: rawUser.display_name || rawUser.username,
        username: rawUser.username,
        level: userLevel,
        xp: userXp,
        levelStartXp,
        nextLevelXp,
        coins: Number(rawUser.coins) || 0,
        streak_days: Number(rawUser.streak_days) || 0,
        avatar_url: rawUser.avatar_url || null,
        duel_rating: Number(rawUser.duel_rating) || 1200,
        peak_duel_rating: Number(rawUser.peak_duel_rating) || Number(rawUser.duel_rating) || 1200,
        cf_handle: rawUser.cf_handle || null,
        cf_rating: Number(rawUser.cf_rating) || 0,
        cf_rank_title: rawUser.cf_rank_title || 'Unrated'
      };

      // 2. Active Duel
      const activeDuel = activeDuelRows.length > 0
        ? {
            id: activeDuelRows[0].id,
            room_code: activeDuelRows[0].room_code,
            opponent_display_name: activeDuelRows[0].opponent_display_name || 'في انتظار الخصم...',
            start_time: activeDuelRows[0].start_time,
            duration_seconds: Number(activeDuelRows[0].duration_seconds) || 900
          }
        : null;

      // 3. Live Tournament Match
      const liveTournamentMatch = liveTourneyMatchRows.length > 0
        ? {
            id: liveTourneyMatchRows[0].id,
            status: liveTourneyMatchRows[0].status,
            tournament_name: liveTourneyMatchRows[0].tournament_name,
            tournament_slug: liveTourneyMatchRows[0].tournament_slug,
            opponent_display_name: liveTourneyMatchRows[0].opponent_display_name || 'TBD'
          }
        : null;

      // 4, 6, 7, 8. Process finished matches for stats, streaks, recentDuels, topicStats, difficultyStats
      let wins = 0;
      let losses = 0;
      let draws = 0;
      let currentWinStreak = 0;
      let bestWinStreak = 0;

      const topicMap = new Map(); // tag -> { tag, played, won }
      const difficultyBuckets = [
        { bucket: '800-1200', played: 0, won: 0 },
        { bucket: '1200-1600', played: 0, won: 0 },
        { bucket: '1600-2000', played: 0, won: 0 },
        { bucket: '2000+', played: 0, won: 0 }
      ];

      const getBucketIndex = (rating) => {
        const r = Number(rating) || 1200;
        if (r < 1200) return 0;
        if (r < 1600) return 1;
        if (r < 2000) return 2;
        return 3;
      };

      const extractTagsFromMatch = (rawTags) => {
        if (!rawTags) return [];
        let parsed = rawTags;
        if (typeof rawTags === 'string') {
          try {
            parsed = JSON.parse(rawTags);
          } catch (e) {
            return [];
          }
        }
        if (!Array.isArray(parsed)) return [];
        const tagSet = new Set();
        for (const item of parsed) {
          if (typeof item === 'string' && item.trim()) {
            tagSet.add(item.trim().toLowerCase());
          } else if (item && typeof item === 'object' && Array.isArray(item.tags)) {
            for (const t of item.tags) {
              if (typeof t === 'string' && t.trim()) {
                tagSet.add(t.trim().toLowerCase());
              }
            }
          }
        }
        return Array.from(tagSet);
      };

      for (const m of finishedMatches) {
        const isP1 = Number(m.player1_id) === userId;
        let outcome = 'loss';

        if (m.result === 'draw') {
          outcome = 'draw';
          draws += 1;
          currentWinStreak = 0;
        } else if (
          (m.winner_id && Number(m.winner_id) === userId) ||
          (isP1 && (m.result === 'win_p1' || m.result === 'forfeit_p2')) ||
          (!isP1 && (m.result === 'win_p2' || m.result === 'forfeit_p1'))
        ) {
          outcome = 'win';
          wins += 1;
          currentWinStreak += 1;
          if (currentWinStreak > bestWinStreak) {
            bestWinStreak = currentWinStreak;
          }
        } else {
          outcome = 'loss';
          losses += 1;
          currentWinStreak = 0;
        }

        // Difficulty bucket stats
        const bIdx = getBucketIndex(m.problem_rating);
        difficultyBuckets[bIdx].played += 1;
        if (outcome === 'win') {
          difficultyBuckets[bIdx].won += 1;
        }

        // Topic stats
        const matchTags = extractTagsFromMatch(m.problem_tags);
        for (const tag of matchTags) {
          if (!topicMap.has(tag)) {
            topicMap.set(tag, { tag, played: 0, won: 0 });
          }
          const entry = topicMap.get(tag);
          entry.played += 1;
          if (outcome === 'win') {
            entry.won += 1;
          }
        }
      }

      const totalDuels = finishedMatches.length;
      const winRate = totalDuels > 0 ? Math.round((wins / totalDuels) * 100) : 0;
      const rawFastest = fastestSolveRows?.[0]?.fastest_seconds;
      const fastestSolveSeconds =
        rawFastest !== null && rawFastest !== undefined ? Number(rawFastest) : null;

      const stats = {
        totalDuels,
        wins,
        losses,
        draws,
        winRate,
        bestWinStreak,
        currentWinStreak,
        fastestSolveSeconds,
        globalRank
      };

      // 5. Elo History (oldest first)
      const eloHistory = [...eloHistoryRows].reverse().map((row) => ({
        new_rating: Number(row.new_rating),
        change_delta: Number(row.change_delta),
        created_at: row.created_at
      }));

      // 6. Recent Duels (last 5 finished matches, newest first)
      const recentDuels = finishedMatches
        .slice(-5)
        .reverse()
        .map((m) => {
          const isP1 = Number(m.player1_id) === userId;
          let outcome = 'loss';
          if (m.result === 'draw') {
            outcome = 'draw';
          } else if (
            (m.winner_id && Number(m.winner_id) === userId) ||
            (isP1 && (m.result === 'win_p1' || m.result === 'forfeit_p2')) ||
            (!isP1 && (m.result === 'win_p2' || m.result === 'forfeit_p1'))
          ) {
            outcome = 'win';
          }
          return {
            id: m.id,
            opponent_display_name: isP1
              ? (m.p2_display || 'منافس')
              : (m.p1_display || 'منافس'),
            opponent_avatar_url: isP1
              ? (m.p2_avatar || null)
              : (m.p1_avatar || null),
            problem_name: m.problem_name,
            problem_rating: Number(m.problem_rating) || 1200,
            result: outcome,
            rating_delta: isP1
              ? Number(m.player1_rating_delta) || 0
              : Number(m.player2_rating_delta) || 0,
            ended_at: m.end_time || m.updated_at || m.created_at
          };
        });

      // 7. Top 6 topics by played
      const topicStats = Array.from(topicMap.values())
        .sort((a, b) => b.played - a.played || b.won - a.won)
        .slice(0, 6);

      // 8. Difficulty stats
      const difficultyStats = difficultyBuckets;

      // 9. Today's Quests
      const quests = questRows.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description,
        current_progress: Number(q.current_progress) || 0,
        target_count: Number(q.target_count) || 1,
        is_completed: Boolean(q.is_completed),
        xp_reward: Number(q.xp_reward) || 0,
        coins_reward: Number(q.coins_reward) || 0
      }));

      // 10. Most relevant tournament
      const tournament = tournamentRows.length > 0
        ? {
            id: tournamentRows[0].id,
            name: tournamentRows[0].name,
            slug: tournamentRows[0].slug,
            status: tournamentRows[0].status,
            start_time: tournamentRows[0].start_time,
            field_size: Number(tournamentRows[0].field_size) || 8,
            participant_count: Number(tournamentRows[0].participant_count) || 0,
            myStatus: tournamentRows[0].my_status || null
          }
        : null;

      // 11. Leaderboard Top 5 + myRankRow if not in top 5
      const top5 = top5Rows.map((u, idx) => ({
        rank: idx + 1,
        id: u.id,
        display_name: u.display_name || u.username,
        username: u.username,
        duel_rating: Number(u.duel_rating) || 1200,
        level: Number(u.level) || 1,
        avatar_url: u.avatar_url || null,
        isMe: Number(u.id) === userId
      }));

      const isUserInTop5 = top5.some((u) => u.isMe);
      const myRankRow = !isUserInTop5
        ? {
            rank: globalRank,
            id: player.id,
            display_name: player.display_name,
            username: player.username,
            duel_rating: player.duel_rating,
            level: player.level,
            avatar_url: player.avatar_url,
            isMe: true
          }
        : null;

      // 12. Badges
      const totalBadges = Number(badgeCountRows?.[0]?.total_badges) || 0;
      const earnedBadges = Number(badgeCountRows?.[0]?.earned_badges) || 0;
      const recentBadges = recentBadgeRows.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        description: b.description,
        icon_url: b.icon_url,
        awarded_at: b.awarded_at
      }));

      return res.json({
        isGuest: false,
        player,
        activeDuel,
        liveTournamentMatch,
        stats,
        eloHistory,
        recentDuels,
        topicStats,
        difficultyStats,
        quests,
        tournament,
        leaderboard: {
          top5,
          myRankRow
        },
        badges: {
          recent: recentBadges,
          earnedBadges,
          totalBadges
        }
      });
    } catch (error) {
      console.error('[Dashboard Endpoint Error]', error);
      return res.status(500).json({
        message: 'فشل تحميل بيانات لوحة الإحصائيات.',
        error: error.message
      });
    }
  }
}

module.exports = {
  dashboardController: new DashboardController(),
  xpForLevel
};

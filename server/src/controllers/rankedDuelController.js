const pool = require('../config/db');
const rankedMatchmaker = require('../services/rankedMatchmaker');

/**
 * GET /api/ranked/leaderboard
 * Returns top-N players sorted by ranked_points
 */
async function getLeaderboard(req, res) {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const [rows] = await pool.query(
      `SELECT 
         id, username, display_name, cf_handle, avatar_url,
         ranked_points, ranked_wins, ranked_losses,
         ROUND(
           CASE WHEN (ranked_wins + ranked_losses) > 0 
                THEN ranked_wins * 100.0 / (ranked_wins + ranked_losses) 
                ELSE 0 
           END, 1
         ) AS win_rate
       FROM users
       WHERE ranked_points > 0 OR ranked_wins > 0
       ORDER BY ranked_points DESC, ranked_wins DESC
       LIMIT ?`,
      [limit]
    );

    const leaderboard = rows.map((u, idx) => ({
      rank: idx + 1,
      userId: u.id,
      username: u.username,
      displayName: u.display_name || u.username,
      cfHandle: u.cf_handle,
      avatarUrl: u.avatar_url,
      rankedPoints: u.ranked_points || 0,
      wins: u.ranked_wins || 0,
      losses: u.ranked_losses || 0,
      winRate: u.win_rate || 0,
      medal: idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : null
    }));

    res.json({ leaderboard });
  } catch (err) {
    console.error('[rankedDuelController] getLeaderboard error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
}

/**
 * GET /api/ranked/me
 * Returns the authenticated user's ranked stats
 */
async function getMyRankedStats(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const [rows] = await pool.query(
      `SELECT 
         id, username, display_name, cf_handle, avatar_url,
         ranked_points, ranked_wins, ranked_losses,
         ROUND(
           CASE WHEN (ranked_wins + ranked_losses) > 0 
                THEN ranked_wins * 100.0 / (ranked_wins + ranked_losses) 
                ELSE 0 
           END, 1
         ) AS win_rate
       FROM users WHERE id = ?`,
      [userId]
    );

    if (rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const u = rows[0];

    // Get this user's rank position
    const [rankRows] = await pool.query(
      `SELECT COUNT(*) + 1 AS rank_position FROM users 
       WHERE ranked_points > ? OR (ranked_points = ? AND id < ?)`,
      [u.ranked_points, u.ranked_points, userId]
    );

    // Get recent ranked matches
    const [recentMatches] = await pool.query(
      `SELECT rd.*, 
              u_opp.username AS opp_username, u_opp.display_name AS opp_display,
              u_opp.avatar_url AS opp_avatar
       FROM ranked_duels rd
       JOIN users u_opp ON (
         CASE WHEN rd.player1_id = ? THEN rd.player2_id ELSE rd.player1_id END = u_opp.id
       )
       WHERE (rd.player1_id = ? OR rd.player2_id = ?)
         AND rd.status = 'completed'
       ORDER BY rd.end_time DESC
       LIMIT 10`,
      [userId, userId, userId]
    );

    res.json({
      userId: u.id,
      username: u.username,
      displayName: u.display_name || u.username,
      cfHandle: u.cf_handle,
      avatarUrl: u.avatar_url,
      rankedPoints: u.ranked_points || 0,
      wins: u.ranked_wins || 0,
      losses: u.ranked_losses || 0,
      winRate: u.win_rate || 0,
      rankPosition: rankRows[0]?.rank_position || null,
      recentMatches: recentMatches.map(m => {
        const isP1 = m.player1_id === userId;
        const pointsChange = isP1 ? m.ranked_points_p1 : m.ranked_points_p2;
        const won = m.winner_id === userId;
        return {
          duelId: m.id,
          roomCode: m.room_code,
          opponentName: m.opp_display || m.opp_username,
          opponentAvatar: m.opp_avatar || null,
          won,
          isDraw: !m.winner_id && m.status === 'completed',
          pointsChange,
          endTime: m.end_time
        };
      })
    });
  } catch (err) {
    console.error('[rankedDuelController] getMyRankedStats error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
}

/**
 * GET /api/ranked/duel/:roomCode
 * Returns info about a specific ranked duel
 */
async function getRankedDuel(req, res) {
  try {
    const { roomCode } = req.params;
    const [duels] = await pool.query(
      `SELECT rd.*,
              u1.username AS p1_username, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.avatar_url AS p1_avatar,
              u2.username AS p2_username, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.avatar_url AS p2_avatar,
              uw.username AS winner_username, uw.display_name AS winner_display
       FROM ranked_duels rd
       JOIN users u1 ON rd.player1_id = u1.id
       JOIN users u2 ON rd.player2_id = u2.id
       LEFT JOIN users uw ON rd.winner_id = uw.id
       WHERE rd.room_code = ?`,
      [roomCode]
    );

    if (duels.length === 0) return res.status(404).json({ error: 'Ranked duel not found' });
    const d = duels[0];

    let problem = null;
    try { problem = typeof d.problem === 'string' ? JSON.parse(d.problem) : d.problem; } catch (e) {}

    res.json({
      duelId: d.id,
      roomCode: d.room_code,
      status: d.status,
      problem,
      startTime: d.start_time,
      endTime: d.end_time,
      durationMinutes: 30,
      player1: {
        id: d.player1_id,
        username: d.p1_username,
        displayName: d.p1_display || d.p1_username,
        cfHandle: d.p1_cf,
        avatarUrl: d.p1_avatar,
        ratingBefore: d.p1_rating_before,
        pointsChange: d.ranked_points_p1
      },
      player2: {
        id: d.player2_id,
        username: d.p2_username,
        displayName: d.p2_display || d.p2_username,
        cfHandle: d.p2_cf,
        avatarUrl: d.p2_avatar,
        ratingBefore: d.p2_rating_before,
        pointsChange: d.ranked_points_p2
      },
      winnerId: d.winner_id,
      winnerName: d.winner_display || d.winner_username
    });
  } catch (err) {
    console.error('[rankedDuelController] getRankedDuel error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
}

/**
 * GET /api/ranked/active
 * Returns the current user's active ranked duel (if any)
 */
async function getActiveDuel(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const [duels] = await pool.query(
      `SELECT rd.*,
              u1.username AS p1_username, u1.display_name AS p1_display, u1.cf_handle AS p1_cf, u1.avatar_url AS p1_avatar,
              u2.username AS p2_username, u2.display_name AS p2_display, u2.cf_handle AS p2_cf, u2.avatar_url AS p2_avatar
       FROM ranked_duels rd
       JOIN users u1 ON rd.player1_id = u1.id
       JOIN users u2 ON rd.player2_id = u2.id
       WHERE (rd.player1_id = ? OR rd.player2_id = ?)
         AND rd.status = 'in_progress'
       ORDER BY rd.start_time DESC
       LIMIT 1`,
      [userId, userId]
    );

    if (duels.length === 0) return res.json({ activeDuel: null });
    const d = duels[0];
    let problem = null;
    try { problem = typeof d.problem === 'string' ? JSON.parse(d.problem) : d.problem; } catch (e) {}

    const isP1 = d.player1_id === userId;
    const opponent = isP1
      ? { id: d.player2_id, username: d.p2_username, displayName: d.p2_display || d.p2_username, cfHandle: d.p2_cf, avatarUrl: d.p2_avatar, ratingBefore: d.p2_rating_before }
      : { id: d.player1_id, username: d.p1_username, displayName: d.p1_display || d.p1_username, cfHandle: d.p1_cf, avatarUrl: d.p1_avatar, ratingBefore: d.p1_rating_before };

    res.json({
      activeDuel: {
        duelId: d.id,
        roomCode: d.room_code,
        status: d.status,
        problem,
        startTime: d.start_time,
        durationMinutes: 30,
        isPlayer1: isP1,
        opponent
      }
    });
  } catch (err) {
    console.error('[rankedDuelController] getActiveDuel error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { getLeaderboard, getMyRankedStats, getRankedDuel, getActiveDuel };


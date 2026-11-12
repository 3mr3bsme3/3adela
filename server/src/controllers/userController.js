const pool = require('../config/db');
const { uploadAsset } = require('../config/s3');

/**
 * User, Gamification, and Profile Controller
 */
class UserController {
  /**
   * Get user profile details
   */
  async getProfile(req, res) {
    try {
      // /profile/:id  → public, uses URL param
      // /profile      → requires auth, uses JWT user id
      const userId = req.params.id
        ? parseInt(req.params.id, 10)
        : (req.user ? req.user.id : null);

      if (!userId || isNaN(userId)) {
        return res.status(400).json({ message: 'User ID required.' });
      }

      const [users] = await pool.query(
        `SELECT id, username, email, display_name, cf_handle, cf_verified, cf_rating, cf_max_rating,
                cf_rank_title, duel_rating, peak_duel_rating, xp, level, coins, streak_days,
                avatar_url, frame_url, country, bio, role, created_at
         FROM users WHERE id = ?`,
        [userId]
      );

      if (users.length === 0) return res.status(404).json({ message: 'User not found.' });
      const user = users[0];

      // Badges
      const [badges] = await pool.query(
        `SELECT b.*, ub.awarded_at 
         FROM user_badges ub 
         JOIN badges b ON ub.badge_id = b.id 
         WHERE ub.user_id = ?`,
        [userId]
      );

      // Recent Duels
      const [recentMatches] = await pool.query(
        `SELECT m.*, 
                u1.username AS player1_name, u2.username AS player2_name,
                w.username AS winner_name
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         LEFT JOIN users w ON m.winner_id = w.id
         WHERE m.player1_id = ? OR m.player2_id = ?
         ORDER BY m.created_at DESC LIMIT 5`,
        [userId, userId]
      );

      return res.json({
        user,
        badges,
        recentMatches
      });
    } catch (error) {
      console.error('[User Profile Error]', error);
      return res.status(500).json({ message: 'Error fetching profile', error: error.message });
    }
  }

  /**
   * Update user profile details
   */
  async updateProfile(req, res) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ message: 'Authentication required.' });
      }

      const { display_name, bio, country, avatar_url } = req.body;

      const updates = [];
      const values = [];

      if (display_name !== undefined) {
        updates.push('display_name = ?');
        values.push(display_name ? display_name.trim() : null);
      }
      if (bio !== undefined) {
        updates.push('bio = ?');
        values.push(bio ? bio.trim() : null);
      }
      if (country !== undefined) {
        updates.push('country = ?');
        values.push(country ? country.trim() : null);
      }
      if (avatar_url !== undefined) {
        updates.push('avatar_url = ?');
        values.push(avatar_url ? avatar_url.trim() : null);
      }

      if (updates.length === 0) {
        return res.status(400).json({ message: 'No fields provided to update.' });
      }

      values.push(userId);
      await pool.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
        values
      );

      // Return refreshed user
      const [users] = await pool.query(
        `SELECT id, username, email, display_name, cf_handle, cf_verified, cf_rating, cf_max_rating,
                cf_rank_title, duel_rating, peak_duel_rating, ranked_points, ranked_wins, ranked_losses,
                xp, level, coins, streak_days, avatar_url, frame_url, country, bio, role, created_at
         FROM users WHERE id = ?`,
        [userId]
      );

      return res.json({
        message: 'Profile updated successfully.',
        user: users[0]
      });
    } catch (error) {
      console.error('[Update Profile Error]', error);
      return res.status(500).json({ message: 'Error updating profile', error: error.message });
    }
  }

  /**
   * Global Duel Leaderboard
   */
  async getLeaderboard(req, res) {
    try {
      const [leaderboard] = await pool.query(
        `SELECT id, username, display_name, cf_handle, cf_rating, cf_rank_title,
                duel_rating, xp, level, streak_days, avatar_url, country
         FROM users
         WHERE status = 'active'
         ORDER BY duel_rating DESC, xp DESC
         LIMIT 50`
      );

      return res.json(leaderboard);
    } catch (error) {
      return res.status(500).json({ message: 'Error fetching leaderboard', error: error.message });
    }
  }

  /**
   * List Daily Quests & user progress
   */
  async getDailyQuests(req, res) {
    try {
      const userId = req.user.id;

      const [quests] = await pool.query(
        `SELECT dq.*, 
                COALESCE(uq.current_progress, 0) AS current_progress,
                COALESCE(uq.is_completed, FALSE) AS is_completed,
                COALESCE(uq.is_reward_claimed, FALSE) AS is_reward_claimed
         FROM daily_quests dq
         LEFT JOIN user_quests uq ON dq.id = uq.quest_id AND uq.user_id = ? AND uq.assigned_date = CURRENT_DATE()
         WHERE dq.is_active = TRUE`,
        [userId]
      );

      return res.json(quests);
    } catch (error) {
      return res.status(500).json({ message: 'Error fetching quests', error: error.message });
    }
  }

  /**
   * List Avatar Shop items
   */
  async getShopItems(req, res) {
    try {
      const [items] = await pool.query('SELECT * FROM avatar_items WHERE is_available = TRUE ORDER BY price_coins ASC');
      return res.json(items);
    } catch (error) {
      return res.status(500).json({ message: 'Error fetching shop items', error: error.message });
    }
  }

  /**
   * Upload Avatar to AWS S3 / Cloud Storage
   */
  async uploadAvatar(req, res) {
    try {
      const userId = req.user.id;
      if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded.' });
      }

      const avatarUrl = await uploadAsset(req.file.buffer, req.file.originalname, req.file.mimetype);

      await pool.query('UPDATE users SET avatar_url = ? WHERE id = ?', [avatarUrl, userId]);

      const [users] = await pool.query(
        `SELECT id, username, email, display_name, cf_handle, cf_verified, cf_rating, cf_max_rating,
                cf_rank_title, duel_rating, peak_duel_rating, ranked_points, ranked_wins, ranked_losses,
                xp, level, coins, streak_days, avatar_url, frame_url, country, bio, role, created_at
         FROM users WHERE id = ?`,
        [userId]
      );

      return res.json({
        message: 'Avatar uploaded to Amazon S3 and stored successfully.',
        avatarUrl,
        storage: avatarUrl.includes('amazonaws.com') ? 'Amazon S3' : 'Local',
        user: users[0]
      });
    } catch (error) {
      console.error('[Upload Error]', error);
      return res.status(500).json({ message: 'Failed to upload avatar', error: error.message });
    }
  }
}

module.exports = new UserController();


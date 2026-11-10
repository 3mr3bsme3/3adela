const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const codeforcesService = require('../services/codeforcesService');

/**
 * Authentication and Codeforces Handle Verification Controller
 */
class AuthController {
  async register(req, res) {
    try {
      const { username, email, password, display_name, country } = req.body;
      if (!username || !email || !password) {
        return res.status(400).json({ message: 'Username, email, and password are required.' });
      }

      // Check existing
      const [existing] = await pool.query(
        'SELECT id FROM users WHERE username = ? OR email = ?',
        [username, email]
      );
      if (existing.length > 0) {
        return res.status(409).json({ message: 'Username or email already in use.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const [result] = await pool.query(
        `INSERT INTO users (username, email, password_hash, display_name, country, coins, level, xp, duel_rating)
         VALUES (?, ?, ?, ?, ?, 100, 1, 0, 1200)`,
        [username, email, passwordHash, display_name || username, country || 'EG']
      );

      const userId = result.insertId;
      const token = jwt.sign(
        { id: userId, username, role: 'player' },
        process.env.JWT_SECRET || '3adela_super_secret_jwt_key_2026_cloud_aast',
        { expiresIn: '7d' }
      );

      return res.status(201).json({
        message: 'Account created successfully in 3adela Arena.',
        token,
        user: { id: userId, username, email, display_name: display_name || username, duel_rating: 1200, coins: 100 }
      });
    } catch (error) {
      console.error('[Auth Error]', error);
      return res.status(500).json({ message: 'Internal server error', error: error.message });
    }
  }

  async login(req, res) {
    try {
      const { identifier, password } = req.body; // username or email
      if (!identifier || !password) {
        return res.status(400).json({ message: 'Credentials required.' });
      }

      const [users] = await pool.query(
        'SELECT * FROM users WHERE username = ? OR email = ?',
        [identifier, identifier]
      );
      if (users.length === 0) {
        return res.status(401).json({ message: 'Invalid credentials.' });
      }

      const user = users[0];
      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        return res.status(401).json({ message: 'Invalid credentials.' });
      }

      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        process.env.JWT_SECRET || '3adela_super_secret_jwt_key_2026_cloud_aast',
        { expiresIn: '7d' }
      );

      delete user.password_hash;
      return res.json({
        message: 'Login successful.',
        token,
        user
      });
    } catch (error) {
      console.error('[Auth Error]', error);
      return res.status(500).json({ message: 'Internal server error', error: error.message });
    }
  }

  /**
   * Step 1: Start Codeforces Verification Challenge
   */
  async requestCfVerification(req, res) {
    try {
      const userId = req.user.id;
      const { cf_handle } = req.body;
      if (!cf_handle) {
        return res.status(400).json({ message: 'Codeforces handle is required.' });
      }

      // Check if handle is already verified by someone else
      const [claimed] = await pool.query(
        'SELECT id FROM users WHERE cf_handle = ? AND cf_verified = TRUE AND id != ?',
        [cf_handle, userId]
      );
      if (claimed.length > 0) {
        return res.status(400).json({ message: 'This Codeforces handle is already verified by another account.' });
      }

      // Verify handle exists on Codeforces
      const cfUser = await codeforcesService.getUserInfo(cf_handle);
      if (!cfUser) {
        return res.status(404).json({ message: `Codeforces handle "${cf_handle}" does not exist on Codeforces.` });
      }

      // Generate a verification challenge on problem 4A (Watermelon) or 71A
      const challengeProblemId = '4A'; // Contest 4, Index A
      const verificationCode = `3ADELA_${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      await pool.query(
        `INSERT INTO cf_verifications (user_id, cf_handle, challenge_problem_id, verification_code, status, expires_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
        [userId, cf_handle, challengeProblemId, verificationCode, expiresAt]
      );

      return res.json({
        message: 'Verification challenge created.',
        instructions: {
          step1: `Go to Codeforces problem 4A (Watermelon): https://codeforces.com/problemset/problem/4/A`,
          step2: `Submit any code that intentionally causes a COMPILATION ERROR (e.g. submit text: "3adela verify: ${verificationCode}")`,
          step3: `Within 10 minutes, click the "Verify Now" button below.`,
          challengeProblemId,
          verificationCode,
          expiresAt
        }
      });
    } catch (error) {
      console.error('[CF Challenge Error]', error);
      return res.status(500).json({ message: 'Error initiating verification', error: error.message });
    }
  }

  /**
   * Step 2: Check Compilation Error submission on Codeforces
   */
  async confirmCfVerification(req, res) {
    try {
      const userId = req.user.id;
      const [verifs] = await pool.query(
        `SELECT * FROM cf_verifications 
         WHERE user_id = ? AND status = 'pending' AND expires_at > NOW() 
         ORDER BY id DESC LIMIT 1`,
        [userId]
      );

      if (verifs.length === 0) {
        return res.status(400).json({ message: 'No active verification challenge found. Please request a new one.' });
      }

      const challenge = verifs[0];
      const verified = await codeforcesService.verifyHandleViaCompileError(
        challenge.cf_handle,
        4,
        'A',
        Math.floor(new Date(challenge.created_at).getTime() / 1000)
      );

      if (!verified) {
        return res.status(400).json({
          message: 'Compilation error submission not detected yet on Codeforces. Please submit a CE on problem 4A and try again.'
        });
      }

      // Mark verified
      await pool.query(
        `UPDATE cf_verifications SET status = 'verified', verified_at = NOW() WHERE id = ?`,
        [challenge.id]
      );

      // Fetch rating info
      const cfUser = await codeforcesService.getUserInfo(challenge.cf_handle);
      await pool.query(
        `UPDATE users SET 
           cf_handle = ?, 
           cf_verified = TRUE, 
           cf_rating = ?, 
           cf_max_rating = ?, 
           cf_rank_title = ? 
         WHERE id = ?`,
        [
          challenge.cf_handle,
          cfUser ? (cfUser.rating || 0) : 0,
          cfUser ? (cfUser.maxRating || 0) : 0,
          cfUser ? (cfUser.rank || 'Unrated') : 'Unrated',
          userId
        ]
      );

      return res.json({
        success: true,
        message: `Codeforces handle ${challenge.cf_handle} verified successfully! Welcome to ranked 3adela Duels.`
      });
    } catch (error) {
      console.error('[CF Confirm Error]', error);
      return res.status(500).json({ message: 'Error verifying Codeforces submission', error: error.message });
    }
  }
}

module.exports = new AuthController();


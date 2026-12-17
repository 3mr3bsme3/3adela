const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { getLeaderboard, getMyRankedStats, getRankedDuel, getActiveDuel } = require('../controllers/rankedDuelController');

// Public
router.get('/leaderboard', getLeaderboard);
router.get('/duel/:roomCode', getRankedDuel);

const rankedMatchmaker = require('../services/rankedMatchmaker');

// Authenticated
router.get('/me', authenticate, getMyRankedStats);
router.get('/active', authenticate, getActiveDuel);
router.post('/duel/:id/fairplay-check', authenticate, async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code || typeof code !== 'string' || code.trim().length < 10) {
      return res.status(400).json({ message: 'يرجى لصق كود لا يقل عن 10 أحرف للفحص.' });
    }
    const result = await rankedMatchmaker.verifyRankedFairPlay(req.params.id, req.user.id, code);
    return res.json({ status: 'ok', ...result });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'فشل فحص النزاهة المصنف' });
  }
});

module.exports = router;


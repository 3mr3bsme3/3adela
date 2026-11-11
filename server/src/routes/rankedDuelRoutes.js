const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { getLeaderboard, getMyRankedStats, getRankedDuel, getActiveDuel } = require('../controllers/rankedDuelController');

// Public
router.get('/leaderboard', getLeaderboard);
router.get('/duel/:roomCode', getRankedDuel);

// Authenticated
router.get('/me', authenticate, getMyRankedStats);
router.get('/active', authenticate, getActiveDuel);

module.exports = router;


const express = require('express');
const duelController = require('../controllers/duelController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/create', authMiddleware, duelController.createDuelRoom);
router.post('/join', authMiddleware, duelController.joinDuelRoom);
router.get('/active', authMiddleware, duelController.getActiveDuel);
router.get('/:id', duelController.getDuelDetails);
router.get('/:id/submissions', duelController.getMatchSubmissions);
router.get('/:id/chat', duelController.getDuelChat);
router.post('/:id/start', authMiddleware, duelController.startMatch);
router.put('/:id/settings', authMiddleware, duelController.updateDuelSettings);
router.post('/:id/leave', authMiddleware, duelController.leaveOrCancelDuel);
router.post('/:id/poll', duelController.checkDuelSubmissions);
router.post('/fairplay/analyze', duelController.analyzeCodeStandalone);
router.post('/:id/fairplay-check', authMiddleware, duelController.fairPlayCheckDuel);
router.get('/:id/livekit-token', authMiddleware, (req, res) => duelController.getLivekitToken(req, res));

module.exports = router;


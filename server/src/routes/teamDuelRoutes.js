const express = require('express');
const teamDuelController = require('../controllers/teamDuelController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/create', authMiddleware, (req, res) => teamDuelController.createTeamDuel(req, res));
router.post('/join', authMiddleware, (req, res) => teamDuelController.joinTeamDuel(req, res));
router.get('/active', authMiddleware, (req, res) => teamDuelController.getActiveTeamDuel(req, res));
router.get('/:id', (req, res) => teamDuelController.getTeamDuelDetails(req, res));
router.post('/:id/check', (req, res) => teamDuelController.checkTeamDuelSubmissions(req, res));
router.put('/:id/rename-team', authMiddleware, (req, res) => teamDuelController.renameTeam(req, res));
router.post('/:id/switch-team', authMiddleware, (req, res) => teamDuelController.switchTeam(req, res));
router.post('/:id/ready', authMiddleware, (req, res) => teamDuelController.toggleReady(req, res));
router.post('/:id/leave', authMiddleware, (req, res) => teamDuelController.leaveTeamDuel(req, res));
router.get('/:id/chat', (req, res) => teamDuelController.getChat(req, res));
router.get('/:id/livekit-token', authMiddleware, (req, res) => teamDuelController.getLivekitToken(req, res));

module.exports = router;


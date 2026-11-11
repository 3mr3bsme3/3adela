const express = require('express');
const tournamentController = require('../controllers/tournamentController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', tournamentController.listTournaments);
router.get('/code/:code', tournamentController.getTournamentByCode);
router.get('/:id/bracket', tournamentController.getTournamentBracket);

router.post('/create', authMiddleware, tournamentController.createTournament);
router.post('/join', authMiddleware, tournamentController.joinTournament);
router.post('/:id/spectate', authMiddleware, tournamentController.registerSpectator);
router.post('/:id/start', authMiddleware, tournamentController.startTournament);
router.post('/match/:matchId/advance', authMiddleware, tournamentController.advanceMatchWinner);

module.exports = router;

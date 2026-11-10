const express = require('express');
const tournamentController = require('../controllers/tournamentController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', tournamentController.listTournaments);
router.get('/:id/bracket', tournamentController.getTournamentBracket);
router.post('/create', authMiddleware, tournamentController.createTournament);
router.post('/match/:matchId/advance', authMiddleware, tournamentController.advanceMatchWinner);

module.exports = router;


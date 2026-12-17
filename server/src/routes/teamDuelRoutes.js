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
const submissionWatcher = require('../services/submissionWatcher');

router.post('/:id/fairplay-check', authMiddleware, async (req, res) => {
  try {
    const { code, problemIndex } = req.body || {};
    if (!code || typeof code !== 'string' || code.trim().length < 10) {
      return res.status(400).json({ message: 'يرجى لصق كود لا يقل عن 10 أحرف للفحص.' });
    }
    const result = await submissionWatcher.verifyTeamFairPlay(
      req.params.id,
      req.user.id,
      problemIndex || null,
      code,
      req.app.get('io')
    );
    return res.json({ status: 'ok', ...result });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'فشل فحص النزاهة لمبارزة الفرق' });
  }
});
router.get('/:id/livekit-token', authMiddleware, (req, res) => teamDuelController.getLivekitToken(req, res));

module.exports = router;


const express = require('express');
const optionalAuthMiddleware = require('../middleware/optionalAuthMiddleware');
const { dashboardController } = require('../controllers/dashboardController');

const router = express.Router();

// GET /api/dashboard (supports authenticated users & guests)
router.get('/', optionalAuthMiddleware, (req, res) => dashboardController.getDashboard(req, res));

module.exports = router;

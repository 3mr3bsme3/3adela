const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { dashboardController } = require('../controllers/dashboardController');

const router = express.Router();

// GET /api/dashboard (authenticated)
router.get('/', authMiddleware, (req, res) => dashboardController.getDashboard(req, res));

module.exports = router;


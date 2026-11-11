require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const pool = require('../config/db');

async function initTeamDuels() {
  try {
    console.log('[Init Team Duels] Connecting to MySQL...');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duels (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        room_code VARCHAR(20) NOT NULL UNIQUE,
        title VARCHAR(150) NOT NULL DEFAULT 'مبارزة الفرق التنافسية',
        creator_id BIGINT UNSIGNED NOT NULL,
        team_count INT UNSIGNED NOT NULL DEFAULT 2,
        members_per_team INT UNSIGNED NOT NULL DEFAULT 2,
        problem_count INT UNSIGNED NOT NULL DEFAULT 3,
        duration_seconds INT NOT NULL DEFAULT 3600,
        min_rating INT DEFAULT 1000,
        max_rating INT DEFAULT 1600,
        tags JSON DEFAULT NULL,
        problems JSON DEFAULT NULL,
        start_time TIMESTAMP NULL DEFAULT NULL,
        end_time TIMESTAMP NULL DEFAULT NULL,
        winner_team_idx INT DEFAULT NULL,
        result ENUM('in_progress', 'completed', 'cancelled') DEFAULT 'in_progress',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duel_members (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        team_duel_id BIGINT UNSIGNED NOT NULL,
        team_idx INT UNSIGNED NOT NULL DEFAULT 0,
        user_id BIGINT UNSIGNED NOT NULL,
        is_ready BOOLEAN DEFAULT FALSE,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_duel_user (team_duel_id, user_id),
        FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duel_messages (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        team_duel_id BIGINT UNSIGNED NOT NULL,
        team_idx INT DEFAULT -1,
        sender_id BIGINT UNSIGNED DEFAULT NULL,
        sender_name VARCHAR(100) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    console.log('[Init Team Duels] Tables created successfully in 3adela_db!');
    process.exit(0);
  } catch (err) {
    console.error('[Init Team Duels] Error:', err);
    process.exit(1);
  }
}

initTeamDuels();

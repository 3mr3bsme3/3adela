require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const pool = require('../config/db');

async function createTables() {
  try {
    console.log('[Init Team Duel Solves] Connecting to MySQL...');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duel_solves (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        team_duel_id BIGINT UNSIGNED NOT NULL,
        team_idx INT NOT NULL,
        user_id BIGINT UNSIGNED NOT NULL,
        problem_index VARCHAR(50) NOT NULL,
        problem_name VARCHAR(150) NOT NULL,
        cf_submission_id BIGINT UNSIGNED NOT NULL,
        solved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_team_problem (team_duel_id, team_idx, problem_index),
        FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duel_submissions (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        team_duel_id BIGINT UNSIGNED NOT NULL,
        team_idx INT NOT NULL,
        user_id BIGINT UNSIGNED NOT NULL,
        cf_submission_id BIGINT UNSIGNED NOT NULL UNIQUE,
        problem_index VARCHAR(50) NOT NULL,
        problem_name VARCHAR(150) NOT NULL,
        verdict VARCHAR(50) NOT NULL,
        passed_test_count INT DEFAULT 0,
        time_consumed_ms INT DEFAULT 0,
        memory_consumed_bytes BIGINT DEFAULT 0,
        submitted_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    console.log('[Init Team Duel Solves] Tables created successfully!');
    process.exit(0);
  } catch (err) {
    console.error('[Init Team Duel Solves Error]', err);
    process.exit(1);
  }
}

createTables();


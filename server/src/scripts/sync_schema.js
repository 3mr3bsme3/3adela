require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const pool = require('../config/db');

async function addColIfMissing(table, colName, colDef) {
  const [rows] = await pool.query(
    'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, colName]
  );
  if (rows.length === 0) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN ${colName} ${colDef}`);
    console.log(`[Added Column] ${table}.${colName}`);
  } else {
    console.log(`[Already Exists] ${table}.${colName}`);
  }
}

async function syncSchema() {
  try {
    console.log('[Sync Schema] Checking and adding missing tables & columns...');

    // 1. Missing columns in users
    await addColIfMissing('users', 'ranked_points', 'INT DEFAULT 0 AFTER peak_duel_rating');
    await addColIfMissing('users', 'ranked_wins', 'INT DEFAULT 0 AFTER ranked_points');
    await addColIfMissing('users', 'ranked_losses', 'INT DEFAULT 0 AFTER ranked_wins');

    // 2. Missing columns in tournaments
    await addColIfMissing('tournaments', 'invite_code', 'VARCHAR(32) UNIQUE DEFAULT NULL AFTER slug');
    await addColIfMissing('tournaments', 'spectator_code', 'VARCHAR(32) UNIQUE DEFAULT NULL AFTER invite_code');
    await addColIfMissing('tournaments', 'problem_count', 'INT UNSIGNED DEFAULT 3 AFTER field_size');
    await addColIfMissing('tournaments', 'problem_tags', 'JSON DEFAULT NULL AFTER problem_count');
    await addColIfMissing('tournaments', 'problems', 'JSON DEFAULT NULL AFTER problem_tags');

    // 3. Missing columns in tournament_matches
    await addColIfMissing('tournament_matches', 'duel_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER winner_id');
    await addColIfMissing('tournament_matches', 'problems', 'JSON DEFAULT NULL AFTER duel_id');

    // 4. Create missing table: tournament_spectators
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tournament_spectators (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        tournament_id BIGINT UNSIGNED NOT NULL,
        user_id BIGINT UNSIGNED NOT NULL,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_tourney_spec (tournament_id, user_id),
        FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    console.log('[Checked/Created Table] tournament_spectators');

    // 5. Create missing table: team_duels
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
        team_names JSON DEFAULT NULL,
        start_time TIMESTAMP NULL DEFAULT NULL,
        end_time TIMESTAMP NULL DEFAULT NULL,
        winner_team_idx INT DEFAULT NULL,
        result ENUM('in_progress', 'completed', 'cancelled') DEFAULT 'in_progress',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    console.log('[Checked/Created Table] team_duels');
    await addColIfMissing('team_duels', 'team_names', 'JSON DEFAULT NULL AFTER problems');

    // 6. Create missing table: team_duel_members
    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_duel_members (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        team_duel_id BIGINT UNSIGNED NOT NULL,
        team_idx INT NOT NULL DEFAULT -1,
        user_id BIGINT UNSIGNED NOT NULL,
        is_ready BOOLEAN DEFAULT FALSE,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_duel_user (team_duel_id, user_id),
        FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    console.log('[Checked/Created Table] team_duel_members');

    // 7. Create missing table: team_duel_messages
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
    console.log('[Checked/Created Table] team_duel_messages');

    // 8. Create missing table: team_duel_solves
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
    console.log('[Checked/Created Table] team_duel_solves');

    // 9. Create missing table: team_duel_submissions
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
    console.log('[Checked/Created Table] team_duel_submissions');

    // 10. Create missing table: ranked_duels
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ranked_duels (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        player1_id BIGINT UNSIGNED NOT NULL,
        player2_id BIGINT UNSIGNED NOT NULL,
        winner_id BIGINT UNSIGNED DEFAULT NULL,
        loser_id BIGINT UNSIGNED DEFAULT NULL,
        problem JSON NOT NULL,
        room_code VARCHAR(32) UNIQUE NOT NULL,
        status ENUM('in_progress','completed','cancelled') DEFAULT 'in_progress',
        p1_rating_before INT DEFAULT 1200,
        p2_rating_before INT DEFAULT 1200,
        ranked_points_p1 INT DEFAULT 0,
        ranked_points_p2 INT DEFAULT 0,
        start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        end_time TIMESTAMP NULL,
        FOREIGN KEY (player1_id) REFERENCES users(id),
        FOREIGN KEY (player2_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    console.log('[Checked/Created Table] ranked_duels');

    console.log('[Sync Schema] Completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('[Sync Schema Error]', err);
    process.exit(1);
  }
}

syncSchema();


const pool = require('./src/config/db');

async function runMigration() {
  console.log('[Migration] Starting ranked duel migration...');
  
  const queries = [
    // Create ranked_duels table
    `CREATE TABLE IF NOT EXISTS ranked_duels (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    // Add ranked_points column to users (safe with IF NOT EXISTS via ALTER IGNORE)
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_points INT DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_wins INT DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_losses INT DEFAULT 0`
  ];

  for (const q of queries) {
    try {
      await pool.query(q);
      console.log('[Migration] OK:', q.substring(0, 60) + '...');
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME' || err.message.includes('Duplicate column')) {
        console.log('[Migration] Column already exists, skipping.');
      } else {
        console.error('[Migration] Error:', err.message);
      }
    }
  }

  console.log('[Migration] Done!');
  process.exit(0);
}

runMigration();


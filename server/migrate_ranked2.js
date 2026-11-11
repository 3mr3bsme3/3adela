const pool = require('./src/config/db');

async function runMigration() {
  console.log('[Migration] Adding ranked columns to users...');

  const columns = [
    { name: 'ranked_points', def: 'INT DEFAULT 0' },
    { name: 'ranked_wins', def: 'INT DEFAULT 0' },
    { name: 'ranked_losses', def: 'INT DEFAULT 0' }
  ];

  for (const col of columns) {
    try {
      // Check if column exists first
      const [rows] = await pool.query(
        'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        ['users', col.name]
      );
      if (rows.length > 0) {
        console.log('[Migration] Column already exists:', col.name);
      } else {
        await pool.query('ALTER TABLE users ADD COLUMN ' + col.name + ' ' + col.def);
        console.log('[Migration] Added column:', col.name);
      }
    } catch (err) {
      console.error('[Migration] Error on column', col.name, ':', err.message);
    }
  }

  console.log('[Migration] Done!');
  process.exit(0);
}

runMigration();


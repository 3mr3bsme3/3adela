const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || '3adela_db',
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  charset: 'utf8mb4'
});

// Test connection on boot
(async () => {
  try {
    const connection = await pool.getConnection();
    console.log(`[3adela Database] Connected successfully to MySQL database "${process.env.DB_NAME}" at ${process.env.DB_HOST}:${process.env.DB_PORT}`);
    connection.release();
  } catch (error) {
    console.warn(`[3adela Database Warning] Could not connect to MySQL: ${error.message}`);
    console.warn(`[3adela Database Hint] Please make sure MySQL Server is running and init_schema.sql is imported.`);
  }
})();

module.exports = pool;


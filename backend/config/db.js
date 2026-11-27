require('dotenv').config();

const fs = require('node:fs');
const mysql = require('mysql2');

const certificadoCa = process.env.DB_SSL_CA_PATH
    ? fs.readFileSync(process.env.DB_SSL_CA_PATH, 'utf8')
    : process.env.DB_SSL_CA?.replace(/\\n/g, '\n');

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true'
        ? {
            minVersion: 'TLSv1.2',
            rejectUnauthorized: true,
            ...(certificadoCa ? { ca: certificadoCa } : {})
        }
        : undefined,
    waitForConnections: true,
    connectionLimit: 10
});

pool.getConnection((err, connection) => {
    if (err) {
        console.error('Error de conexión:', err);
        return;
    }

    console.log('Base de datos conectada correctamente');
    connection.release();
});

module.exports = pool;

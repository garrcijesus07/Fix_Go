require('dotenv').config();
const db = require('./config/db');

const express = require('express');
const cors = require('cors');

const app = express();

const esProduccion = process.env.NODE_ENV === 'production';
const origenesPermitidos = (process.env.CORS_ORIGINS || (esProduccion ? '' : 'http://localhost:5173,http://localhost:4173'))
  .split(',')
  .map((origen) => origen.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (esProduccion) {
  const faltantes = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET', 'CORS_ORIGINS']
    .filter((nombre) => !process.env[nombre]);
  if (faltantes.length) {
    throw new Error(`Faltan variables requeridas para producción: ${faltantes.join(', ')}`);
  }
  if (process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción.');
  }
  if (process.env.DB_SSL !== 'true') {
    throw new Error('DB_SSL debe ser true en producción.');
  }
  if (origenesPermitidos.some((origen) => !origen.startsWith('https://'))) {
    throw new Error('CORS_ORIGINS debe contener únicamente orígenes HTTPS en producción.');
  }
}

app.use(cors({
  origin(origen, callback) {
    if (!origen || origenesPermitidos.includes(origen.replace(/\/$/, ''))) {
      return callback(null, true);
    }
    return callback(null, false);
  }
}));
app.use(express.json());

app.use('/api/auth', require('./routes/authRoutes')); /* ruta para endpoints*/
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/talleres', require('./routes/tallerRoutes'));
app.use('/api/categorias', require('./routes/categoriaRoutes'));
app.use('/api/vehiculos', require('./routes/vehiculoRoutes'));
app.use('/api/citas', require('./routes/citaRoutes'));
app.use('/api/mecanicos', require('./routes/mecanicoRoutes'));
app.use('/api/notificaciones', require('./routes/notificacionRoutes'));
app.use('/api/foro', require('./routes/foroRoutes'));
app.use('/api/tutoriales', require('./routes/tutorialRoutes'));

app.get('/', (req, res) => {
  res.send('API Taller Mecánico');
});

app.get('/api/health', async (req, res) => {
  try {
    await db.promise().query('SELECT 1');
    return res.status(200).json({ status: 'ok' });
  } catch (error) {
    console.error('Health check de MySQL falló:', error.code || 'DB_ERROR');
    return res.status(503).json({ status: 'unavailable' });
  }
});

const puerto = Number(process.env.PORT) || 3000;
app.listen(puerto, '0.0.0.0', () => {
  console.log(`Servidor iniciado en 0.0.0.0:${puerto}`);
});

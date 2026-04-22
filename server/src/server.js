// server/src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const app = express();

// Middleware
app.use(helmet()); // Sécurité HTTP
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://ton-domaine.com'] 
    : ['http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(morgan('dev')); // Logging
app.use(express.json()); // Parser JSON
app.use(express.urlencoded({ extended: true }));

// Route de santé
app.get('/api/health', (req, res) => {
  res.status(200).json({ 
    status: 'OK', 
    message: 'Service Médical API is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development'
  });
});

// Test de connexion DB
app.get('/api/db-test', async (req, res) => {
  try {
    const db = require('./config/database');
    const result = await db.query('SELECT NOW() as current_time');
    
    res.json({
      success: true,
      message: 'Connexion DB réussie',
      current_time: result.rows[0].current_time
    });
  } catch (error) {
    console.error('Erreur DB:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur de connexion à la base de données',
      error: error.message
    });
  }
});

// Routes API
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/doctors', require('./routes/doctor.routes'));
app.use('/api/specialities', require('./routes/speciality.routes'));
app.use('/api/doctor', require('./routes/doctor-specific.routes'));

// Routes à ajouter plus tard (commentées pour l'instant)
 app.use('/api/users', require('./routes/user.routes'));
 app.use('/api/slots', require('./routes/slot.routes'));
 app.use('/api/appointments', require('./routes/appointment.routes'));
 app.use('/api/notifications', require('./routes/notification.routes'));

// Middleware pour les routes non trouvées
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route non trouvée',
    path: req.originalUrl,
    method: req.method,
    timestamp: new Date().toISOString()
  });
});

// Middleware de gestion des erreurs
app.use((err, req, res, next) => {
  console.error('❌ Erreur serveur:', err.stack);
  
  const statusCode = err.statusCode || 500;
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  const errorResponse = {
    success: false,
    message: isDevelopment ? err.message : 'Une erreur est survenue',
    timestamp: new Date().toISOString(),
    ...(isDevelopment && { 
      error: err.message,
      stack: err.stack
    })
  };
  
  res.status(statusCode).json(errorResponse);
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Serveur démarré sur le port ${PORT}`);
  console.log(`📊 Environnement: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔗 URL: http://localhost:${PORT}`);
  console.log(`📡 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🔌 DB test: http://localhost:${PORT}/api/db-test`);
});
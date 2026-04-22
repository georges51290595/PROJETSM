// server/src/utils/helpers.js - VERSION COMPLÈTE ET CORRECTE
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
require('dotenv').config();

// Utiliser bcrypt (pas bcryptjs) pour correspondre au hash dans la base
const JWT_SECRET = process.env.JWT_SECRET || 'votre_secret_jwt_tres_securise_ici';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

const hashPassword = async (password) => {
  try {
    const saltRounds = 10;
    return await bcrypt.hash(password, saltRounds);
  } catch (error) {
    console.error('Erreur hashPassword:', error);
    throw error;
  }
};

const comparePassword = async (password, hashedPassword) => {
  try {
    return await bcrypt.compare(password, hashedPassword);
  } catch (error) {
    console.error('Erreur comparePassword:', error);
    throw error;
  }
};

const generateToken = (user) => {
  try {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        matricule: user.matricule
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
  } catch (error) {
    console.error('Erreur generateToken:', error);
    throw error;
  }
};

const verifyToken = (token) => {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    console.error('Erreur verifyToken:', error.message);
    return null;
  }
};

const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

const apiResponse = (success, message, data = null) => {
  return {
    success,
    message,
    data,
    timestamp: new Date().toISOString()
  };
};

const handleError = (res, error, customMessage = 'Erreur serveur') => {
  console.error('Erreur:', error);
  
  let message = customMessage;
  let statusCode = 500;
  
  if (error.code === '23505') {
    message = 'Cette valeur existe déjà';
    statusCode = 400;
  } else if (error.name === 'JsonWebTokenError') {
    message = 'Token invalide';
    statusCode = 401;
  } else if (error.name === 'TokenExpiredError') {
    message = 'Token expiré';
    statusCode = 401;
  } else if (error.message && error.message.includes('password')) {
    message = 'Erreur d\'authentification';
    statusCode = 401;
  }
  
  return res.status(statusCode).json(apiResponse(false, message));
};

module.exports = {
  hashPassword,
  comparePassword,
  generateToken,
  verifyToken,
  isValidEmail,
  apiResponse,
  handleError,
  JWT_SECRET,
  JWT_EXPIRES_IN
};
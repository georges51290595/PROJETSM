// server/src/routes/user.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware, requireRole } = require('../middleware/auth.middleware');
const { hashPassword, apiResponse, isValidEmail } = require('../utils/helpers');

// Récupérer le profil de l'utilisateur connecté
router.get('/profile', authMiddleware, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, email, full_name, role, matricule, created_at
       FROM users 
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Utilisateur non trouvé')
      );
    }

    res.json(
      apiResponse(true, 'Profil récupéré avec succès', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la récupération du profil:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Mettre à jour le profil
router.patch('/profile', authMiddleware, async (req, res) => {
  try {
    const { full_name } = req.body;

    if (!full_name) {
      return res.status(400).json(
        apiResponse(false, 'Nom complet requis')
      );
    }

    const result = await db.query(
      `UPDATE users 
       SET full_name = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, email, full_name, role, matricule`,
      [full_name, req.user.id]
    );

    res.json(
      apiResponse(true, 'Profil mis à jour avec succès', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la mise à jour du profil:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Changer le mot de passe
router.patch('/change-password', authMiddleware, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json(
        apiResponse(false, 'Mot de passe actuel et nouveau mot de passe requis')
      );
    }

    if (new_password.length < 6) {
      return res.status(400).json(
        apiResponse(false, 'Le nouveau mot de passe doit contenir au moins 6 caractères')
      );
    }

    // Récupérer le mot de passe actuel
    const userResult = await db.query(
      'SELECT password_hash FROM users WHERE id = $1',
      [req.user.id]
    );

    const { comparePassword } = require('../utils/helpers');
    const isPasswordValid = await comparePassword(current_password, userResult.rows[0].password_hash);

    if (!isPasswordValid) {
      return res.status(400).json(
        apiResponse(false, 'Mot de passe actuel incorrect')
      );
    }

    // Hasher le nouveau mot de passe
    const hashedPassword = await hashPassword(new_password);

    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [hashedPassword, req.user.id]
    );

    res.json(
      apiResponse(true, 'Mot de passe changé avec succès')
    );

  } catch (error) {
    console.error('Erreur lors du changement de mot de passe:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Gestion des utilisateurs (réservé aux administrateurs)
router.get('/all', authMiddleware, requireRole('ADMIN'), async (req, res) => {
  try {
    const { role } = req.query;
    
    let query = 'SELECT id, email, full_name, role, matricule, is_active, created_at FROM users';
    const params = [];
    
    if (role) {
      query += ' WHERE role = $1';
      params.push(role);
    }
    
    query += ' ORDER BY created_at DESC';

    const result = await db.query(query, params);

    res.json(
      apiResponse(true, 'Utilisateurs récupérés avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des utilisateurs:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
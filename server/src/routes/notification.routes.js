// server/src/routes/notification.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware } = require('../middleware/auth.middleware');
const { apiResponse } = require('../utils/helpers');

// Récupérer les notifications de l'utilisateur
router.get('/', authMiddleware, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, type, title, message, is_read, metadata, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.user.id]
    );

    res.json(
      apiResponse(true, 'Notifications récupérées avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des notifications:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Marquer une notification comme lue
router.patch('/:id/read', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query(
      `UPDATE notifications 
       SET is_read = true 
       WHERE id = $1 AND user_id = $2
       RETURNING id, is_read`,
      [id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Notification non trouvée')
      );
    }

    res.json(
      apiResponse(true, 'Notification marquée comme lue', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors du marquage de la notification:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Marquer toutes les notifications comme lues
router.patch('/read-all', authMiddleware, async (req, res) => {
  try {
    await db.query(
      'UPDATE notifications SET is_read = true WHERE user_id = $1',
      [req.user.id]
    );

    res.json(
      apiResponse(true, 'Toutes les notifications marquées comme lues')
    );

  } catch (error) {
    console.error('Erreur lors du marquage des notifications:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
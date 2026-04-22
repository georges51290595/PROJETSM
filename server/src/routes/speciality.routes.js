// server/src/routes/speciality.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware, requirePersonnelMedical, requireCanManageDoctors } = require('../middleware/auth.middleware');
const { apiResponse } = require('../utils/helpers');

// Récupérer toutes les spécialités médicales
router.get('/', authMiddleware, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, name, description, is_active, created_at
       FROM medical_specialities
       ORDER BY name`
    );

    res.json(
      apiResponse(true, 'Spécialités récupérées avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des spécialités:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer les spécialités disponibles (pour dropdown)
router.get('/available', authMiddleware, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, name, description
       FROM medical_specialities
       WHERE is_active = true
       ORDER BY name`
    );

    res.json(
      apiResponse(true, 'Spécialités disponibles', result.rows)
    );

  } catch (error) {
    console.error('Erreur spécialités disponibles:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Ajouter une nouvelle spécialité
router.post('/', authMiddleware, requireCanManageDoctors, async (req, res) => {
  try {
    const { name, description } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json(
        apiResponse(false, 'Nom de la spécialité requis')
      );
    }

    // Vérifier si la spécialité existe déjà
    const existing = await db.query(
      'SELECT id FROM medical_specialities WHERE LOWER(name) = LOWER($1)',
      [name.trim()]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Cette spécialité existe déjà')
      );
    }

    const result = await db.query(
      `INSERT INTO medical_specialities (name, description, is_active)
       VALUES ($1, $2, true)
       RETURNING id, name, description, is_active, created_at`,
      [name.trim(), description || null]
    );

    res.status(201).json(
      apiResponse(true, 'Spécialité créée avec succès', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur création spécialité:', error);
    
    if (error.code === '23505') { // violation de contrainte d'unicité
      return res.status(400).json(
        apiResponse(false, 'Cette spécialité existe déjà')
      );
    }
    
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Mettre à jour une spécialité
router.put('/:id', authMiddleware, requireCanManageDoctors, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, is_active } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json(
        apiResponse(false, 'Nom de la spécialité requis')
      );
    }

    // Vérifier si la spécialité existe
    const checkResult = await db.query(
      'SELECT id FROM medical_specialities WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Spécialité non trouvée')
      );
    }

    // Vérifier si le nom est déjà utilisé par une autre spécialité
    const existing = await db.query(
      'SELECT id FROM medical_specialities WHERE LOWER(name) = LOWER($1) AND id != $2',
      [name.trim(), id]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Cette spécialité existe déjà')
      );
    }

    const result = await db.query(
      `UPDATE medical_specialities 
       SET name = $1, 
           description = $2,
           is_active = $3
       WHERE id = $4
       RETURNING id, name, description, is_active`,
      [name.trim(), description || null, is_active !== undefined ? is_active : true, id]
    );

    res.json(
      apiResponse(true, 'Spécialité mise à jour avec succès', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur mise à jour spécialité:', error);
    
    if (error.code === '23505') {
      return res.status(400).json(
        apiResponse(false, 'Cette spécialité existe déjà')
      );
    }
    
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Désactiver/activer une spécialité
router.patch('/:id/status', authMiddleware, requireCanManageDoctors, async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (typeof is_active !== 'boolean') {
      return res.status(400).json(
        apiResponse(false, 'Le statut doit être un booléen')
      );
    }

    // Vérifier si la spécialité existe
    const checkResult = await db.query(
      'SELECT id FROM medical_specialities WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Spécialité non trouvée')
      );
    }

    // Ne pas désactiver la spécialité "Autre"
    if (id === 13) { // L'ID de "Autre" dans l'insertion par défaut
      return res.status(400).json(
        apiResponse(false, 'La spécialité "Autre" ne peut pas être désactivée')
      );
    }

    const result = await db.query(
      `UPDATE medical_specialities 
       SET is_active = $1
       WHERE id = $2
       RETURNING id, name, is_active`,
      [is_active, id]
    );

    res.json(
      apiResponse(true, `Spécialité ${is_active ? 'activée' : 'désactivée'} avec succès`, result.rows[0])
    );

  } catch (error) {
    console.error('Erreur changement statut spécialité:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Vérifier l'utilisation d'une spécialité avant suppression
router.get('/:id/usage', authMiddleware, requireCanManageDoctors, async (req, res) => {
  try {
    const { id } = req.params;

    // Compter le nombre de médecins utilisant cette spécialité
    const usageResult = await db.query(
      `SELECT COUNT(*) as doctor_count
       FROM doctors 
       WHERE speciality_id = $1`,
      [id]
    );

    const doctorCount = parseInt(usageResult.rows[0].doctor_count);

    res.json(
      apiResponse(true, 'Usage de la spécialité vérifié', {
        speciality_id: id,
        doctor_count: doctorCount,
        can_be_deleted: doctorCount === 0 && id !== 13 // Ne pas supprimer "Autre"
      })
    );

  } catch (error) {
    console.error('Erreur vérification usage spécialité:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Supprimer une spécialité (si non utilisée)
router.delete('/:id', authMiddleware, requireCanManageDoctors, async (req, res) => {
  try {
    const { id } = req.params;

    // Vérifier si la spécialité existe
    const checkResult = await db.query(
      'SELECT id, name FROM medical_specialities WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Spécialité non trouvée')
      );
    }

    const speciality = checkResult.rows[0];

    // Ne pas supprimer la spécialité "Autre"
    if (speciality.name === 'Autre') {
      return res.status(400).json(
        apiResponse(false, 'La spécialité "Autre" ne peut pas être supprimée')
      );
    }

    // Vérifier si la spécialité est utilisée
    const usageResult = await db.query(
      `SELECT COUNT(*) as doctor_count
       FROM doctors 
       WHERE speciality_id = $1`,
      [id]
    );

    const doctorCount = parseInt(usageResult.rows[0].doctor_count);

    if (doctorCount > 0) {
      return res.status(400).json(
        apiResponse(false, `Cette spécialité est utilisée par ${doctorCount} médecin(s)`)
      );
    }

    // Supprimer la spécialité
    await db.query(
      'DELETE FROM medical_specialities WHERE id = $1',
      [id]
    );

    res.json(
      apiResponse(true, 'Spécialité supprimée avec succès')
    );

  } catch (error) {
    console.error('Erreur suppression spécialité:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
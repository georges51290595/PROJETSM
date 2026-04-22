// server/src/routes/doctor.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware, requirePersonnelMedical, requireCanManageDoctors } = require('../middleware/auth.middleware');
const { apiResponse } = require('../utils/helpers');

// Récupérer tous les médecins avec leurs détails
router.get('/', authMiddleware,requireCanManageDoctors(), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT 
        d.id,
        d.user_id,
        u.full_name,
        u.email,
        u.matricule,
        ms.name as speciality_name,
        d.custom_speciality,
        d.description,
        d.is_active,
        d.created_at,
        d.updated_at,
        CASE 
          WHEN ms.name = 'Autre' AND d.custom_speciality IS NOT NULL THEN d.custom_speciality
          WHEN ms.name = 'Autre' AND d.custom_speciality IS NULL THEN 'Autre (à préciser)'
          ELSE ms.name 
        END as display_speciality
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       LEFT JOIN medical_specialities ms ON d.speciality_id = ms.id
       ORDER BY u.full_name`
    );

    res.json(
      apiResponse(true, 'Médecins récupérés avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des médecins:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer les médecins sans spécialité définie
router.get('/without-speciality', authMiddleware, requirePersonnelMedical (), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT 
        d.id,
        d.user_id,
        u.full_name,
        u.email,
        u.matricule,
        u.created_at as user_created,
        d.description,
        d.is_active
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       WHERE d.speciality_id IS NULL 
          OR (d.speciality_id IN (SELECT id FROM medical_specialities WHERE name = 'Autre') 
              AND d.custom_speciality IS NULL)
       ORDER BY u.created_at DESC`
    );

    res.json(
      apiResponse(true, 'Médecins sans spécialité récupérés', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des médecins sans spécialité:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer un médecin spécifique avec ses détails
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query(
      `SELECT 
        d.id,
        d.user_id,
        u.full_name,
        u.email,
        u.matricule,
        u.role,
        u.is_active as user_active,
        ms.id as speciality_id,
        ms.name as speciality_name,
        d.custom_speciality,
        d.description,
        d.is_active as doctor_active,
        d.created_at,
        d.updated_at
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       LEFT JOIN medical_specialities ms ON d.speciality_id = ms.id
       WHERE d.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Médecin non trouvé')
      );
    }

    const doctor = result.rows[0];
    
    // Si c'est "Autre" spécialité et qu'il y a une custom_speciality, on l'utilise
    if (doctor.speciality_name === 'Autre' && doctor.custom_speciality) {
      doctor.display_speciality = doctor.custom_speciality;
    } else {
      doctor.display_speciality = doctor.speciality_name || 'Non définie';
    }

    res.json(
      apiResponse(true, 'Détails médecin récupérés', doctor)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération du médecin:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Assigner ou modifier la spécialité d'un médecin
router.put('/:id/speciality', authMiddleware, requireCanManageDoctors(), async (req, res) => {
  try {
    const { id } = req.params;
    const { speciality_id, custom_speciality, description } = req.body;

    if (!speciality_id) {
      return res.status(400).json(
        apiResponse(false, 'Spécialité ID requis')
      );
    }

    // Vérifier si le médecin existe
    const doctorCheck = await db.query(
      'SELECT id, user_id FROM doctors WHERE id = $1',
      [id]
    );

    if (doctorCheck.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Médecin non trouvé')
      );
    }

    // Vérifier si la spécialité existe
    const specialityCheck = await db.query(
      'SELECT id, name FROM medical_specialities WHERE id = $1',
      [speciality_id]
    );

    if (specialityCheck.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Spécialité non trouvée')
      );
    }

    const speciality = specialityCheck.rows[0];
    
    // Si la spécialité est "Autre", vérifier qu'on a une custom_speciality
    if (speciality.name === 'Autre' && (!custom_speciality || custom_speciality.trim() === '')) {
      return res.status(400).json(
        apiResponse(false, 'Veuillez spécifier la spécialité pour "Autre"')
      );
    }

    // Mettre à jour la spécialité du médecin
    const updateQuery = `
      UPDATE doctors 
      SET speciality_id = $1, 
          custom_speciality = $2,
          description = COALESCE($3, description),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $4
      RETURNING *
    `;

    const result = await db.query(
      updateQuery,
      [speciality_id, custom_speciality || null, description, id]
    );

    const doctor = result.rows[0];
    const doctorUserId = doctorCheck.rows[0].user_id;

    // Créer une notification pour le médecin
   const specialityDisplay = speciality.name === 'Autre' ? custom_speciality : speciality.name;
    
    await db.query(
      `INSERT INTO notifications (user_id, type, title, message, metadata)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        doctorUserId,
        'DOCTOR_SPECIALITY_ASSIGNED',
        'Spécialité assignée',
        `Votre spécialité a été définie comme : ${specialityDisplay}`,
        JSON.stringify({ 
          doctor_id: id, 
          speciality_id: speciality_id,
          custom_speciality: custom_speciality,
          speciality_name: specialityDisplay 
        })
      ]
    );

    res.json(
      apiResponse(true, 'Spécialité mise à jour avec succès', {
        id: doctor.id,
        speciality_id: doctor.speciality_id,
        custom_speciality: doctor.custom_speciality,
        speciality_name: specialityDisplay,
        description: doctor.description,
        updated_at: doctor.updated_at
      })
    );

  } catch (error) {
    console.error('Erreur lors de la mise à jour de la spécialité:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});


// Activer/désactiver un médecin
router.patch('/:id/status', authMiddleware, requireCanManageDoctors (), async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (typeof is_active !== 'boolean') {
      return res.status(400).json(
        apiResponse(false, 'Le statut doit être un booléen')
      );
    }

    const result = await db.query(
      `UPDATE doctors 
       SET is_active = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, is_active, updated_at`,
      [is_active, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Médecin non trouvé')
      );
    }

    res.json(
      apiResponse(true, `Médecin ${is_active ? 'activé' : 'désactivé'} avec succès`, result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la modification du statut:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Statistiques des médecins par spécialité
router.get('/stats/by-speciality', authMiddleware, requirePersonnelMedical(), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT 
        COALESCE(
          CASE 
            WHEN ms.name = 'Autre' AND d.custom_speciality IS NOT NULL THEN d.custom_speciality
            WHEN ms.name = 'Autre' AND d.custom_speciality IS NULL THEN 'Autre (non précisé)'
            ELSE ms.name 
          END, 
          'Non assigné'
        ) as speciality,
        COUNT(*) as total_doctors,
        SUM(CASE WHEN d.is_active THEN 1 ELSE 0 END) as active_doctors,
        SUM(CASE WHEN NOT d.is_active THEN 1 ELSE 0 END) as inactive_doctors
       FROM doctors d
       LEFT JOIN medical_specialities ms ON d.speciality_id = ms.id
       GROUP BY ms.name, d.custom_speciality
       ORDER BY total_doctors DESC`
    );

    res.json(
      apiResponse(true, 'Statistiques par spécialité', result.rows)
    );

  } catch (error) {
    console.error('Erreur statistiques spécialités:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
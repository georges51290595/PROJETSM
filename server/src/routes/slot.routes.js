// server/src/routes/slot.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware, requireCanManageSchedule, requirePersonnelMedical } = require('../middleware/auth.middleware');
const { apiResponse } = require('../utils/helpers');

// Récupérer les créneaux disponibles (pour tous les utilisateurs authentifiés)
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { start_date, end_date, doctor_id } = req.query;
    
    let query = `
      SELECT 
        ts.id,
        ts.start_time,
        ts.end_time,
        ts.is_available,
        ts.max_patients,
        d.id as doctor_id,
        u.full_name as doctor_name,
        d.speciality_id,
        CASE 
          WHEN a.id IS NOT NULL THEN false
          ELSE ts.is_available
        END as actually_available
      FROM time_slots ts
      JOIN doctors d ON ts.doctor_id = d.id
      JOIN users u ON d.user_id = u.id
      LEFT JOIN appointments a ON ts.id = a.time_slot_id 
        AND a.status NOT IN ('CANCELLED_BY_OFFICER', 'CANCELLED_BY_SM', 'REJECTED')
      WHERE ts.start_time > NOW()
        AND d.is_active = true
    `;
    
    const params = [];
    let paramCount = 1;

    if (start_date) {
      query += ` AND ts.start_time >= $${paramCount}`;
      params.push(start_date);
      paramCount++;
    }

    if (end_date) {
      query += ` AND ts.end_time <= $${paramCount}`;
      params.push(end_date);
      paramCount++;
    }

    if (doctor_id) {
      query += ` AND ts.doctor_id = $${paramCount}`;
      params.push(doctor_id);
      paramCount++;
    }

    // Si c'est un médecin, ne voir que ses propres créneaux
    if (req.user.role === 'DOCTOR') {
      const doctorResult = await db.query(
        'SELECT id FROM doctors WHERE user_id = $1',
        [req.user.id]
      );
      
      if (doctorResult.rows.length > 0) {
        query += ` AND ts.doctor_id = $${paramCount}`;
        params.push(doctorResult.rows[0].id);
        paramCount++;
      }
    }

    query += ` ORDER BY ts.start_time ASC`;

    const result = await db.query(query, params);

    res.json(
      apiResponse(true, 'Créneaux récupérés avec succès', result.rows)
    );
  } catch (error) {
    console.error('Erreur lors de la récupération des créneaux:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Créer un créneau
// Créer un créneau
router.post('/', authMiddleware, requireCanManageSchedule(), async (req, res) => {
  try {
    let { doctor_id, start_time, end_time, max_patients } = req.body;

    // Si c'est un médecin, il ne peut créer que pour lui-même
    if (req.user.role === 'MEDECIN') {
      const doctorResult = await db.query(
        'SELECT id FROM doctors WHERE user_id = $1 AND is_active = true',
        [req.user.id]
      );

      if (doctorResult.rows.length === 0) {
        return res.status(404).json(apiResponse(false, 'Médecin non trouvé'));
      }

      doctor_id = doctorResult.rows[0].id;
    }

    // Validation des champs
    if (!doctor_id || !start_time || !end_time) {
      return res.status(400).json(
        apiResponse(false, 'Tous les champs obligatoires doivent être remplis')
      );
    }

    const startTime = new Date(start_time);
    const endTime = new Date(end_time);

    if (startTime >= endTime) {
      return res.status(400).json(
        apiResponse(false, 'L\'heure de début doit être avant l\'heure de fin')
      );
    }

    if (startTime < new Date()) {
      return res.status(400).json(
        apiResponse(false, 'Impossible de créer un créneau dans le passé')
      );
    }

    // Vérifier si le médecin existe
    const doctorResultCheck = await db.query(
      'SELECT id FROM doctors WHERE id = $1 AND is_active = true',
      [doctor_id]
    );

    if (doctorResultCheck.rows.length === 0) {
      return res.status(404).json(apiResponse(false, 'Médecin non trouvé'));
    }

    // Vérifier les conflits de créneaux pour ce médecin
    const conflictResult = await db.query(
      `SELECT id FROM time_slots 
       WHERE doctor_id = $1 
         AND (
           (start_time <= $2 AND end_time > $2) OR
           (start_time < $3 AND end_time >= $3) OR
           (start_time >= $2 AND end_time <= $3)
         )`,
      [doctor_id, startTime, endTime]
    );

    if (conflictResult.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Conflit de créneau avec un autre créneau existant')
      );
    }

    // Créer le créneau
    const result = await db.query(
      `INSERT INTO time_slots 
       (doctor_id, start_time, end_time, max_patients, is_available)
       VALUES ($1, $2, $3, $4, true)
       RETURNING *`,
      [doctor_id, startTime, endTime, max_patients || 1]
    );

    res.status(201).json(
      apiResponse(true, 'Créneau créé avec succès', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la création du créneau:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Mettre à jour un créneau
router.patch('/:id', authMiddleware, requireCanManageSchedule(), async (req, res) => {
  try {
    const { id } = req.params;
    const { is_available } = req.body;

    // Vérifier si le créneau existe
    const slotResult = await db.query(
      'SELECT * FROM time_slots WHERE id = $1',
      [id]
    );

    if (slotResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Créneau non trouvé')
      );
    }

    // Vérifier si le créneau a un rendez-vous
    const appointmentResult = await db.query(
      `SELECT id FROM appointments 
       WHERE time_slot_id = $1 
         AND status IN ('PENDING', 'CONFIRMED')`,
      [id]
    );

    if (appointmentResult.rows.length > 0 && !is_available) {
      return res.status(400).json(
        apiResponse(false, 'Impossible de désactiver un créneau avec un rendez-vous actif')
      );
    }

    // Mettre à jour le créneau
    const updateResult = await db.query(
      'UPDATE time_slots SET is_available = $1 WHERE id = $2 RETURNING *',
      [is_available, id]
    );

    res.json(
      apiResponse(true, 'Créneau mis à jour avec succès', updateResult.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la mise à jour du créneau:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Supprimer un créneau
router.delete('/:id', authMiddleware, requireCanManageSchedule(), async (req, res) => {
  try {
    const { id } = req.params;

    // Vérifier si le créneau a un rendez-vous
    const appointmentResult = await db.query(
      `SELECT id FROM appointments 
       WHERE time_slot_id = $1 
         AND status IN ('PENDING', 'CONFIRMED')`,
      [id]
    );

    if (appointmentResult.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Impossible de supprimer un créneau avec un rendez-vous actif')
      );
    }

    // Supprimer le créneau
    const deleteResult = await db.query(
      'DELETE FROM time_slots WHERE id = $1 RETURNING *',
      [id]
    );

    if (deleteResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Créneau non trouvé')
      );
    }

    res.json(
      apiResponse(true, 'Créneau supprimé avec succès')
    );

  } catch (error) {
    console.error('Erreur lors de la suppression du créneau:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
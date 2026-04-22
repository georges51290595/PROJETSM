// server/src/routes/doctor-specific.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authMiddleware, requireMedecin } = require('../middleware/auth.middleware');
const { apiResponse } = require('../utils/helpers');

// Récupérer les rendez-vous du médecin connecté
router.get('/my-appointments', authMiddleware, requireMedecin(), async (req, res) => {
  try {
    // Récupérer l'ID du médecin
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    const result = await db.query(
      `SELECT 
        a.id,
        a.status,
        a.reason,
        a.symptoms,
        a.priority,
        a.notes,
        a.created_at,
        a.updated_at,
        ts.start_time,
        ts.end_time,
        u.full_name as officer_name,
        u.matricule as officer_matricule,
        u.email as officer_email
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       JOIN users u ON a.officer_id = u.id
       WHERE a.doctor_id = $1
       AND a.status NOT IN ('REJECTED', 'CANCELLED_BY_OFFICER', 'CANCELLED_BY_SM')
       ORDER BY ts.start_time ASC`,
      [doctorId]
    );

    res.json(
      apiResponse(true, 'Rendez-vous récupérés avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des RDV médecin:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer les détails d'un rendez-vous spécifique
router.get('/appointments/:id', authMiddleware, requireMedecin (), async (req, res) => {
  try {
    const { id } = req.params;

    // Récupérer l'ID du médecin
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    const result = await db.query(
      `SELECT 
        a.id,
        a.status,
        a.reason,
        a.symptoms,
        a.priority,
        a.notes,
        a.created_at,
        a.updated_at,
        ts.start_time,
        ts.end_time,
        u.full_name as officer_name,
        u.matricule as officer_matricule,
        u.email as officer_email,
        u.created_at as officer_since
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       JOIN users u ON a.officer_id = u.id
       WHERE a.id = $1 AND a.doctor_id = $2`,
      [id, doctorId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Rendez-vous non trouvé ou ne vous appartient pas')
      );
    }

    res.json(
      apiResponse(true, 'Détails du rendez-vous récupérés', result.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la récupération du RDV:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer les créneaux du médecin connecté
router.get('/my-slots', authMiddleware, requireMedecin (), async (req, res) => {
  try {
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    const { start_date, end_date } = req.query;
    
    let query = `
      SELECT 
        ts.id,
        ts.start_time,
        ts.end_time,
        ts.is_available,
        ts.max_patients,
        ts.created_at,
        CASE 
          WHEN a.id IS NOT NULL THEN false
          ELSE ts.is_available
        END as actually_available,
        a.id as appointment_id,
        a.status as appointment_status,
        u.full_name as patient_name,
        u.matricule as patient_matricule
      FROM time_slots ts
      LEFT JOIN appointments a ON ts.id = a.time_slot_id 
        AND a.status NOT IN ('CANCELLED_BY_OFFICER', 'CANCELLED_BY_SM', 'REJECTED')
      LEFT JOIN users u ON a.officer_id = u.id
      WHERE ts.doctor_id = $1
    `;
    
    const params = [doctorId];
    let paramCount = 2;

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

// Mettre à jour les notes de consultation
router.patch('/appointments/:id/consultation', authMiddleware, requireMedecin (), async (req, res) => {
  try {
    const { id } = req.params;
    const { consultation_notes, diagnosis, prescription, status } = req.body;

    // Récupérer l'ID du médecin
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    // Vérifier que le RDV appartient au médecin
    const appointmentResult = await db.query(
      'SELECT id FROM appointments WHERE id = $1 AND doctor_id = $2',
      [id, doctorId]
    );

    if (appointmentResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Rendez-vous non trouvé ou ne vous appartient pas')
      );
    }

    // Mettre à jour la consultation
    const updateResult = await db.query(
      `UPDATE appointments 
       SET notes = COALESCE($1, notes),
           updated_at = CURRENT_TIMESTAMP,
           status = COALESCE($2, status, 'DONE')
       WHERE id = $3
       RETURNING *`,
      [consultation_notes, status, id]
    );

    // Créer une notification pour l'officier
    const appointmentInfo = await db.query(
      `SELECT a.officer_id, u.full_name as doctor_name
       FROM appointments a
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       WHERE a.id = $1`,
      [id]
    );

    if (appointmentInfo.rows.length > 0) {
      const officerId = appointmentInfo.rows[0].officer_id;
      const doctorName = appointmentInfo.rows[0].doctor_name;
      
      await db.query(
        `INSERT INTO notifications (user_id, type, title, message, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          officerId,
          'APPOINTMENT_UPDATED',
          'Consultation terminée',
          `Le Dr. ${doctorName} a terminé votre consultation`,
          JSON.stringify({ appointment_id: id, status: status || 'DONE' })
        ]
      );
    }

    res.json(
      apiResponse(true, 'Consultation mise à jour avec succès', updateResult.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la mise à jour de la consultation:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Changer le statut d'un rendez-vous (CONFIRMED, REJECTED, etc.)
router.patch('/appointments/:id/status', authMiddleware, requireMedecin (), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !['CONFIRMED', 'REJECTED', 'DONE', 'NO_SHOW'].includes(status)) {
      return res.status(400).json(
        apiResponse(false, 'Statut invalide')
      );
    }

    // Récupérer l'ID du médecin
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    // Vérifier que le RDV appartient au médecin
    const appointmentResult = await db.query(
      'SELECT id FROM appointments WHERE id = $1 AND doctor_id = $2',
      [id, doctorId]
    );

    if (appointmentResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Rendez-vous non trouvé ou ne vous appartient pas')
      );
    }

    // Mettre à jour le statut
    const updateResult = await db.query(
      `UPDATE appointments 
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    // Créer une notification pour l'officier
    const appointmentInfo = await db.query(
      `SELECT a.officer_id, u.full_name as doctor_name
       FROM appointments a
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       WHERE a.id = $1`,
      [id]
    );

    if (appointmentInfo.rows.length > 0) {
      const officerId = appointmentInfo.rows[0].officer_id;
      const doctorName = appointmentInfo.rows[0].doctor_name;
      
      let message = '';
      let title = '';
      
      switch(status) {
        case 'CONFIRMED':
          title = 'Rendez-vous confirmé';
          message = `Le Dr. ${doctorName} a confirmé votre rendez-vous`;
          break;
        case 'REJECTED':
          title = 'Rendez-vous rejeté';
          message = `Le Dr. ${doctorName} a rejeté votre rendez-vous`;
          break;
        case 'DONE':
          title = 'Consultation terminée';
          message = `Le Dr. ${doctorName} a marqué votre consultation comme terminée`;
          break;
        case 'NO_SHOW':
          title = 'Absence notée';
          message = `Le Dr. ${doctorName} a noté votre absence au rendez-vous`;
          break;
      }
      
      await db.query(
        `INSERT INTO notifications (user_id, type, title, message, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          officerId,
          'APPOINTMENT_STATUS_CHANGED',
          title,
          message,
          JSON.stringify({ appointment_id: id, status: status })
        ]
      );
    }

    res.json(
      apiResponse(true, 'Statut mis à jour avec succès', updateResult.rows[0])
    );

  } catch (error) {
    console.error('Erreur lors de la mise à jour du statut:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Récupérer les statistiques du médecin
router.get('/stats', authMiddleware, requireMedecin(), async (req, res) => {
  try {
    // Récupérer l'ID du médecin
    const doctorResult = await db.query(
      'SELECT id FROM doctors WHERE user_id = $1',
      [req.user.id]
    );

    if (doctorResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Profil médecin non trouvé')
      );
    }

    const doctorId = doctorResult.rows[0].id;

    // Statistiques des rendez-vous
    const statsResult = await db.query(
      `SELECT 
        COUNT(*) as total_appointments,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'CONFIRMED' THEN 1 ELSE 0 END) as confirmed,
        SUM(CASE WHEN status = 'DONE' THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) as rejected,
        SUM(CASE WHEN status = 'NO_SHOW' THEN 1 ELSE 0 END) as no_show,
        SUM(CASE WHEN status = 'CANCELLED_BY_OFFICER' THEN 1 ELSE 0 END) as cancelled_by_officer,
        SUM(CASE WHEN status = 'CANCELLED_BY_SM' THEN 1 ELSE 0 END) as cancelled_by_sm
       FROM appointments 
       WHERE doctor_id = $1`,
      [doctorId]
    );

    // Rendez-vous de cette semaine
    const weeklyResult = await db.query(
      `SELECT 
        DATE(ts.start_time) as date,
        COUNT(*) as appointments_count
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       WHERE a.doctor_id = $1 
         AND ts.start_time >= CURRENT_DATE - INTERVAL '7 days'
       GROUP BY DATE(ts.start_time)
       ORDER BY date`,
      [doctorId]
    );

    res.json(
      apiResponse(true, 'Statistiques récupérées', {
        appointments: statsResult.rows[0],
        weekly_stats: weeklyResult.rows
      })
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

module.exports = router;
// server/src/routes/appointment.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { 
  authMiddleware, 
  requireOfficer, 
  requireStaff,
  requireCanBook,
  requireCanManageAppointments 
} = require('../middleware/auth.middleware');
const { sendEmail } = require('../services/email.service');
const { apiResponse } = require('../utils/helpers');

// ========== ROUTES OFFICIERS ==========

// Récupérer les rendez-vous de l'officier connecté
router.get('/my-RDV', authMiddleware, requireOfficer(), async (req, res) => {
  try {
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
        d.id as doctor_id,
        u.full_name as doctor_name,
        d.custom_speciality
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       WHERE a.officer_id = $1
       ORDER BY ts.start_time DESC`,
      [req.user.id]
    );
    // ========== AJOUT : GÉNÉRER LES RAPPELS ==========
    // Pour chaque RDV confirmé, créer des rappels toutes les 30 minutes à partir de 3h avant
    for (const appointment of result.rows) {
      if (appointment.status === 'CONFIRMED') {
        const appointmentTime = new Date(appointment.start_time);
        const now = new Date();
        const timeDiff = appointmentTime.getTime() - now.getTime();
        const hoursDiff = timeDiff / (1000 * 60 * 60);
        
        // Si le RDV est dans moins de 3 heures et plus de 0 heures
        if (hoursDiff > 0 && hoursDiff <= 3) {
          // Calculer combien de rappels doivent être créés
          const numberOfReminders = Math.floor((3 - hoursDiff) / 0.5) + 1; // Toutes les 30 minutes
          
          for (let i = 0; i < numberOfReminders; i++) {
            const reminderHours = 3 - (i * 0.5); // 3h, 2h30, 2h, 1h30, 1h, 30min
            const reminderTime = new Date(appointmentTime.getTime() - (reminderHours * 60 * 60 * 1000));
            
            // Vérifier si le rappel est déjà passé (doit être visible maintenant)
            if (reminderTime <= now) {
              const reminderType = `APPOINTMENT_REMINDER_${reminderHours === 3 ? '3H' : reminderHours === 2.5 ? '2H30' : reminderHours === 2 ? '2H' : reminderHours === 1.5 ? '1H30' : reminderHours === 1 ? '1H' : '30MIN'}`;
              
              // Vérifier si cette notification existe déjà
              const existingNotification = await db.query(
                `SELECT id FROM notifications 
                 WHERE user_id = $1 
                  AND type = $2
                  AND metadata->>'appointment_id' = $3`,
                  [req.user.id, reminderType, appointment.id]

              );
              //[req.user.id, reminderType, appointment.id.toString()]

              
              if (existingNotification.rows.length === 0) {
                // Créer la notification de rappel
                await db.query(
                  `INSERT INTO notifications 
                   (user_id, type, title, message, metadata, created_at)
                   VALUES ($1, $2, $3, $4, $5, $6)`,
                  [
                    req.user.id,
                    reminderType,
                    `Rappel de rendez-vous - ${reminderHours === 3 ? '3 heures' : reminderHours === 2.5 ? '2h30' : reminderHours === 2 ? '2 heures' : reminderHours === 1.5 ? '1h30' : reminderHours === 1 ? '1 heure' : '30 minutes'}`,
                    `Votre rendez-vous avec le Dr. ${appointment.doctor_name} est dans ${reminderHours === 3 ? '3 heures' : reminderHours === 2.5 ? '2 heures 30' : reminderHours === 2 ? '2 heures' : reminderHours === 1.5 ? '1 heure 30' : reminderHours === 1 ? '1 heure' : '30 minutes'}`,
                    { 
                      appointment_id: appointment.id,
                      appointment_time: appointment.start_time,
                      doctor_name: appointment.doctor_name,
                      reminder_hours: reminderHours
                    },
                    reminderTime // Date de création = heure du rappel
                  ]
                );
              }
            }
          }
        }
      }
    }
    // ========== FIN DE L'AJOUT ==========
    res.json(
      apiResponse(true, 'Rendez-vous récupérés avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des RDV:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Prendre un nouveau rendez-vous
router.post('/', authMiddleware, requireCanBook(), async (req, res) => {
  try {
    const { time_slot_id, doctor_id, reason, symptoms, priority } = req.body;

    // Validation
    if (!time_slot_id || !doctor_id) {
      return res.status(400).json(
        apiResponse(false, 'Créneau et médecin requis')
      );
    }

    // Vérifier si le créneau existe et est disponible pour nouvelles demandes
    const slotResult = await db.query(
      `SELECT ts.*, u.full_name as doctor_name
       FROM time_slots ts
       JOIN doctors d ON ts.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       WHERE ts.id = $1 
         AND ts.is_available = true  
         AND ts.doctor_id = $2
         AND ts.start_time > NOW()`,
      [time_slot_id, doctor_id]
    );

    if (slotResult.rows.length === 0) {
      return res.status(400).json(
        apiResponse(false, 'Créneau indisponible pour les nouvelles demandes')
      );
    }

    const slot = slotResult.rows[0];

    // Vérifier si l'officier a déjà un rendez-vous à cette période
    const existingAppointment = await db.query(
      `SELECT a.id 
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       WHERE a.officer_id = $1 
         AND ts.start_time::date = $2::date
         AND EXTRACT(HOUR FROM ts.start_time) = EXTRACT(HOUR FROM $2::timestamp)
         AND a.status IN ('PENDING', 'CONFIRMED')`,
      [req.user.id, slot.start_time]
    );

    if (existingAppointment.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Vous avez déjà un rendez-vous prévu à cette date et heure')
      );
    }

    // Commencer une transaction
    await db.query('BEGIN');

    // Créer le rendez-vous
    const appointmentResult = await db.query(
      `INSERT INTO appointments 
       (officer_id, doctor_id, time_slot_id, reason, symptoms, priority, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING')
       RETURNING *`,
      [req.user.id, doctor_id, time_slot_id, reason, symptoms, priority || 3]
    );

    // Vérifier si le créneau atteint son maximum de patients CONFIRMÉS
    // (mais garder is_available = true tant que max_patients n'est pas atteint pour les confirmations)
    const confirmedCountResult = await db.query(
      `SELECT COUNT(*) as confirmed_count
       FROM appointments 
       WHERE time_slot_id = $1 
         AND status = 'CONFIRMED'`,
      [time_slot_id]
    );

    const confirmedCount = parseInt(confirmedCountResult.rows[0].confirmed_count);
    
    // Si le créneau est maintenant complet (confirmations >= max_patients)
    if (confirmedCount >= slot.max_patients) {
      await db.query(
        'UPDATE time_slots SET is_available = false WHERE id = $1',
        [time_slot_id]
      );
    }

    await db.query('COMMIT');

    const appointment = appointmentResult.rows[0];

    // Envoyer une notification au personnel SM (SANS injection SQL)
    await db.query(
      `INSERT INTO notifications 
       (user_id, type, title, message, metadata)
       SELECT id, 'NEW_APPOINTMENT', 'Nouveau rendez-vous', 
              'Un officier a pris un nouveau rendez-vous',
              $1::jsonb
       FROM users WHERE role IN ('PERSONNEL_MEDICAL')`,
      [{ appointment_id: appointment.id }]
    );

    // Envoyer un email de confirmation
    try {
      await sendEmail(
        req.user.email,
        'appointmentConfirmation',
        {
          patientName: req.user.full_name,
          appointmentDate: slot.start_time,
          doctorName: slot.doctor_name
        }
      );
    } catch (emailError) {
      console.error('Erreur lors de l\'envoi de l\'email:', emailError);
    }

    res.status(201).json(
      apiResponse(true, 'Demande de rendez-vous envoyée avec succès. En attente de confirmation.', appointment)
    );

  } catch (error) {
    await db.query('ROLLBACK');
    console.error('Erreur lors de la prise de RDV:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur lors de la prise de rendez-vous')
    );
  }
});

// Annuler un rendez-vous
router.patch('/:id/cancel', authMiddleware, requireOfficer(), async (req, res) => {
  try {
    const appointmentId = req.params.id;

    // Vérifier si le rendez-vous appartient à l'officier
    const appointmentResult = await db.query(
      `SELECT a.*, ts.start_time, ts.id as time_slot_id, 
              ts.max_patients, u.full_name as doctor_name
       FROM appointments a
       JOIN time_slots ts ON a.time_slot_id = ts.id
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       WHERE a.id = $1 AND a.officer_id = $2`,
      [appointmentId, req.user.id]
    );

    if (appointmentResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Rendez-vous non trouvé')
      );
    }

    const appointment = appointmentResult.rows[0];

    // Vérifier si l'annulation est possible
    const appointmentTime = new Date(appointment.start_time);
    const now = new Date();
    const hoursDifference = (appointmentTime - now) / (1000 * 60 * 60);

    if (hoursDifference < 2 && appointment.status === 'CONFIRMED') {
      return res.status(400).json(
        apiResponse(false, 'Annulation impossible moins de 2 heures avant le rendez-vous')
      );
    }

    // Commencer une transaction
    await db.query('BEGIN');

    // Mettre à jour le statut du rendez-vous
    await db.query(
      `UPDATE appointments 
       SET status = 'CANCELLED_BY_OFFICER', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [appointmentId]
    );

    // Gérer la disponibilité du créneau selon le statut et max_patients
    if (appointment.status === 'CONFIRMED') {
      // Si le RDV était CONFIRMÉ, vérifier combien de confirmations restent

      // ========== AJOUT : SUPPRIMER LES RAPPELS ==========
  // Supprimer toutes les notifications de rappel pour ce RDV
  await db.query(
    `DELETE FROM notifications 
     WHERE user_id = $1 
       AND type LIKE 'APPOINTMENT_REMINDER_%'
       AND metadata->>'appointment_id' = $2`,
    [req.user.id, appointmentId]
  );
  //[req.user.id, appointmentId.toString()]
  // ========== FIN DE L'AJOUT ==========

      const confirmedCountResult = await db.query(
        `SELECT COUNT(*) as confirmed_count
         FROM appointments 
         WHERE time_slot_id = $1 
           AND status = 'CONFIRMED'`,
        [appointment.time_slot_id]
      );

      const currentConfirmedCount = parseInt(confirmedCountResult.rows[0].confirmed_count);
      // On vient d'annuler un RDV confirmé, donc après annulation il en restera (currentConfirmedCount - 1)
      const remainingAfterCancellation = currentConfirmedCount - 1;
      
      // Vérifier si le créneau doit être rouvert
      if (remainingAfterCancellation < appointment.max_patients) {
        // Il y a de la place, rouvrir aux nouvelles demandes
        await db.query(
          'UPDATE time_slots SET is_available = true WHERE id = $1',
          [appointment.time_slot_id]
        );
      } else {
        // Toujours complet, garder fermé
        await db.query(
          'UPDATE time_slots SET is_available = false WHERE id = $1',
          [appointment.time_slot_id]
        );
      }
    } else {
      // Si le RDV était PENDING (en attente), toujours rouvrir le créneau
      await db.query(
        'UPDATE time_slots SET is_available = true WHERE id = $1',
        [appointment.time_slot_id]
      );
    }

    // Envoyer une notification au personnel SM (SANS injection SQL)
    await db.query(
      `INSERT INTO notifications 
       (user_id, type, title, message, metadata)
       SELECT id, 'APPOINTMENT_CANCELLED', 'Rendez-vous annulé', 
              'Un officier a annulé son rendez-vous',
              $1::jsonb
       FROM users WHERE role IN ('PERSONNEL_MEDICAL')`,
      [{ appointment_id: appointmentId }]
    );

    await db.query('COMMIT');

    // Envoyer un email de confirmation d'annulation
    try {
      await sendEmail(
        req.user.email,
        'appointmentCancellation',
        {
          patientName: req.user.full_name,
          appointmentDate: appointment.start_time,
          doctorName: appointment.doctor_name,
          reason: 'Annulation par l\'officier'
        }
      );
    } catch (emailError) {
      console.error('Erreur lors de l\'envoi de l\'email:', emailError);
    }

    res.json(
      apiResponse(true, 'Rendez-vous annulé avec succès')
    );

  } catch (error) {
    await db.query('ROLLBACK');
    console.error('Erreur lors de l\'annulation:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur lors de l\'annulation')
    );
  }
});

// ========== ROUTES PERSONNEL SM ET MÉDECINS ==========

// Récupérer tous les rendez-vous
router.get('/', authMiddleware, requireCanManageAppointments(), async (req, res) => {
  try {
    const { status, date, doctor_id } = req.query;
    
    let query = `
      SELECT 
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
        ts.max_patients,
        d.id as doctor_id,
        du.full_name as doctor_name,
        d.speciality_id,
        u.full_name as officer_name,
        u.matricule as officer_matricule,
        u.email as officer_email,
        (SELECT COUNT(*) FROM appointments a2 
         WHERE a2.time_slot_id = ts.id 
         AND a2.status = 'CONFIRMED') as confirmed_count,
        (SELECT COUNT(*) FROM appointments a2 
         WHERE a2.time_slot_id = ts.id 
         AND a2.status = 'PENDING') as pending_count,
        CASE 
          WHEN (SELECT COUNT(*) FROM appointments a2 
                WHERE a2.time_slot_id = ts.id 
                AND a2.status = 'CONFIRMED') >= ts.max_patients 
          THEN 'COMPLET'
          ELSE 'DISPONIBLE'
        END as slot_status
      FROM appointments a
      JOIN time_slots ts ON a.time_slot_id = ts.id
      JOIN doctors d ON a.doctor_id = d.id
      JOIN users du ON d.user_id = du.id
      JOIN users u ON a.officer_id = u.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 1;

    if (status) {
      query += ` AND a.status = $${paramCount}`;
      params.push(status);
      paramCount++;
    }

    if (date) {
      query += ` AND DATE(ts.start_time) = $${paramCount}`;
      params.push(date);
      paramCount++;
    }

    if (doctor_id) {
      query += ` AND a.doctor_id = $${paramCount}`;
      params.push(doctor_id);
      paramCount++;
    }

    // Si c'est un médecin, ne voir que ses propres RDV
    if (req.user.role === 'DOCTOR') {
      const doctorResult = await db.query(
        'SELECT id FROM doctors WHERE user_id = $1',
        [req.user.id]
      );
      
      if (doctorResult.rows.length > 0) {
        query += ` AND a.doctor_id = $${paramCount}`;
        params.push(doctorResult.rows[0].id);
        paramCount++;
      }
    }

    query += ` ORDER BY ts.start_time DESC`;

    const result = await db.query(query, params);

    res.json(
      apiResponse(true, 'Rendez-vous récupérés avec succès', result.rows)
    );

  } catch (error) {
    console.error('Erreur lors de la récupération des RDV:', error);
    res.status(500).json(
      apiResponse(false, 'Erreur serveur')
    );
  }
});

// Mettre à jour le statut d'un rendez-vous
router.patch('/:id/status', authMiddleware, requireCanManageAppointments(), async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    if (!status) {
      return res.status(400).json(
        apiResponse(false, 'Statut requis')
      );
    }

    // Vérifier les permissions pour les médecins
    if (req.user.role === 'MEDECIN') {
      const doctorResult = await db.query(
        'SELECT id FROM doctors WHERE user_id = $1',
        [req.user.id]
      );
      
      if (doctorResult.rows.length === 0) {
        return res.status(403).json(
          apiResponse(false, 'Profil médecin non trouvé')
        );
      }

      const doctorId = doctorResult.rows[0].id;
      
      // Vérifier que le RDV appartient au médecin
      const appointmentCheck = await db.query(
        'SELECT id FROM appointments WHERE id = $1 AND doctor_id = $2',
        [id, doctorId]
      );

      if (appointmentCheck.rows.length === 0) {
        return res.status(403).json(
          apiResponse(false, 'Ce rendez-vous ne vous appartient pas')
        );
      }
    }

    // Récupérer le rendez-vous avec toutes les informations nécessaires
    const appointmentResult = await db.query(
      `SELECT a.*, u.email as officer_email, u.full_name as officer_name,
              ts.start_time, du.full_name as doctor_name,
              ts.max_patients, ts.id as time_slot_id
       FROM appointments a
       JOIN users u ON a.officer_id = u.id
       JOIN time_slots ts ON a.time_slot_id = ts.id
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users du ON d.user_id = du.id
       WHERE a.id = $1`,
      [id]
    );

    if (appointmentResult.rows.length === 0) {
      return res.status(404).json(
        apiResponse(false, 'Rendez-vous non trouvé')
      );
    }

    const appointment = appointmentResult.rows[0];

    // VÉRIFICATION MAX_PATIENTS pour les CONFIRMATIONS
    if (status === 'CONFIRMED') {
      const confirmedCountResult = await db.query(
        `SELECT COUNT(*) as confirmed_count
         FROM appointments 
         WHERE time_slot_id = $1 
           AND status = 'CONFIRMED'`,
        [appointment.time_slot_id]
      );

      const confirmedCount = parseInt(confirmedCountResult.rows[0].confirmed_count);
      
      // Si on essaie de confirmer alors qu'on est déjà au maximum
      if (confirmedCount >= appointment.max_patients) {
        return res.status(400).json(
          apiResponse(false, 
            `Ce créneau a déjà atteint son maximum de ${appointment.max_patients} patients. 
             Vous pouvez refuser cette demande ou attendre une annulation.`)
        );
      }

      // Si après cette confirmation, on atteint le maximum
      if (confirmedCount + 1 >= appointment.max_patients) {
        // Fermer le créneau aux nouvelles demandes
        await db.query(
          'UPDATE time_slots SET is_available = false WHERE id = $1',
          [appointment.time_slot_id]
        );
        
        // Notifier les autres demandes en attente
        await db.query(
          `INSERT INTO notifications 
           (user_id, type, title, message, metadata)
           SELECT officer_id, 'SLOT_FULL', 'Créneau complet', 
                  'Le créneau pour lequel vous avez une demande en attente est maintenant complet',
                  $1::jsonb
           FROM appointments 
           WHERE time_slot_id = $2 
             AND status = 'PENDING'`,
          [{ time_slot_id: appointment.time_slot_id }, appointment.time_slot_id]
        );
      } else {
        // S'il reste de la place, s'assurer que le créneau reste ouvert
        await db.query(
          'UPDATE time_slots SET is_available = true WHERE id = $1',
          [appointment.time_slot_id]
        );
      }
    }

    // Mettre à jour le rendez-vous
    const updateResult = await db.query(
      `UPDATE appointments 
       SET status = $1, notes = COALESCE($2, notes), updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [status, notes, id]
    );

    // Gestion de l'annulation/refus par le personnel
    if ((status === 'REJECTED' || status === 'CANCELLED_BY_SM') && 
        appointment.status === 'CONFIRMED') {
      
  // ========== AJOUT : SUPPRIMER LES RAPPELS ==========
  // Supprimer toutes les notifications de rappel pour ce RDV
  await db.query(
    `DELETE FROM notifications 
     WHERE user_id = $1 
       AND type LIKE 'APPOINTMENT_REMINDER_%'
       AND metadata->>'appointment_id' = $2`,
       [appointment.officer_id, id]
  );
      //[appointment.officer_id, id.toString()]

  // ========== FIN DE L'AJOUT ==========


      const confirmedCountResult = await db.query(
        `SELECT COUNT(*) as confirmed_count
         FROM appointments 
         WHERE time_slot_id = $1 
           AND status = 'CONFIRMED'`,
        [appointment.time_slot_id]
      );

      const newConfirmedCount = parseInt(confirmedCountResult.rows[0].confirmed_count);
      
      // Si on était au maximum et maintenant il y a de la place
      if (newConfirmedCount < appointment.max_patients) {
        await db.query(
          'UPDATE time_slots SET is_available = true WHERE id = $1',
          [appointment.time_slot_id]
        );
      }
    }

    // Envoyer un email selon le statut
    try {
      if (status === 'CONFIRMED') {
        await sendEmail(
          appointment.officer_email,
          'appointmentConfirmation',
          {
            patientName: appointment.officer_name,
            appointmentDate: appointment.start_time,
            doctorName: appointment.doctor_name
          }
        );
      } else if (status === 'REJECTED' || status === 'CANCELLED_BY_SM') {
        await sendEmail(
          appointment.officer_email,
          'appointmentCancellation',
          {
            patientName: appointment.officer_name,
            appointmentDate: appointment.start_time,
            doctorName: appointment.doctor_name,
            reason: notes || 'Rendez-vous annulé par le Service Médical'
          }
        );
      }
    } catch (emailError) {
      console.error('Erreur lors de l\'envoi de l\'email:', emailError);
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

module.exports = router;
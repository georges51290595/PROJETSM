// server/src/services/email.service.js
const nodemailer = require('nodemailer');

// Configuration du transporteur
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: process.env.EMAIL_PORT,
  secure: process.env.EMAIL_PORT === '465', // true pour 465, false pour les autres ports
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  },
  tls: {
    rejectUnauthorized: false // À désactiver en production avec un certificat valide
  }
});

// Vérification de la connexion
transporter.verify((error, success) => {
  if (error) {
    console.error('Erreur de configuration email:', error);
  } else {
    console.log('✅ Serveur email prêt');
  }
});

// Templates d'email
const emailTemplates = {
  appointmentConfirmation: (data) => ({
    subject: 'Confirmation de votre rendez-vous médical',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Confirmation de Rendez-vous</h2>
        <p>Bonjour ${data.patientName},</p>
        <p>Votre rendez-vous médical a été confirmé.</p>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>📅 Détails du rendez-vous</h3>
          <p><strong>Date:</strong> ${new Date(data.appointmentDate).toLocaleDateString('fr-FR')}</p>
          <p><strong>Heure:</strong> ${new Date(data.appointmentDate).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
          <p><strong>Médecin:</strong> ${data.doctorName}</p>
          <p><strong>Lieu:</strong> Service Médical - Bâtiment Principal</p>
        </div>
        
        <p>Veuillez vous présenter 10 minutes avant l'heure du rendez-vous.</p>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 12px; color: #6b7280;">
            Ceci est un message automatique. Merci de ne pas y répondre.
          </p>
        </div>
      </div>
    `
  }),

  appointmentCancellation: (data) => ({
    subject: 'Annulation de votre rendez-vous médical',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #dc2626;">Annulation de Rendez-vous</h2>
        <p>Bonjour ${data.patientName},</p>
        <p>Votre rendez-vous médical a été annulé.</p>
        
        <div style="background-color: #fef2f2; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>📅 Rendez-vous annulé</h3>
          <p><strong>Date:</strong> ${new Date(data.appointmentDate).toLocaleDateString('fr-FR')}</p>
          <p><strong>Heure:</strong> ${new Date(data.appointmentDate).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
          <p><strong>Médecin:</strong> ${data.doctorName}</p>
          <p><strong>Raison:</strong> ${data.reason || 'Non spécifiée'}</p>
        </div>
        
        <p>Pour prendre un nouveau rendez-vous, connectez-vous à votre espace personnel.</p>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 12px; color: #6b7280;">
            Ceci est un message automatique. Merci de ne pas y répondre.
          </p>
        </div>
      </div>
    `
  }),

  appointmentReminder: (data) => ({
    subject: 'Rappel: Votre rendez-vous médical demain',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #059669;">Rappel de Rendez-vous</h2>
        <p>Bonjour ${data.patientName},</p>
        <p>Ceci est un rappel pour votre rendez-vous médical de demain.</p>
        
        <div style="background-color: #ecfdf5; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>📅 Détails du rendez-vous</h3>
          <p><strong>Date:</strong> ${new Date(data.appointmentDate).toLocaleDateString('fr-FR')}</p>
          <p><strong>Heure:</strong> ${new Date(data.appointmentDate).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
          <p><strong>Médecin:</strong> ${data.doctorName}</p>
          <p><strong>Lieu:</strong> Service Médical - Bâtiment Principal</p>
        </div>
        
        <p>Veuillez vous présenter 10 minutes avant l'heure du rendez-vous.</p>
        <p>Pour annuler ou modifier votre rendez-vous, connectez-vous à votre espace personnel.</p>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 12px; color: #6b7280;">
            Ceci est un message automatique. Merci de ne pas y répondre.
          </p>
        </div>
      </div>
    `
  })
};

// Fonction pour envoyer un email
const sendEmail = async (to, templateName, templateData) => {
  try {
    if (!emailTemplates[templateName]) {
      throw new Error(`Template ${templateName} non trouvé`);
    }

    const template = emailTemplates[templateName](templateData);
    
    const mailOptions = {
      from: `"Service Médical" <${process.env.EMAIL_FROM}>`,
      to: to,
      subject: template.subject,
      html: template.html
    };

    const info = await transporter.sendMail(mailOptions);
    console.log(`✅ Email envoyé à ${to}: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
    
  } catch (error) {
    console.error('❌ Erreur lors de l\'envoi de l\'email:', error);
    return { success: false, error: error.message };
  }
};

module.exports = {
  sendEmail,
  emailTemplates
};
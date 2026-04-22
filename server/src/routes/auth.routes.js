// server/src/routes/auth.routes.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { 
  hashPassword, 
  comparePassword, 
  generateToken, 
  isValidEmail,
  apiResponse
} = require('../utils/helpers');
const { ROLES, isValidRole, getAllRoles } = require('../config/roles');

// Route pour obtenir la liste des rôles disponibles
router.get('/roles', (req, res) => {
  try {
    const roles = getAllRoles().map(role => ({
      value: role,
      label: role
    }));
    
    res.json(
      apiResponse(true, 'Rôles récupérés avec succès', roles)
    );
  } catch (error) {
    console.error('❌ Erreur /roles:', error);
    res.status(500).json(
      apiResponse(false, `Erreur serveur: ${error.message}`)
    );
  }
});

// Route de test
router.get('/test', (req, res) => {
  res.json(apiResponse(true, 'API auth fonctionne'));
});

// Inscription
router.post('/register', async (req, res) => {
  console.log('📝 Tentative inscription:', { 
    email: req.body.email, 
    name: req.body.full_name,
    role: req.body.role,
    matricule:req.body.matricule
  });
  
  try {
    const { email, password, full_name, role, matricule } = req.body;

    // Validation
    if (!email || !password || !full_name || !role || !matricule) {
      return res.status(400).json(
        apiResponse(false, 'Tous les champs obligatoires doivent être remplis')
      );
    }

    // Vérifier si le rôle est valide
    if (!isValidRole(role)) {
      return res.status(400).json(
        apiResponse(false, `Rôle invalide. Rôles valides: ${getAllRoles().join(', ')}`)
      );
    }

    if (!isValidEmail(email)) {
      return res.status(400).json(
        apiResponse(false, 'Format d\'email invalide')
      );
    }

    if (password.length < 6) {
      return res.status(400).json(
        apiResponse(false, 'Le mot de passe doit contenir au moins 6 caractères')
      );
    }

    // Vérifier si l'email existe déjà
    const existingUser = await db.query(
      'SELECT id FROM users WHERE email = $1',
      [email]
    );

    if (existingUser.rows.length > 0) {
      return res.status(400).json(
        apiResponse(false, 'Cet email est déjà utilisé')
      );
    }

    // Hasher le mot de passe
    console.log('🔐 Hashage mot de passe...');
    const hashedPassword = await hashPassword(password);

    // Insérer l'utilisateur
    console.log('💾 Insertion DB...');
    const result = await db.query(
      `INSERT INTO users (email, password_hash, full_name, role, matricule, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, full_name, role, matricule, created_at`,
      [email, hashedPassword, full_name, role, matricule || null, true]
    );

    const user = result.rows[0];
    console.log('✅ Utilisateur créé ID:', user.id);
    
    // Si c'est un médecin, créer aussi une entrée dans la table doctors
    if (role === ROLES.MEDECIN) {
      console.log('👨‍⚕️ Création profil médecin...');
      try {
        // Trouver l'ID de la spécialité "Autre" par défaut
        const specialityResult = await db.query(
          'SELECT id FROM medical_specialities WHERE name = $1',
          ['Autre']
        );
        
        const defaultSpecialityId = specialityResult.rows.length > 0 ? specialityResult.rows[0].id : null;
        
        await db.query(
          `INSERT INTO doctors (user_id, speciality_id, custom_speciality, description, is_active)
           VALUES ($1, $2, $3, $4, $5)`,
          [user.id, defaultSpecialityId, null, 'Nouveau médecin - Spécialité à définir', true]
        );
        console.log('✅ Profil médecin créé (sans spécialité définie)');
      } catch (doctorError) {
        console.error('⚠️ Erreur création profil médecin:', doctorError.message);
        // On continue même si échec création médecin
      }
    }
    
    // Générer le token JWT
    console.log('🔑 Génération token...');
    const token = generateToken(user);

    console.log('🎉 Inscription réussie pour:', email);
    
    res.status(201).json(
      apiResponse(true, 'Compte créé avec succès', {
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          matricule: user.matricule
        },
        token
      })
    );

  } catch (error) {
    console.error('🔥 ERREUR CRITIQUE inscription:');
    console.error('Message:', error.message);
    console.error('Code:', error.code);
    console.error('Stack:', error.stack);
    
    // Gestion des erreurs PostgreSQL
    let errorMessage = 'Erreur serveur lors de l\'inscription';
    if (error.code === '23505') {
      errorMessage = 'Cet email est déjà utilisé';
    } else if (error.message.includes('bcrypt')) {
      errorMessage = 'Erreur de sécurité - réessayez';
    }
    
    res.status(500).json(
      apiResponse(false, errorMessage)
    );
  }
});

// Connexion
router.post('/login', async (req, res) => {
  console.log('🔐 Tentative connexion:', req.body.email);
  
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json(
        apiResponse(false, 'Email et mot de passe requis')
      );
    }

    // Récupérer l'utilisateur
    const result = await db.query(
      `SELECT id, email, password_hash, full_name, role, matricule, is_active 
       FROM users 
       WHERE email = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      console.log('❌ Email non trouvé:', email);
      return res.status(401).json(
        apiResponse(false, 'Identifiants incorrects')
      );
    }

    const user = result.rows[0];

    // Vérifier si le compte est actif
    if (!user.is_active) {
      console.log('❌ Compte désactivé:', email);
      return res.status(401).json(
        apiResponse(false, 'Compte désactivé. Contactez l\'administrateur.')
      );
    }

    // Vérifier le mot de passe
    const isPasswordValid = await comparePassword(password, user.password_hash);
    
    if (!isPasswordValid) {
      console.log('❌ Mot de passe incorrect:', email);
      return res.status(401).json(
        apiResponse(false, 'Identifiants incorrects')
      );
    }

    // Générer le token JWT
    const token = generateToken(user);

    // Mettre à jour la dernière connexion
    await db.query(
      'UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    console.log('✅ Connexion réussie:', email);
    
    res.json(
      apiResponse(true, 'Connexion réussie', {
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          matricule: user.matricule
        },
        token
      })
    );

  } catch (error) {
    console.error('🔥 Erreur connexion:', error);
    res.status(500).json(
      apiResponse(false, `Erreur serveur: ${error.message}`)
    );
  }
});

// Vérifier le token
router.post('/verify', async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json(
        apiResponse(false, 'Token manquant')
      );
    }

    // Vérifier le token avec notre fonction helper
    const { verifyToken } = require('../utils/helpers');
    const decoded = verifyToken(token);

    if (!decoded) {
      return res.status(401).json(
        apiResponse(false, 'Token invalide ou expiré')
      );
    }

    // Vérifier si l'utilisateur existe toujours
    const result = await db.query(
      'SELECT id, email, full_name, role, matricule, is_active FROM users WHERE id = $1',
      [decoded.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non trouvé')
      );
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(401).json(
        apiResponse(false, 'Compte désactivé')
      );
    }

    res.json(
      apiResponse(true, 'Token valide', {
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          matricule: user.matricule
        }
      })
    );

  } catch (error) {
    console.error('Erreur vérification token:', error);
    res.status(401).json(
      apiResponse(false, 'Token invalide ou expiré')
    );
  }
});

module.exports = router;
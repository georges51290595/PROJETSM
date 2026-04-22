// server/src/middleware/auth.middleware.js
const { verifyToken, apiResponse } = require('../utils/helpers');
const { 
  ROLES, 
  isValidRole,
  canBookAppointment,
  canManageSchedule,
  canManageAppointments,
  canManageDoctors,
  canConsult 
} = require('../config/roles');

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json(
      apiResponse(false, 'Token d\'authentification manquant')
    );
  }

  const token = authHeader.split(' ')[1];
  const decoded = verifyToken(token);

  if (!decoded) {
    return res.status(401).json(
      apiResponse(false, 'Token invalide ou expiré')
    );
  }

  if (!isValidRole(decoded.role)) {
    return res.status(401).json(
      apiResponse(false, 'Rôle utilisateur invalide')
    );
  }

  req.user = decoded;
  next();
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, `Accès interdit. Rôle requis: ${allowedRoles.join(', ')}`)
      );
    }

    next();
  };
};

const requireOfficer = () => {
  return requireRole(ROLES.OFFICIER);
};

const requirePersonnelMedical = () => {
  return requireRole(ROLES.PERSONNEL_MEDICAL);
};

const requireMedecin = () => {
  return requireRole(ROLES.MEDECIN);
};

const requireStaff = () => {
  return requireRole(ROLES.PERSONNEL_MEDICAL, ROLES.MEDECIN);
};

const requireCanBook = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!canBookAppointment(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, 'Seuls les officiers peuvent prendre des rendez-vous')
      );
    }

    next();
  };
};

const requireCanManageSchedule = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!canManageSchedule(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, 'Vous n\'êtes pas autorisé à gérer le planning')
      );
    }

    next();
  };
};

const requireCanManageAppointments = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!canManageAppointments(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, 'Vous n\'êtes pas autorisé à gérer les rendez-vous')
      );
    }

    next();
  };
};

const requireCanManageDoctors = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!canManageDoctors(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, 'Seul le personnel médical peut gérer les médecins')
      );
    }

    next();
  };
};

const requireCanConsult = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(
        apiResponse(false, 'Utilisateur non authentifié')
      );
    }

    if (!canConsult(req.user.role)) {
      return res.status(403).json(
        apiResponse(false, 'Seuls les médecins peuvent consulter')
      );
    }

    next();
  };
};

module.exports = {
  authMiddleware,
  requireRole,
  requireOfficer,
  requirePersonnelMedical,
  requireMedecin,
  requireStaff,
  requireCanBook,
  requireCanManageSchedule,
  requireCanManageAppointments,
  requireCanManageDoctors,
  requireCanConsult,
  ROLES
};
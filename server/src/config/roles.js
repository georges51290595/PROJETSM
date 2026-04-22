// Rôles en français
const ROLES = {
  OFFICIER: 'OFFICIER',
  PERSONNEL_MEDICAL: 'PERSONNEL_MEDICAL',
  MEDECIN: 'MEDECIN'
};

const ROLE_GROUPS = {
  CAN_BOOK: [ROLES.OFFICIER],
  CAN_MANAGE_SCHEDULE: [ROLES.PERSONNEL_MEDICAL, ROLES.MEDECIN],
  CAN_MANAGE_APPOINTMENTS: [ROLES.PERSONNEL_MEDICAL, ROLES.MEDECIN],
  CAN_CONSULT: [ROLES.MEDECIN],
  CAN_MANAGE_DOCTORS: [ROLES.PERSONNEL_MEDICAL], 
  STAFF: [ROLES.PERSONNEL_MEDICAL, ROLES.MEDECIN]
};

const isValidRole = (role) => {
  return Object.values(ROLES).includes(role);
};

const canBookAppointment = (userRole) => {
  return ROLE_GROUPS.CAN_BOOK.includes(userRole);
};

const canManageSchedule = (userRole) => {
  return ROLE_GROUPS.CAN_MANAGE_SCHEDULE.includes(userRole);
};

const canManageAppointments = (userRole) => {
  return ROLE_GROUPS.CAN_MANAGE_APPOINTMENTS.includes(userRole);
};

const canConsult = (userRole) => {
  return ROLE_GROUPS.CAN_CONSULT.includes(userRole);
};

const canManageDoctors = (userRole) => {
  return ROLE_GROUPS.CAN_MANAGE_DOCTORS.includes(userRole);
};

const getAllRoles = () => {
  return Object.values(ROLES);
};

const getRoleLabel = (role) => {
  return role;
};

module.exports = {
  ROLES,
  ROLE_GROUPS,
  isValidRole,
  canBookAppointment,
  canManageSchedule,
  canManageAppointments,
  canConsult,
  canManageDoctors, // ✅ AJOUTEZ CETTE LIGNE DANS LES EXPORTS !
  getAllRoles,
  getRoleLabel
};
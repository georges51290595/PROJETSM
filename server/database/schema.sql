-- Création de la base de données
CREATE DATABASE sm_rdv;

-- Connexion à la base de données
\c sm_rdv;

-- Extension pour les UUID (optionnel mais utile)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Création d'un type ENUM pour les 3 rôles
CREATE TYPE user_role AS ENUM (
  'OFFICIER',
  'PERSONNEL_MEDICAL',  
  'MEDECIN'             
);

-- Table des spécialités médicales
CREATE TABLE medical_specialities (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des utilisateurs
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    matricule VARCHAR(50) UNIQUE,
    role user_role NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des médecins
CREATE TABLE doctors (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    speciality_id INTEGER REFERENCES medical_specialities(id) ON DELETE SET NULL,
    custom_speciality VARCHAR(100), -- Pour "Autre spécialité"
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Modifier le type ENUM pour les statuts des rendez-vous
CREATE TYPE appointment_status AS ENUM (
  'PENDING',
  'CONFIRMED', 
  'REJECTED',
  'CANCELLED_BY_OFFICER',
  'CANCELLED_BY_SM',
  'DONE',
  'NO_SHOW'
);

-- Table des créneaux horaires
CREATE TABLE time_slots (
    id SERIAL PRIMARY KEY,
    doctor_id INTEGER REFERENCES doctors(id) ON DELETE CASCADE,
    start_time TIMESTAMP NOT NULL,
    end_time TIMESTAMP NOT NULL,
    is_available BOOLEAN DEFAULT true,
    max_patients INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT valid_time_range CHECK (end_time > start_time)
);

-- Table des rendez-vous
CREATE TABLE appointments (
    id SERIAL PRIMARY KEY,
    officer_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    doctor_id INTEGER REFERENCES doctors(id) ON DELETE CASCADE,
    time_slot_id INTEGER REFERENCES time_slots(id) ON DELETE CASCADE,
    status appointment_status NOT NULL DEFAULT 'PENDING',
    reason TEXT,
    symptoms TEXT,
    priority INTEGER DEFAULT 3, -- 1: Urgent, 2: Important, 3: Normal
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(officer_id, doctor_id, time_slot_id)  -- <-- ici
    --UNIQUE(time_slot_id)
);

-- Table des notifications
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT false,
    metadata JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insertion des spécialités médicales par défaut
INSERT INTO medical_specialities (name, description) VALUES
('Médecin Généraliste', 'Médecine générale'),
('Cardiologue', 'Spécialiste du cœur et des vaisseaux sanguins'),
('Dermatologue', 'Spécialiste de la peau'),
('Pédiatre', 'Spécialiste des enfants'),
('Gynécologue', 'Spécialiste de la santé féminine'),
('Psychiatre', 'Spécialiste de la santé mentale'),
('Ophtalmologue', 'Spécialiste des yeux'),
('ORL', 'Oto-rhino-laryngologiste'),
('Radiologue', 'Spécialiste de l''imagerie médicale'),
('Chirurgien', 'Spécialiste en chirurgie'),
('Médecin du Sport', 'Spécialiste en médecine sportive'),
('Médecin du Travail', 'Spécialiste en santé au travail'),
('Autre', 'Autre spécialité à préciser');


-- Index pour les performances
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_doctors_user ON doctors(user_id);
CREATE INDEX idx_doctors_speciality ON doctors(speciality_id);
CREATE INDEX idx_time_slots_doctor ON time_slots(doctor_id);
CREATE INDEX idx_time_slots_availability ON time_slots(start_time, end_time, is_available);
CREATE INDEX idx_appointments_officer ON appointments(officer_id);
CREATE INDEX idx_appointments_doctor ON appointments(doctor_id);
CREATE INDEX idx_appointments_status ON appointments(status);
CREATE INDEX idx_specialities_name ON medical_specialities(name);
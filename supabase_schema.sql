-- =========================================================
-- CITÉ DES SENTINELLES SION — STRUCTURE DE BASE DE DONNÉES SUPABASE
-- Copiez-collez ce script dans : Supabase > SQL Editor > Run
-- =========================================================

-- 1. Table Utilisateurs Pastoraux
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Pasteur',
    avatar TEXT DEFAULT 'EE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Table Événements & Cultes
CREATE TABLE IF NOT EXISTS events (
    id BIGSERIAL PRIMARY KEY,
    type TEXT NOT NULL,
    theme TEXT NOT NULL,
    date TEXT NOT NULL,
    raw_date TEXT,
    time TEXT NOT NULL,
    preacher TEXT NOT NULL,
    place TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Confirmé',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Table Timeline Liturgique
CREATE TABLE IF NOT EXISTS timeline (
    id BIGSERIAL PRIMARY KEY,
    time TEXT NOT NULL,
    duration TEXT NOT NULL,
    title TEXT NOT NULL,
    meta TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Table Chaînes de Prière
CREATE TABLE IF NOT EXISTS prayers (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    progress INTEGER DEFAULT 0,
    days TEXT NOT NULL,
    goal TEXT NOT NULL,
    participants INTEGER DEFAULT 0,
    icon TEXT DEFAULT 'fa-solid fa-fire',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Table Membres & Sentinelles
CREATE TABLE IF NOT EXISTS members (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Actif',
    role TEXT NOT NULL DEFAULT 'Sentinelle',
    avatar TEXT,
    joined TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Table Finances & Dîmes
CREATE TABLE IF NOT EXISTS finances (
    id BIGSERIAL PRIMARY KEY,
    type TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    label TEXT NOT NULL,
    date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Validé',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Table Invitations & Messages
CREATE TABLE IF NOT EXISTS invitations (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    channel TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Envoyé',
    date TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Désactivation du RLS ou politiques d'accès pour les tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE prayers ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE finances ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Events" ON events FOR SELECT USING (true);
CREATE POLICY "Public Read Timeline" ON timeline FOR SELECT USING (true);
CREATE POLICY "Public Read Prayers" ON prayers FOR SELECT USING (true);
CREATE POLICY "Service Full Access Events" ON events FOR ALL USING (true);
CREATE POLICY "Service Full Access Timeline" ON timeline FOR ALL USING (true);
CREATE POLICY "Service Full Access Prayers" ON prayers FOR ALL USING (true);
CREATE POLICY "Service Full Access Members" ON members FOR ALL USING (true);
CREATE POLICY "Service Full Access Finances" ON finances FOR ALL USING (true);
CREATE POLICY "Service Full Access Invitations" ON invitations FOR ALL USING (true);
CREATE POLICY "Service Full Access Users" ON users FOR ALL USING (true);

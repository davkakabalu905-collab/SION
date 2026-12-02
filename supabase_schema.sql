-- =========================================================
-- GESTIONPRO PWA — STRUCTURE DE BASE DE DONNÉES SUPABASE
-- Projets, Membres, Groupes & Bergers, Finances & Utilisateurs
-- Copiez-collez ce script dans : Supabase > SQL Editor > Run
-- =========================================================

-- 1. Table Utilisateurs / Accès & Rôles
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Administrateur',
    avatar TEXT DEFAULT 'AD',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Table Projets
CREATE TABLE IF NOT EXISTS projects (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT DEFAULT 'Opérationnel',
    status TEXT NOT NULL DEFAULT 'En cours',
    priority TEXT NOT NULL DEFAULT 'Moyenne',
    budget NUMERIC DEFAULT 0,
    progress INTEGER DEFAULT 0,
    lead_name TEXT DEFAULT '',
    team_members JSONB DEFAULT '[]'::jsonb,
    tasks JSONB DEFAULT '[]'::jsonb,
    contributions JSONB DEFAULT '[]'::jsonb,
    start_date TEXT DEFAULT '',
    deadline TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS contributions JSONB DEFAULT '[]'::jsonb;

-- 3. Table Groupes de Membres & Bergers Assignés
CREATE TABLE IF NOT EXISTS member_groups (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    shepherd_name TEXT DEFAULT '',
    shepherd_user_id BIGINT,
    category TEXT DEFAULT 'Cellule / Église',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Table Membres & Équipe (avec groupe & berger)
CREATE TABLE IF NOT EXISTS members (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT NOT NULL DEFAULT '',
    email TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Actif',
    role TEXT NOT NULL DEFAULT 'Membre d''église',
    department TEXT DEFAULT 'Général',
    group_id BIGINT,
    group_name TEXT DEFAULT '',
    shepherd_name TEXT DEFAULT '',
    avatar TEXT DEFAULT '',
    joined TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE members ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'Général';
ALTER TABLE members ADD COLUMN IF NOT EXISTS group_id BIGINT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS group_name TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS shepherd_name TEXT DEFAULT '';

-- 5. Table Finances & Trésorerie (avec liaison Projet)
CREATE TABLE IF NOT EXISTS finances (
    id BIGSERIAL PRIMARY KEY,
    type TEXT NOT NULL DEFAULT 'Entrée',
    amount NUMERIC NOT NULL DEFAULT 0,
    currency TEXT DEFAULT 'FC',
    contributor_name TEXT DEFAULT '',
    label TEXT NOT NULL,
    cat TEXT DEFAULT 'Général',
    project_id BIGINT,
    project_name TEXT DEFAULT '',
    date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Validé',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE finances ADD COLUMN IF NOT EXISTS cat TEXT DEFAULT 'Général';
ALTER TABLE finances ADD COLUMN IF NOT EXISTS project_id BIGINT;
ALTER TABLE finances ADD COLUMN IF NOT EXISTS project_name TEXT DEFAULT '';
ALTER TABLE finances ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'FC';
ALTER TABLE finances ADD COLUMN IF NOT EXISTS contributor_name TEXT DEFAULT '';

-- 6. Table Paramètres Globaux (Nom d'organisation, Devise)
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Permissions d'accès API Supabase (rôles anon & authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    users, projects, member_groups, members, finances, app_settings
    TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Sécurité RLS (Row Level Security)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE finances ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service Full Access Users" ON users;
DROP POLICY IF EXISTS "Service Full Access Projects" ON projects;
DROP POLICY IF EXISTS "Service Full Access Member Groups" ON member_groups;
DROP POLICY IF EXISTS "Service Full Access Members" ON members;
DROP POLICY IF EXISTS "Service Full Access Finances" ON finances;
DROP POLICY IF EXISTS "Service Full Access Settings" ON app_settings;

CREATE POLICY "Service Full Access Users" ON users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service Full Access Projects" ON projects FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service Full Access Member Groups" ON member_groups FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service Full Access Members" ON members FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service Full Access Finances" ON finances FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service Full Access Settings" ON app_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

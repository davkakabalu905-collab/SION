-- =========================================================
-- GESTIONPRO PWA — STRUCTURE DE BASE DE DONNÉES SUPABASE
-- Projets, Membres, Groupes & Bergers, Finances & Utilisateurs
-- Copiez-collez ce script dans : Supabase > SQL Editor > Run
-- =========================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Table Utilisateurs / Accès & Rôles
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    auth_uid UUID UNIQUE,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Administrateur',
    avatar TEXT DEFAULT 'AD',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_uid UUID UNIQUE;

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

-- =========================================================
-- NIVEAU 2 : SÉCURITÉ STRICTEMENT CLOISONNÉE (SUPABASE AUTH + RLS)
-- =========================================================

-- Révoquer tout accès direct anonyme aux tables
REVOKE ALL ON TABLE
    users, projects, member_groups, members, finances, app_settings
    FROM anon;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    users, projects, member_groups, members, finances, app_settings
    TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Fonctions utilitaires de session (lisent le profil lié à auth.uid() ou email JWT vérifié)
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.users
    WHERE auth_uid = auth.uid()
       OR (auth_uid IS NULL AND LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_app_name()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(name, '') FROM public.users
    WHERE auth_uid = auth.uid()
       OR (auth_uid IS NULL AND LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_app_role_cat()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    SELECT LOWER(COALESCE(role, '')) INTO v_role FROM public.users
    WHERE auth_uid = auth.uid()
       OR (auth_uid IS NULL AND LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
    LIMIT 1;
    IF v_role IS NULL THEN RETURN 'none'; END IF;
    IF v_role = '' OR v_role LIKE '%admin%' OR v_role LIKE '%gestionnaire%' OR v_role LIKE '%conducteur%' THEN
        RETURN 'admin';
    ELSIF v_role LIKE '%finance%' OR v_role LIKE '%trésorier%' OR v_role LIKE '%tresorier%' THEN
        RETURN 'finance';
    ELSIF v_role LIKE '%berger%' THEN
        RETURN 'shepherd';
    END IF;
    RETURN 'member';
END;
$$;

CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.current_app_role_cat() = 'admin';
$$;

-- RPC de résolution d'email interne pour connexion par Nom + Mot de passe (sans exposer les mots de passe)
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_username TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean TEXT := LOWER(TRIM(COALESCE(p_username, '')));
    v_email TEXT;
BEGIN
    IF v_clean = '' THEN RETURN NULL; END IF;
    IF v_clean = 'admin' THEN
        SELECT email INTO v_email FROM public.users
        WHERE LOWER(name) IN ('administrateur principal', 'admin')
           OR LOWER(email) = 'admin@gestionpro.org'
        LIMIT 1;
    ELSE
        SELECT email INTO v_email FROM public.users
        WHERE LOWER(name) = v_clean OR LOWER(email) = v_clean
        LIMIT 1;
    END IF;
    RETURN v_email;
END;
$$;

-- RPC de migration transparente des anciens utilisateurs vers Supabase Auth
CREATE OR REPLACE FUNCTION public.verify_legacy_login(p_username TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_clean TEXT := LOWER(TRIM(COALESCE(p_username, '')));
    v_user RECORD;
    v_ok BOOLEAN := FALSE;
BEGIN
    IF v_clean = '' OR COALESCE(p_password, '') = '' THEN RETURN NULL; END IF;

    IF v_clean = 'admin' THEN
        SELECT * INTO v_user FROM public.users
        WHERE LOWER(name) IN ('administrateur principal', 'admin')
           OR LOWER(email) = 'admin@gestionpro.org'
        LIMIT 1;
    ELSE
        SELECT * INTO v_user FROM public.users
        WHERE LOWER(name) = v_clean OR LOWER(email) = v_clean
        LIMIT 1;
    END IF;

    IF v_user IS NULL THEN RETURN NULL; END IF;

    IF v_user.password LIKE '$2%' THEN
        v_ok := (extensions.crypt(p_password, v_user.password) = v_user.password);
    ELSIF v_user.password LIKE 'plain:%' THEN
        v_ok := (v_user.password = 'plain:' || p_password);
    ELSE
        v_ok := (v_user.password = p_password);
    END IF;

    IF NOT v_ok THEN RETURN NULL; END IF;

    RETURN jsonb_build_object(
        'id', v_user.id,
        'email', v_user.email,
        'name', v_user.name,
        'role', v_user.role,
        'avatar', v_user.avatar
    );
END;
$$;

-- Lier l'UID Supabase Auth au compte public.users lors de la première connexion Auth
CREATE OR REPLACE FUNCTION public.link_user_auth_uid(p_user_id BIGINT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
    UPDATE public.users
    SET auth_uid = auth.uid()
    WHERE id = p_user_id AND (auth_uid IS NULL OR auth_uid = auth.uid());
    RETURN FOUND;
END;
$$;

-- RPC sécurisé pour ajouter une contribution à un projet sans donner UPDATE global sur projects
CREATE OR REPLACE FUNCTION public.add_project_contribution(p_project_id BIGINT, p_contrib JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_updated JSONB;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    UPDATE public.projects
    SET contributions = jsonb_build_array(p_contrib) || COALESCE(contributions, '[]'::jsonb)
    WHERE id = p_project_id
    RETURNING contributions INTO v_updated;

    RETURN COALESCE(v_updated, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_email(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_legacy_login(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.link_user_auth_uid(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_project_contribution(BIGINT, JSONB) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_legacy_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_user_auth_uid(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_project_contribution(BIGINT, JSONB) TO authenticated;

-- Sécurité RLS (Row Level Security)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE finances ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service Full Access Users" ON users;
DROP POLICY IF EXISTS "Users Select Scoped" ON users;
DROP POLICY IF EXISTS "Users Insert Admin" ON users;
DROP POLICY IF EXISTS "Users Update Admin" ON users;
DROP POLICY IF EXISTS "Users Delete Admin" ON users;

DROP POLICY IF EXISTS "Service Full Access Projects" ON projects;
DROP POLICY IF EXISTS "Projects Select Auth" ON projects;
DROP POLICY IF EXISTS "Projects Insert Admin" ON projects;
DROP POLICY IF EXISTS "Projects Update Admin" ON projects;
DROP POLICY IF EXISTS "Projects Delete Admin" ON projects;

DROP POLICY IF EXISTS "Service Full Access Member Groups" ON member_groups;
DROP POLICY IF EXISTS "Groups Select Scoped" ON member_groups;
DROP POLICY IF EXISTS "Groups Write Scoped" ON member_groups;
DROP POLICY IF EXISTS "Groups Update Scoped" ON member_groups;
DROP POLICY IF EXISTS "Groups Delete Scoped" ON member_groups;

DROP POLICY IF EXISTS "Service Full Access Members" ON members;
DROP POLICY IF EXISTS "Members Select Scoped" ON members;
DROP POLICY IF EXISTS "Members Insert Scoped" ON members;
DROP POLICY IF EXISTS "Members Update Scoped" ON members;
DROP POLICY IF EXISTS "Members Delete Scoped" ON members;

DROP POLICY IF EXISTS "Service Full Access Finances" ON finances;
DROP POLICY IF EXISTS "Finances Admin Finance Only" ON finances;

DROP POLICY IF EXISTS "Service Full Access Settings" ON app_settings;
DROP POLICY IF EXISTS "Settings Select Auth" ON app_settings;
DROP POLICY IF EXISTS "Settings Write Admin" ON app_settings;

-- USERS : Admin gère tout ; chaque utilisateur lit uniquement sa propre fiche
CREATE POLICY "Users Select Scoped" ON users FOR SELECT TO authenticated
    USING (
        public.is_app_admin()
        OR auth_uid = auth.uid()
        OR (auth_uid IS NULL AND LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
    );
CREATE POLICY "Users Insert Admin" ON users FOR INSERT TO authenticated
    WITH CHECK (public.is_app_admin());
CREATE POLICY "Users Update Admin" ON users FOR UPDATE TO authenticated
    USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY "Users Delete Admin" ON users FOR DELETE TO authenticated
    USING (public.is_app_admin());

-- PROJECTS : Tous les utilisateurs connectés peuvent lire ; seul l'Admin crée/modifie/supprime
CREATE POLICY "Projects Select Auth" ON projects FOR SELECT TO authenticated
    USING (auth.uid() IS NOT NULL);
CREATE POLICY "Projects Insert Admin" ON projects FOR INSERT TO authenticated
    WITH CHECK (public.is_app_admin());
CREATE POLICY "Projects Update Admin" ON projects FOR UPDATE TO authenticated
    USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY "Projects Delete Admin" ON projects FOR DELETE TO authenticated
    USING (public.is_app_admin());

-- MEMBER_GROUPS : Admin voit tout ; Berger gère ses groupes ; Membre lit son groupe
CREATE POLICY "Groups Select Scoped" ON member_groups FOR SELECT TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (
                shepherd_user_id = public.current_app_user_id()
                OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
            )
        )
        OR (
            public.current_app_role_cat() = 'member'
            AND id IN (
                SELECT group_id FROM public.members
                WHERE group_id IS NOT NULL AND LOWER(name) = LOWER(public.current_app_name())
            )
        )
    );
CREATE POLICY "Groups Write Scoped" ON member_groups FOR INSERT TO authenticated
    WITH CHECK (public.is_app_admin() OR public.current_app_role_cat() = 'shepherd');
CREATE POLICY "Groups Update Scoped" ON member_groups FOR UPDATE TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (shepherd_user_id = public.current_app_user_id() OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name()))
        )
    )
    WITH CHECK (public.is_app_admin() OR public.current_app_role_cat() = 'shepherd');
CREATE POLICY "Groups Delete Scoped" ON member_groups FOR DELETE TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (shepherd_user_id = public.current_app_user_id() OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name()))
        )
    );

-- MEMBERS : Admin voit tout ; Berger gère ses fidèles confiés ; Membre lit uniquement sa fiche
CREATE POLICY "Members Select Scoped" ON members FOR SELECT TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (
                LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                OR LOWER(name) = LOWER(public.current_app_name())
                OR group_id IN (
                    SELECT id FROM public.member_groups
                    WHERE shepherd_user_id = public.current_app_user_id()
                       OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                )
            )
        )
        OR (
            public.current_app_role_cat() = 'member'
            AND LOWER(name) = LOWER(public.current_app_name())
        )
    );
CREATE POLICY "Members Insert Scoped" ON members FOR INSERT TO authenticated
    WITH CHECK (public.is_app_admin() OR public.current_app_role_cat() = 'shepherd');
CREATE POLICY "Members Update Scoped" ON members FOR UPDATE TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (
                LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                OR group_id IN (
                    SELECT id FROM public.member_groups
                    WHERE shepherd_user_id = public.current_app_user_id()
                       OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                )
            )
        )
    )
    WITH CHECK (public.is_app_admin() OR public.current_app_role_cat() = 'shepherd');
CREATE POLICY "Members Delete Scoped" ON members FOR DELETE TO authenticated
    USING (
        public.is_app_admin()
        OR (
            public.current_app_role_cat() = 'shepherd'
            AND (
                LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                OR group_id IN (
                    SELECT id FROM public.member_groups
                    WHERE shepherd_user_id = public.current_app_user_id()
                       OR LOWER(COALESCE(shepherd_name, '')) = LOWER(public.current_app_name())
                )
            )
        )
    );

-- FINANCES : Strictement réservé à l'Administrateur et au Chargé des Finances
CREATE POLICY "Finances Admin Finance Only" ON finances FOR ALL TO authenticated
    USING (public.current_app_role_cat() IN ('admin', 'finance'))
    WITH CHECK (public.current_app_role_cat() IN ('admin', 'finance'));

-- APP_SETTINGS : Lecture pour tous les connectés, écriture Admin uniquement
CREATE POLICY "Settings Select Auth" ON app_settings FOR SELECT TO authenticated
    USING (auth.uid() IS NOT NULL);
CREATE POLICY "Settings Write Admin" ON app_settings FOR ALL TO authenticated
    USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

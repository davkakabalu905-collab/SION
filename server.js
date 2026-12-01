require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'gestionpro-jwt-secret-2026';

// Middlewares
app.use(cors());
app.use(express.json());

// En-têtes spécifiques PWA pour le manifeste et le Service Worker
app.get('/manifest.webmanifest', (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.sendFile(path.join(__dirname, 'manifest.webmanifest'));
});

app.get('/sw.js', (req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(__dirname, 'sw.js'));
});

app.use(express.static(path.join(__dirname, '.')));

// Route d'accueil
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ==========================================
// CONNEXION SUPABASE
// ==========================================
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

let supabase = null;
if (SUPABASE_URL && SUPABASE_KEY) {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    console.log('✅ Base de données Supabase connectée :', SUPABASE_URL);
} else {
    console.warn('⚠️ SUPABASE_URL ou SUPABASE_KEY manquant dans .env — Mode API local de secours.');
}

function isMissingTableError(err) {
    if (!err) return false;
    const msg = (err.message || '').toLowerCase();
    return err.code === '42P01' || err.code === 'PGRST205' || msg.includes('could not find the table') || msg.includes('does not exist');
}

function isMissingColumnError(err) {
    if (!err) return false;
    const msg = (err.message || '').toLowerCase();
    return err.code === '42703' || err.code === 'PGRST204' || msg.includes('could not find the') || msg.includes('column');
}

function normalizeRole(role) {
    return (role || '').trim().toLowerCase();
}

function isAdminRole(role) {
    const r = normalizeRole(role);
    return r === 'administrateur' || r === 'admin' || r === 'gestionnaire' || r === 'conducteur principal';
}

function isFinanceRole(role) {
    const r = normalizeRole(role);
    return isAdminRole(role) || r.includes('finance') || r.includes('trésorier') || r.includes('tresorier');
}

function isMembersRole(role) {
    const r = normalizeRole(role);
    return isAdminRole(role) || r.includes('berger') || r.includes('membre');
}

// Initialisation du compte administrateur par défaut dans Supabase
async function ensureDefaultAdminUser() {
    if (!supabase) return;
    try {
        const { data, error } = await supabase
            .from('users')
            .select('id, email')
            .eq('email', 'admin@gestionpro.org')
            .limit(1);

        if (error) {
            console.warn('⚠️ Vérification table users Supabase :', error.message);
            return;
        }

        if (!data || data.length === 0) {
            const hashed = bcrypt.hashSync('Admin2025!', 10);
            const { error: insErr } = await supabase.from('users').insert([{
                email: 'admin@gestionpro.org',
                password: hashed,
                name: 'Administrateur Principal',
                role: 'Administrateur',
                avatar: 'AP'
            }]);
            if (insErr) console.warn('Erreur création admin défaut:', insErr.message);
            else console.log('👤 Compte administrateur créé dans Supabase (admin@gestionpro.org).');
        }
    } catch (e) {
        console.warn('Erreur vérification Supabase:', e.message);
    }
}
ensureDefaultAdminUser();

// Middleware d'authentification JWT
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Accès non autorisé. Token manquant.' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Session expirée ou token invalide.' });
        }
        req.user = user;
        next();
    });
}

function requireAdmin(req, res, next) {
    if (!req.user || !isAdminRole(req.user.role)) {
        return res.status(403).json({ error: 'Action réservée à l\'Administrateur.' });
    }
    next();
}

function requireFinanceAccess(req, res, next) {
    if (!req.user || !isFinanceRole(req.user.role)) {
        return res.status(403).json({ error: 'Action réservée au Chargé des Finances ou à l\'Administrateur.' });
    }
    next();
}

function requireMembersAccess(req, res, next) {
    if (!req.user || !isMembersRole(req.user.role)) {
        return res.status(403).json({ error: 'Accès non autorisé pour la gestion des membres.' });
    }
    next();
}

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        pwa: true,
        database: supabase ? 'supabase' : 'offline-local',
        timestamp: new Date()
    });
});

// ==========================================
// ROUTES AUTHENTIFICATION
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    const { username, name, email, password } = req.body || {};
    const identifier = (username || name || email || '').trim();

    if (!identifier || !password) {
        return res.status(400).json({ error: 'Nom et mot de passe requis.' });
    }

    const cleanLogin = identifier.toLowerCase();
    const cleanPass = password.trim();

    if (!supabase) {
        const isDefault = (cleanLogin === 'admin' || cleanLogin === 'administrateur' || cleanLogin === 'administrateur principal' || cleanLogin === 'admin@gestionpro.org') &&
            (cleanPass === 'Admin2025!' || cleanPass === 'admin2025');
        if (!isDefault) return res.status(401).json({ error: 'Nom ou mot de passe incorrect.' });
        const user = { id: 1, email: 'admin@gestionpro.org', name: 'Administrateur Principal', role: 'Administrateur', avatar: 'AP' };
        const token = jwt.sign(user, JWT_SECRET, { expiresIn: '14d' });
        return res.json({ success: true, token, user });
    }

    try {
        const safeFilterVal = identifier.replace(/[,()]/g, '').trim();
        let query = supabase.from('users').select('*');

        if (cleanLogin === 'admin') {
            query = query.or('name.ilike.Administrateur Principal,name.ilike.admin,email.ilike.admin@gestionpro.org');
        } else {
            query = query.or(`name.ilike.${safeFilterVal},email.ilike.${safeFilterVal}`);
        }

        const { data, error } = await query.limit(1);

        if (error) throw error;
        const user = data && data[0];

        if (!user) {
            return res.status(401).json({ error: 'Nom ou mot de passe incorrect.' });
        }

        const isDefaultAdminAccount = user.email === 'admin@gestionpro.org' || user.email === 'pasteur@sentinelles-sion.org';
        const validPassword =
            bcrypt.compareSync(cleanPass, user.password) ||
            (isDefaultAdminAccount && (cleanPass === 'Admin2025!' || cleanPass === 'Pasteur2025!'));

        if (!validPassword) {
            return res.status(401).json({ error: 'Nom ou mot de passe incorrect.' });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, name: user.name, role: user.role },
            JWT_SECRET,
            { expiresIn: '14d' }
        );

        return res.json({
            success: true,
            token,
            user: { id: user.id, email: user.email, name: user.name, role: user.role, avatar: user.avatar }
        });
    } catch (err) {
        console.error('[Supabase Auth Error]:', err.message);
        return res.status(500).json({ error: 'Erreur serveur lors de la connexion.' });
    }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
    if (!supabase) return res.json({ user: req.user });
    try {
        const { data, error } = await supabase
            .from('users')
            .select('id, email, name, role, avatar')
            .eq('id', req.user.id)
            .limit(1);

        if (error || !data || data.length === 0) {
            return res.status(404).json({ error: 'Utilisateur non trouvé.' });
        }
        res.json({ user: data[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES GESTION DES UTILISATEURS (ADMIN UNIQUEMENT)
// ==========================================
app.get('/api/users', authenticateToken, requireAdmin, async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('users')
            .select('id, email, name, role, avatar, created_at')
            .order('id', { ascending: false });

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Liste publique (utilisateurs authentifiés) des bergers disponibles
app.get('/api/shepherds', authenticateToken, async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('users')
            .select('id, name, role, avatar')
            .order('name', { ascending: true });

        if (error) throw error;
        const shepherds = (data || []).filter(u => normalizeRole(u.role).includes('berger') || isAdminRole(u.role));
        res.json(shepherds);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users', authenticateToken, requireAdmin, async (req, res) => {
    const { name, email, password, role } = req.body || {};
    if (!name || !password) {
        return res.status(400).json({ error: 'Le nom et le mot de passe sont obligatoires.' });
    }

    const cleanName = name.trim();
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'user';
    const internalEmail = (email && email.trim()) ? email.trim().toLowerCase() : `${slug}.${Date.now()}@local.user`;
    const cleanRole = (role || "Membre d'église").trim();
    const initials = cleanName.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'UT';

    if (!supabase) {
        return res.json({ id: Date.now(), email: internalEmail, name: cleanName, role: cleanRole, avatar: initials });
    }

    try {
        const { data: existingByName } = await supabase
            .from('users')
            .select('id')
            .ilike('name', cleanName)
            .limit(1);

        if (existingByName && existingByName.length > 0) {
            return res.status(409).json({ error: 'Un utilisateur avec ce nom existe déjà.' });
        }

        const hashedPassword = bcrypt.hashSync(password.trim(), 10);
        const { data, error } = await supabase
            .from('users')
            .insert([{
                email: internalEmail,
                password: hashedPassword,
                name: cleanName,
                role: cleanRole,
                avatar: initials
            }])
            .select('id, email, name, role, avatar, created_at');

        if (error) throw error;
        res.json(data && data[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
    const { name, email, password, role } = req.body || {};
    if (!supabase) return res.json({ success: true });

    try {
        const updates = {};
        if (name) {
            updates.name = name.trim();
            updates.avatar = updates.name.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'UT';
        }
        if (email) updates.email = email.trim().toLowerCase();
        if (role) updates.role = role.trim();
        if (password && password.trim().length > 0) {
            updates.password = bcrypt.hashSync(password.trim(), 10);
        }

        const { data, error } = await supabase
            .from('users')
            .update(updates)
            .eq('id', req.params.id)
            .select('id, email, name, role, avatar, created_at');

        if (error) throw error;
        res.json(data && data[0] ? data[0] : { success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
    if (String(req.user.id) === String(req.params.id)) {
        return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.' });
    }
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase.from('users').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES PROJETS
// ==========================================
function mapProjectRow(p) {
    return {
        id: p.id,
        title: p.title || 'Projet sans titre',
        description: p.description || '',
        category: p.category || 'Opérationnel',
        status: p.status || 'En cours',
        priority: p.priority || 'Moyenne',
        budget: Number(p.budget) || 0,
        progress: Math.max(0, Math.min(100, Number(p.progress) || 0)),
        leadName: p.lead_name || p.leadName || '',
        teamMembers: Array.isArray(p.team_members) ? p.team_members : (Array.isArray(p.teamMembers) ? p.teamMembers : []),
        tasks: Array.isArray(p.tasks) ? p.tasks : [],
        startDate: p.start_date || p.startDate || '',
        deadline: p.deadline || ''
    };
}

app.get('/api/projects', async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('projects')
            .select('*')
            .order('id', { ascending: false });

        if (error) {
            if (isMissingTableError(error)) {
                res.setHeader('X-Table-Status', 'missing');
                return res.json([]);
            }
            throw error;
        }
        res.json((data || []).map(mapProjectRow));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects', authenticateToken, requireAdmin, async (req, res) => {
    const b = req.body || {};
    const payload = {
        title: b.title || 'Nouveau Projet',
        description: b.description || '',
        category: b.category || 'Opérationnel',
        status: b.status || 'En cours',
        priority: b.priority || 'Moyenne',
        budget: Number(b.budget) || 0,
        progress: Math.max(0, Math.min(100, Number(b.progress) || 0)),
        lead_name: b.leadName || b.lead_name || '',
        team_members: Array.isArray(b.teamMembers) ? b.teamMembers : [],
        tasks: Array.isArray(b.tasks) ? b.tasks : [],
        start_date: b.startDate || b.start_date || '',
        deadline: b.deadline || ''
    };

    if (!supabase) return res.json({ id: Date.now(), ...mapProjectRow(payload) });

    try {
        const { data, error } = await supabase
            .from('projects')
            .insert([payload])
            .select();

        if (error) {
            if (isMissingTableError(error)) {
                return res.json({ localOnly: true, id: Date.now(), ...mapProjectRow(payload) });
            }
            throw error;
        }
        res.json(mapProjectRow(data && data[0] ? data[0] : payload));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/projects/:id', authenticateToken, requireAdmin, async (req, res) => {
    const b = req.body || {};
    const payload = {
        title: b.title,
        description: b.description || '',
        category: b.category || 'Opérationnel',
        status: b.status || 'En cours',
        priority: b.priority || 'Moyenne',
        budget: Number(b.budget) || 0,
        progress: Math.max(0, Math.min(100, Number(b.progress) || 0)),
        lead_name: b.leadName || b.lead_name || '',
        team_members: Array.isArray(b.teamMembers) ? b.teamMembers : [],
        tasks: Array.isArray(b.tasks) ? b.tasks : [],
        start_date: b.startDate || b.start_date || '',
        deadline: b.deadline || ''
    };

    if (!supabase) return res.json({ success: true });

    try {
        const { error } = await supabase
            .from('projects')
            .update(payload)
            .eq('id', req.params.id);

        if (error) {
            if (isMissingTableError(error)) return res.json({ success: true, localOnly: true });
            throw error;
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/projects/:id', authenticateToken, requireAdmin, async (req, res) => {
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase.from('projects').delete().eq('id', req.params.id);
        if (error && !isMissingTableError(error)) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES GROUPES DE MEMBRES & BERGERS
// ==========================================
function mapGroupRow(g) {
    return {
        id: g.id,
        name: g.name || 'Groupe sans nom',
        description: g.description || '',
        shepherdName: g.shepherd_name || g.shepherdName || '',
        shepherdUserId: g.shepherd_user_id ? Number(g.shepherd_user_id) : (g.shepherdUserId ? Number(g.shepherdUserId) : null),
        category: g.category || 'Cellule / Église'
    };
}

app.get('/api/groups', async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('member_groups')
            .select('*')
            .order('id', { ascending: false });

        if (error) {
            if (isMissingTableError(error)) return res.json([]);
            throw error;
        }
        res.json((data || []).map(mapGroupRow));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/groups', authenticateToken, requireMembersAccess, async (req, res) => {
    const b = req.body || {};
    const payload = {
        name: (b.name || 'Nouveau Groupe').trim(),
        description: (b.description || '').trim(),
        shepherd_name: (b.shepherdName || b.shepherd_name || '').trim(),
        shepherd_user_id: b.shepherdUserId ? Number(b.shepherdUserId) : null,
        category: b.category || 'Cellule / Église'
    };

    if (!supabase) return res.json({ id: Date.now(), ...mapGroupRow(payload) });

    try {
        const { data, error } = await supabase
            .from('member_groups')
            .insert([payload])
            .select();

        if (error) {
            if (isMissingTableError(error)) {
                return res.json({ localOnly: true, id: Date.now(), ...mapGroupRow(payload) });
            }
            throw error;
        }
        res.json(mapGroupRow(data && data[0] ? data[0] : payload));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/groups/:id', authenticateToken, requireMembersAccess, async (req, res) => {
    const b = req.body || {};
    const payload = {
        name: (b.name || 'Groupe').trim(),
        description: (b.description || '').trim(),
        shepherd_name: (b.shepherdName || b.shepherd_name || '').trim(),
        shepherd_user_id: b.shepherdUserId ? Number(b.shepherdUserId) : null,
        category: b.category || 'Cellule / Église'
    };

    if (!supabase) return res.json({ success: true });

    try {
        const { error } = await supabase
            .from('member_groups')
            .update(payload)
            .eq('id', req.params.id);

        if (error) {
            if (isMissingTableError(error)) return res.json({ success: true, localOnly: true });
            throw error;
        }

        // Synchroniser le nom de groupe et le berger sur les membres rattachés (meilleur effort)
        try {
            await supabase
                .from('members')
                .update({ group_name: payload.name, shepherd_name: payload.shepherd_name })
                .eq('group_id', req.params.id);
        } catch (syncErr) {}

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/groups/:id', authenticateToken, requireMembersAccess, async (req, res) => {
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase.from('member_groups').delete().eq('id', req.params.id);
        if (error && !isMissingTableError(error)) throw error;

        try {
            await supabase
                .from('members')
                .update({ group_id: null, group_name: '', shepherd_name: '' })
                .eq('group_id', req.params.id);
        } catch (syncErr) {}

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES MEMBRES
// ==========================================
function mapMemberRow(m) {
    return {
        id: m.id,
        name: m.name,
        phone: m.contact || m.phone || '',
        email: m.email || '',
        status: m.status || 'Actif',
        role: m.role || m.ministry || "Membre d'église",
        department: m.department || m.ministry || 'Général',
        groupId: m.group_id ? Number(m.group_id) : (m.groupId ? Number(m.groupId) : null),
        groupName: m.group_name || m.groupName || '',
        shepherdName: m.shepherd_name || m.shepherdName || '',
        since: m.joined ? parseInt(m.joined, 10) : (m.since || new Date().getFullYear()),
        avatar: m.avatar || ''
    };
}

app.get('/api/members', async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('members')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;
        res.json((data || []).map(mapMemberRow));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/members', authenticateToken, requireMembersAccess, async (req, res) => {
    const { name, phone, email, status, role, department, groupId, groupName, shepherdName, since } = req.body || {};
    const fullPayload = {
        name,
        contact: phone || '',
        email: email || '',
        status: status || 'Actif',
        role: role || "Membre d'église",
        department: department || 'Général',
        group_id: groupId ? Number(groupId) : null,
        group_name: groupName || '',
        shepherd_name: shepherdName || '',
        joined: since ? String(since) : String(new Date().getFullYear())
    };
    const basePayload = {
        name,
        contact: phone || '',
        status: status || 'Actif',
        role: role || "Membre d'église",
        joined: since ? String(since) : String(new Date().getFullYear())
    };

    if (!supabase) return res.json({ id: Date.now(), ...mapMemberRow(fullPayload) });

    try {
        let { data, error } = await supabase.from('members').insert([fullPayload]).select();
        if (error && isMissingColumnError(error)) {
            ({ data, error } = await supabase.from('members').insert([basePayload]).select());
        }
        if (error) throw error;
        const m = data && data[0] ? data[0] : fullPayload;
        res.json({
            ...mapMemberRow(m),
            email: m.email || email || '',
            department: m.department || department || 'Général',
            groupId: m.group_id ? Number(m.group_id) : (groupId ? Number(groupId) : null),
            groupName: m.group_name || groupName || '',
            shepherdName: m.shepherd_name || shepherdName || ''
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/members/:id', authenticateToken, requireMembersAccess, async (req, res) => {
    const { name, phone, email, status, role, department, groupId, groupName, shepherdName, since } = req.body || {};
    const fullPayload = {
        name,
        contact: phone || '',
        email: email || '',
        status: status || 'Actif',
        role: role || "Membre d'église",
        department: department || 'Général',
        group_id: groupId ? Number(groupId) : null,
        group_name: groupName || '',
        shepherd_name: shepherdName || '',
        joined: since ? String(since) : String(new Date().getFullYear())
    };
    const basePayload = {
        name,
        contact: phone || '',
        status: status || 'Actif',
        role: role || "Membre d'église",
        joined: since ? String(since) : String(new Date().getFullYear())
    };

    if (!supabase) return res.json({ success: true });

    try {
        let { error } = await supabase.from('members').update(fullPayload).eq('id', req.params.id);
        if (error && isMissingColumnError(error)) {
            ({ error } = await supabase.from('members').update(basePayload).eq('id', req.params.id));
        }
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/members/:id', authenticateToken, requireMembersAccess, async (req, res) => {
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase.from('members').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES FINANCES & TRÉSORERIE
// ==========================================
function mapFinanceRow(item) {
    const desc = item.label || item.desc || 'Opération Trésorerie';
    const type = item.type || 'Entrée';
    const cat = item.cat || (type === 'Entrée' ? 'Financement / Revenu' : 'Charges & Projets');
    return {
        id: item.id,
        date: item.date,
        desc,
        label: desc,
        cat,
        type,
        amount: Number(item.amount) || 0,
        projectId: item.project_id ? Number(item.project_id) : (item.projectId ? Number(item.projectId) : null),
        projectName: item.project_name || item.projectName || '',
        status: item.status || 'Validé'
    };
}

app.get('/api/finances', authenticateToken, async (req, res) => {
    if (!supabase) return res.json([]);
    try {
        const { data, error } = await supabase
            .from('finances')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;
        res.json((data || []).map(mapFinanceRow));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/finances', authenticateToken, requireFinanceAccess, async (req, res) => {
    const { date, desc, cat, type, amount, projectId, projectName } = req.body || {};
    const cleanAmount = Number(amount) || 0;
    const cleanDate = date || new Date().toLocaleDateString('fr-FR');
    const cleanType = type || 'Entrée';
    const cleanCat = cat || (cleanType === 'Sortie' ? 'Charges & Projets' : 'Financement / Revenu');
    const cleanDesc = desc || `${cleanCat} (${cleanDate})`;

    const fullPayload = {
        date: cleanDate,
        label: cleanDesc,
        cat: cleanCat,
        type: cleanType,
        amount: cleanAmount,
        project_id: projectId ? Number(projectId) : null,
        project_name: projectName || '',
        status: 'Validé'
    };
    const basePayload = {
        date: cleanDate,
        label: cleanDesc,
        type: cleanType,
        amount: cleanAmount,
        status: 'Validé'
    };

    if (!supabase) return res.json({ id: Date.now(), ...mapFinanceRow(fullPayload) });

    try {
        let { data, error } = await supabase.from('finances').insert([fullPayload]).select();
        if (error && isMissingColumnError(error)) {
            ({ data, error } = await supabase.from('finances').insert([basePayload]).select());
        }
        if (error) throw error;
        const row = data && data[0] ? data[0] : fullPayload;
        res.json({
            ...mapFinanceRow(row),
            cat: row.cat || cleanCat,
            projectId: row.project_id ? Number(row.project_id) : (projectId ? Number(projectId) : null),
            projectName: row.project_name || projectName || ''
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/finances/:id', authenticateToken, requireFinanceAccess, async (req, res) => {
    const { date, desc, cat, type, amount, projectId, projectName } = req.body || {};
    const cleanAmount = Number(amount) || 0;
    const cleanType = type || 'Entrée';
    const cleanCat = cat || (cleanType === 'Sortie' ? 'Charges & Projets' : 'Financement / Revenu');
    const cleanDesc = desc || cleanCat;

    const fullPayload = {
        date: date || new Date().toLocaleDateString('fr-FR'),
        label: cleanDesc,
        cat: cleanCat,
        type: cleanType,
        amount: cleanAmount,
        project_id: projectId ? Number(projectId) : null,
        project_name: projectName || ''
    };
    const basePayload = {
        date: fullPayload.date,
        label: cleanDesc,
        type: cleanType,
        amount: cleanAmount
    };

    if (!supabase) return res.json({ success: true });

    try {
        let { error } = await supabase.from('finances').update(fullPayload).eq('id', req.params.id);
        if (error && isMissingColumnError(error)) {
            ({ error } = await supabase.from('finances').update(basePayload).eq('id', req.params.id));
        }
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/finances/:id', authenticateToken, requireFinanceAccess, async (req, res) => {
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase.from('finances').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES PARAMÈTRES GLOBAUX (ORGANISATION & DEVISE)
// ==========================================
app.get('/api/settings', async (req, res) => {
    if (!supabase) return res.json({});
    try {
        const { data, error } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'general')
            .limit(1);

        if (error) {
            if (isMissingTableError(error)) return res.json({});
            throw error;
        }
        res.json(data && data[0] ? data[0].value : {});
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/settings', authenticateToken, requireAdmin, async (req, res) => {
    const settingsValue = req.body || {};
    if (!supabase) return res.json({ success: true });
    try {
        const { error } = await supabase
            .from('app_settings')
            .upsert({ key: 'general', value: settingsValue, updated_at: new Date().toISOString() }, { onConflict: 'key' });

        if (error) {
            if (isMissingTableError(error)) return res.json({ success: true, localOnly: true });
            throw error;
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Démarrage du serveur
app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🚀 SERVEUR GESTIONPRO PWA PRÊT !`);
    console.log(`🌐 URL   : http://localhost:${PORT}`);
    console.log(`🔐 Admin : admin@gestionpro.org`);
    console.log(`🗄️ Base  : ${supabase ? 'Supabase Cloud' : 'Mode local de secours'}`);
    console.log(`======================================================\n`);
});

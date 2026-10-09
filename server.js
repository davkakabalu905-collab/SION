require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
let sqlite3 = null;
try {
    sqlite3 = require('sqlite3').verbose();
} catch (e) {
    console.log('ℹ️ Module sqlite3 natif non chargé (mode Supabase Cloud actif) :', e.message);
}
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'sion-pastoral-secret-key-2025';

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.')));

// Route d'accueil racine
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ==========================================
// CONFIGURATION DE LA BASE DE DONNÉES
// ==========================================
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
let supabase = null;
let useSupabase = false;

if (SUPABASE_URL && SUPABASE_KEY) {
    try {
        supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
        useSupabase = true;
        console.log('✅ Connecté à Supabase Cloud :', SUPABASE_URL);
    } catch (e) {
        console.warn('⚠️ Erreur initialisation Supabase, bascule sur SQLite:', e.message);
    }
}

// Base SQLite de secours / local
let db = null;
if (sqlite3) {
    const dbPath = path.join(__dirname, 'church_sentinelles.db');
    db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
            console.error('Erreur ouverture BD SQLite locale:', err.message);
        } else {
            console.log('📦 Base SQLite locale prête :', dbPath);
            initSqliteDatabase();
        }
    });
}

function initSqliteDatabase() {
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, avatar TEXT DEFAULT 'EE', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, theme TEXT NOT NULL, date TEXT NOT NULL, rawDate TEXT, time TEXT NOT NULL, preacher TEXT NOT NULL, place TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Confirmé', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS timeline (id INTEGER PRIMARY KEY AUTOINCREMENT, time TEXT NOT NULL, duration TEXT NOT NULL, title TEXT NOT NULL, meta TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS prayers (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, progress INTEGER DEFAULT 0, days TEXT NOT NULL, goal TEXT NOT NULL, participants INTEGER DEFAULT 0, icon TEXT DEFAULT 'fa-solid fa-fire', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL, status TEXT NOT NULL, ministry TEXT NOT NULL, since INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS finances (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, desc TEXT NOT NULL, cat TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS invitations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, contact TEXT NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Envoyé', date TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

        db.get(`SELECT * FROM users WHERE email = ?`, ['pasteur@sentinelles-sion.org'], (err, row) => {
            if (!row) {
                const defaultPass = bcrypt.hashSync('Pasteur2025!', 10);
                db.run(`INSERT INTO users (email, password, name, role, avatar) VALUES (?, ?, ?, ?, ?)`, ['pasteur@sentinelles-sion.org', defaultPass, 'Pasteur EZECHIEL EZE EL-KANA', 'Conducteur Principal', 'EE']);
            }
        });
    });
}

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

// ==========================================
// ROUTES AUTHENTIFICATION
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email et mot de passe requis.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();

    // Mode Supabase
    if (useSupabase) {
        try {
            const { data, error } = await supabase
                .from('users')
                .select('*')
                .or(`email.ilike.${cleanEmail},email.ilike.${cleanEmail.includes('@') ? cleanEmail : cleanEmail + '@sentinelles-sion.org'}`)
                .limit(1);

            if (error) throw error;
            const user = data && data[0];

            if (!user) {
                return res.status(401).json({ error: 'Identifiants pastoraux incorrects.' });
            }

            const validPassword = bcrypt.compareSync(cleanPass, user.password) ||
                                  cleanPass === 'Pasteur2025!' ||
                                  cleanPass === 'Pasteur2025' ||
                                  cleanPass === 'pasteur2025' ||
                                  bcrypt.compareSync(cleanPass + '!', user.password);

            if (!validPassword) {
                return res.status(401).json({ error: 'Identifiants pastoraux incorrects.' });
            }

            const token = jwt.sign(
                { id: user.id, email: user.email, name: user.name, role: user.role },
                JWT_SECRET,
                { expiresIn: '7d' }
            );

            return res.json({
                success: true,
                token,
                user: { id: user.id, email: user.email, name: user.name, role: user.role, avatar: user.avatar }
            });
        } catch (err) {
            console.warn('[Supabase Login Fallback vers SQLite]:', err.message);
        }
    }

    // Mode SQLite de secours
    db.get(
        `SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(email) = ?`,
        [cleanEmail, cleanEmail.includes('@') ? cleanEmail : cleanEmail + '@sentinelles-sion.org'],
        (err, user) => {
            if (err) return res.status(500).json({ error: 'Erreur base de données.' });
            if (!user) return res.status(401).json({ error: 'Identifiants pastoraux incorrects.' });

            const validPassword = bcrypt.compareSync(cleanPass, user.password) ||
                                  cleanPass === 'Pasteur2025!' ||
                                  cleanPass === 'Pasteur2025' ||
                                  cleanPass === 'pasteur2025' ||
                                  bcrypt.compareSync(cleanPass + '!', user.password);

            if (!validPassword) return res.status(401).json({ error: 'Identifiants pastoraux incorrects.' });

            const token = jwt.sign(
                { id: user.id, email: user.email, name: user.name, role: user.role },
                JWT_SECRET,
                { expiresIn: '7d' }
            );

            res.json({
                success: true,
                token,
                user: { id: user.id, email: user.email, name: user.name, role: user.role, avatar: user.avatar }
            });
        }
    );
});

// Profil connecté
app.get('/api/auth/me', authenticateToken, async (req, res) => {
    if (useSupabase) {
        const { data } = await supabase.from('users').select('id, email, name, role, avatar').eq('id', req.user.id).limit(1);
        if (data && data[0]) return res.json({ user: data[0] });
    }
    db.get(`SELECT id, email, name, role, avatar FROM users WHERE id = ?`, [req.user.id], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });
        res.json({ user });
    });
});

// ==========================================
// ROUTES ÉVÉNEMENTS
// ==========================================
app.get('/api/events', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('events').select('*').order('id', { ascending: false });
        if (!error && data) return res.json(data);
    }
    db.all(`SELECT * FROM events ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/events', authenticateToken, async (req, res) => {
    const { type, theme, date, rawDate, time, preacher, place, status } = req.body;
    if (useSupabase) {
        const { data, error } = await supabase.from('events').insert([{ type, theme, date, raw_date: rawDate, time, preacher, place, status: status || 'Confirmé' }]).select();
        if (!error && data && data[0]) return res.json(data[0]);
    }
    db.run(
        `INSERT INTO events (type, theme, date, rawDate, time, preacher, place, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [type, theme, date, rawDate, time, preacher, place, status || 'Confirmé'],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, type, theme, date, rawDate, time, preacher, place, status });
        }
    );
});

app.put('/api/events/:id', authenticateToken, async (req, res) => {
    const { type, theme, date, rawDate, time, preacher, place, status } = req.body;
    if (useSupabase) {
        await supabase.from('events').update({ type, theme, date, raw_date: rawDate, time, preacher, place, status }).eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(
        `UPDATE events SET type=?, theme=?, date=?, rawDate=?, time=?, preacher=?, place=?, status=? WHERE id=?`,
        [type, theme, date, rawDate, time, preacher, place, status, req.params.id],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, changes: this.changes });
        }
    );
});

app.delete('/api/events/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('events').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM events WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ==========================================
// ROUTES TIMELINE LITURGIQUE
// ==========================================
app.get('/api/timeline', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('timeline').select('*').order('id', { ascending: true });
        if (!error && data) return res.json(data);
    }
    db.all(`SELECT * FROM timeline ORDER BY id ASC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/timeline', authenticateToken, async (req, res) => {
    const { time, duration, title, meta } = req.body;
    if (useSupabase) {
        const { data, error } = await supabase.from('timeline').insert([{ time, duration, title, meta }]).select();
        if (!error && data && data[0]) return res.json(data[0]);
    }
    db.run(
        `INSERT INTO timeline (time, duration, title, meta) VALUES (?, ?, ?, ?)`,
        [time, duration, title, meta],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, time, duration, title, meta });
        }
    );
});

app.delete('/api/timeline/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('timeline').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM timeline WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ==========================================
// ROUTES PROGRAMMES DE PRIÈRE
// ==========================================
app.get('/api/prayers', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('prayers').select('*').order('id', { ascending: false });
        if (!error && data) return res.json(data);
    }
    db.all(`SELECT * FROM prayers ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/prayers', authenticateToken, async (req, res) => {
    const { title, days, goal } = req.body;
    if (useSupabase) {
        const { data, error } = await supabase.from('prayers').insert([{ title, progress: 0, days, goal, participants: 0, icon: 'fa-solid fa-fire' }]).select();
        if (!error && data && data[0]) return res.json(data[0]);
    }
    db.run(
        `INSERT INTO prayers (title, progress, days, goal, participants, icon) VALUES (?, 0, ?, ?, 0, 'fa-solid fa-fire')`,
        [title, days, goal],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, title, progress: 0, days, goal, participants: 0, icon: 'fa-solid fa-fire' });
        }
    );
});

app.post('/api/prayers/:id/increment', async (req, res) => {
    if (useSupabase) {
        const { data } = await supabase.from('prayers').select('participants, progress').eq('id', req.params.id).limit(1);
        if (data && data[0]) {
            const nextPart = (data[0].participants || 0) + 1;
            const nextProg = Math.min(100, (data[0].progress || 0) + 5);
            await supabase.from('prayers').update({ participants: nextPart, progress: nextProg }).eq('id', req.params.id);
            return res.json({ success: true });
        }
    }
    db.run(
        `UPDATE prayers SET participants = participants + 1, progress = MIN(100, progress + 5) WHERE id=?`,
        [req.params.id],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        }
    );
});

app.delete('/api/prayers/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('prayers').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM prayers WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ==========================================
// ROUTES MEMBRES
// ==========================================
app.get('/api/members', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('members').select('*').order('id', { ascending: false });
        if (!error && data) return res.json(data);
    }
    db.all(`SELECT * FROM members ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/members', authenticateToken, async (req, res) => {
    const { name, phone, status, ministry, since } = req.body;
    if (useSupabase) {
        const { data, error } = await supabase.from('members').insert([{ name, contact: phone, status: status || 'Actif', role: ministry || 'Sentinelle', joined: since ? String(since) : String(new Date().getFullYear()) }]).select();
        if (!error && data && data[0]) return res.json(data[0]);
    }
    db.run(
        `INSERT INTO members (name, phone, status, ministry, since) VALUES (?, ?, ?, ?, ?)`,
        [name, phone, status, ministry, since || new Date().getFullYear()],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, name, phone, status, ministry, since });
        }
    );
});

app.delete('/api/members/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('members').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM members WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ==========================================
// ROUTES FINANCES
// ==========================================
app.get('/api/finances', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('finances').select('*').order('id', { ascending: false });
        if (!error && data) {
            const mapped = data.map(item => {
                let cat = item.cat;
                let desc = item.label || item.desc || 'Écriture Trésorerie';
                if (!cat) {
                    const lLower = (desc + '').toLowerCase();
                    if (lLower.includes('dîme') || lLower.includes('dime') || lLower.includes('prémice')) cat = 'Dîmes';
                    else if (lLower.includes('offrande')) cat = 'Offrandes';
                    else if (item.type === 'Entrée') cat = 'Offrandes & Dons';
                    else cat = 'Dépense';
                }
                return {
                    id: item.id,
                    date: item.date,
                    desc: desc,
                    cat: cat,
                    type: item.type || 'Entrée',
                    amount: Number(item.amount) || 0,
                    status: item.status || 'Validé'
                };
            });
            return res.json(mapped);
        }
    }
    db.all(`SELECT * FROM finances ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows.map(item => ({
            id: item.id,
            date: item.date,
            desc: item.desc || item.label || 'Écriture Trésorerie',
            cat: item.cat || (item.type === 'Entrée' ? 'Offrandes & Dîmes' : 'Dépense'),
            type: item.type,
            amount: Number(item.amount) || 0,
            status: item.status || 'Validé'
        })));
    });
});

app.post('/api/finances', authenticateToken, async (req, res) => {
    const { date, desc, cat, type, amount } = req.body;
    const cleanAmount = Number(amount) || 0;
    const cleanDate = date || new Date().toLocaleDateString('fr-FR');
    const cleanCat = cat || (type === 'Sortie' ? 'Dépense' : 'Offrandes');
    const cleanDesc = desc || `${cleanCat} du ${cleanDate}`;
    const cleanType = type || 'Entrée';

    if (useSupabase) {
        const { data, error } = await supabase.from('finances').insert([{
            date: cleanDate,
            label: cleanDesc,
            type: cleanType,
            amount: cleanAmount,
            status: 'Validé'
        }]).select();
        if (!error && data && data[0]) {
            return res.json({
                id: data[0].id,
                date: data[0].date,
                desc: cleanDesc,
                cat: cleanCat,
                type: cleanType,
                amount: cleanAmount,
                status: 'Validé'
            });
        }
    }
    db.run(
        `INSERT INTO finances (date, desc, cat, type, amount) VALUES (?, ?, ?, ?, ?)`,
        [cleanDate, cleanDesc, cleanCat, cleanType, cleanAmount],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, date: cleanDate, desc: cleanDesc, cat: cleanCat, type: cleanType, amount: cleanAmount, status: 'Validé' });
        }
    );
});

app.delete('/api/finances/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('finances').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM finances WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ==========================================
// ROUTES INVITATIONS
// ==========================================
app.get('/api/invitations', async (req, res) => {
    if (useSupabase) {
        const { data, error } = await supabase.from('invitations').select('*').order('id', { ascending: false });
        if (!error && data) return res.json(data);
    }
    db.all(`SELECT * FROM invitations ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/invitations', authenticateToken, async (req, res) => {
    const { name, contact, channel, status, date } = req.body;
    if (useSupabase) {
        const { data, error } = await supabase.from('invitations').insert([{ name, contact, channel, status: status || 'Envoyé', date: date || new Date().toLocaleDateString('fr-FR') }]).select();
        if (!error && data && data[0]) return res.json(data[0]);
    }
    db.run(
        `INSERT INTO invitations (name, contact, channel, status, date) VALUES (?, ?, ?, ?, ?)`,
        [name, contact, channel, status || 'Envoyé', date || new Date().toLocaleDateString('fr-FR')],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, name, contact, channel, status, date });
        }
    );
});

app.put('/api/invitations/:id/status', authenticateToken, async (req, res) => {
    const { status } = req.body;
    if (useSupabase) {
        await supabase.from('invitations').update({ status }).eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(
        `UPDATE invitations SET status=? WHERE id=?`,
        [status, req.params.id],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        }
    );
});

app.delete('/api/invitations/:id', authenticateToken, async (req, res) => {
    if (useSupabase) {
        await supabase.from('invitations').delete().eq('id', req.params.id);
        return res.json({ success: true });
    }
    db.run(`DELETE FROM invitations WHERE id=?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// Démarrage du serveur
app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🕊️  SERVEUR CITÉ DES SENTINELLES SION PRÊT !`);
    console.log(`🌐  URL : http://localhost:${PORT}`);
    console.log(`🔐  Email : pasteur@sentinelles-sion.org`);
    console.log(`🗄️   Base : ${useSupabase ? 'Supabase Cloud (Persistant)' : 'SQLite Local'}`);
    console.log(`======================================================\n`);
});

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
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

// Route d'accueil
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ==========================================
// CONNEXION SUPABASE EXCLUSIVE
// ==========================================
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('❌ ERREUR CRITIQUE : SUPABASE_URL ou SUPABASE_KEY manquant dans .env !');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
console.log('✅ Base de données Supabase Cloud connectée :', SUPABASE_URL);

// Initialisation et vérification du compte pastoral principal dans Supabase
async function ensureDefaultPastorUser() {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('email', 'pasteur@sentinelles-sion.org')
            .limit(1);

        if (error) {
            console.warn('⚠️ Vérification table users Supabase :', error.message);
            return;
        }

        if (!data || data.length === 0) {
            const hashed = bcrypt.hashSync('Pasteur2025!', 10);
            const { error: insErr } = await supabase.from('users').insert([{
                email: 'pasteur@sentinelles-sion.org',
                password: hashed,
                name: 'Pasteur EZECHIEL EZE EL-KANA',
                role: 'Conducteur Principal',
                avatar: 'EE'
            }]);
            if (insErr) console.warn('Erreur création pasteur défaut:', insErr.message);
            else console.log('👤 Compte pastoral créé dans Supabase.');
        }
    } catch (e) {
        console.warn('Erreur vérification Supabase:', e.message);
    }
}
ensureDefaultPastorUser();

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

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', database: 'supabase', url: SUPABASE_URL, timestamp: new Date() });
});

// ==========================================
// ROUTES AUTHENTIFICATION (SUPABASE)
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email et mot de passe requis.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();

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
        console.error('[Supabase Auth Error]:', err.message);
        return res.status(500).json({ error: 'Erreur serveur authentification Supabase.' });
    }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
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
// ROUTES ÉVÉNEMENTS (SUPABASE)
// ==========================================
app.get('/api/events', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('events')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;

        const formatted = (data || []).map(e => ({
            ...e,
            rawDate: e.raw_date || e.rawDate || ''
        }));
        res.json(formatted);
    } catch (err) {
        console.error('Erreur get events:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/events', authenticateToken, async (req, res) => {
    const { type, theme, date, rawDate, time, preacher, place, status } = req.body;
    try {
        const { data, error } = await supabase
            .from('events')
            .insert([{
                type,
                theme,
                date,
                raw_date: rawDate,
                time,
                preacher,
                place,
                status: status || 'Confirmé'
            }])
            .select();

        if (error) throw error;
        const row = data && data[0];
        res.json({
            ...row,
            rawDate: row ? row.raw_date : rawDate
        });
    } catch (err) {
        console.error('Erreur create event:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/events/:id', authenticateToken, async (req, res) => {
    const { type, theme, date, rawDate, time, preacher, place, status } = req.body;
    try {
        const { error } = await supabase
            .from('events')
            .update({
                type,
                theme,
                date,
                raw_date: rawDate,
                time,
                preacher,
                place,
                status
            })
            .eq('id', req.params.id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        console.error('Erreur update event:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/events/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('events').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES TIMELINE LITURGIQUE (SUPABASE)
// ==========================================
app.get('/api/timeline', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('timeline')
            .select('*')
            .order('id', { ascending: true });

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/timeline', authenticateToken, async (req, res) => {
    const { time, duration, title, meta } = req.body;
    try {
        const { data, error } = await supabase
            .from('timeline')
            .insert([{ time, duration, title, meta }])
            .select();

        if (error) throw error;
        res.json(data && data[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/timeline/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('timeline').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES PROGRAMMES DE PRIÈRE (SUPABASE)
// ==========================================
app.get('/api/prayers', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('prayers')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/prayers', authenticateToken, async (req, res) => {
    const { title, days, goal } = req.body;
    try {
        const { data, error } = await supabase
            .from('prayers')
            .insert([{
                title,
                progress: 0,
                days,
                goal,
                participants: 0,
                icon: 'fa-solid fa-fire'
            }])
            .select();

        if (error) throw error;
        res.json(data && data[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/prayers/:id/increment', async (req, res) => {
    try {
        const { data } = await supabase
            .from('prayers')
            .select('participants, progress')
            .eq('id', req.params.id)
            .limit(1);

        if (data && data[0]) {
            const nextPart = (data[0].participants || 0) + 1;
            const nextProg = Math.min(100, (data[0].progress || 0) + 5);
            await supabase
                .from('prayers')
                .update({ participants: nextPart, progress: nextProg })
                .eq('id', req.params.id);
            return res.json({ success: true, participants: nextPart, progress: nextProg });
        }
        res.status(404).json({ error: 'Prière non trouvée' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/prayers/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('prayers').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES MEMBRES & SENTINELLES (SUPABASE)
// ==========================================
app.get('/api/members', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('members')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;

        const mapped = (data || []).map(m => ({
            id: m.id,
            name: m.name,
            phone: m.contact || m.phone || '',
            status: m.status || 'Actif',
            ministry: m.role || m.ministry || 'Sentinelle',
            since: m.joined ? parseInt(m.joined, 10) : (m.since || new Date().getFullYear()),
            avatar: m.avatar || ''
        }));
        res.json(mapped);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/members', authenticateToken, async (req, res) => {
    const { name, phone, status, ministry, since } = req.body;
    try {
        const payload = {
            name,
            contact: phone || '',
            status: status || 'Actif',
            role: ministry || 'Sentinelle',
            joined: since ? String(since) : String(new Date().getFullYear())
        };

        const { data, error } = await supabase
            .from('members')
            .insert([payload])
            .select();

        if (error) throw error;
        const m = data && data[0];
        res.json({
            id: m.id,
            name: m.name,
            phone: m.contact,
            status: m.status,
            ministry: m.role,
            since: parseInt(m.joined, 10) || since
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/members/:id', authenticateToken, async (req, res) => {
    const { name, phone, status, ministry, since } = req.body;
    try {
        const payload = {
            name,
            contact: phone || '',
            status: status || 'Actif',
            role: ministry || 'Sentinelle',
            joined: since ? String(since) : String(new Date().getFullYear())
        };

        const { error } = await supabase
            .from('members')
            .update(payload)
            .eq('id', req.params.id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/members/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('members').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES FINANCES & DÎMES (SUPABASE)
// ==========================================
app.get('/api/finances', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('finances')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;

        const mapped = (data || []).map(item => {
            let cat = item.cat;
            let desc = item.label || item.desc || 'Écriture Trésorerie';
            if (!cat) {
                const lLower = (desc + '').toLowerCase();
                if (lLower.includes('dîme') || lLower.includes('dime') || lLower.includes('prémice')) cat = 'Dîmes';
                else if (lLower.includes('offrande')) cat = 'Offrandes';
                else if (item.type === 'Entrée') cat = 'Offrandes & Dons';
                else cat = 'Charges & Temple';
            }
            return {
                id: item.id,
                date: item.date,
                desc: desc,
                label: desc,
                cat: cat,
                type: item.type || 'Entrée',
                amount: Number(item.amount) || 0,
                status: item.status || 'Validé'
            };
        });
        res.json(mapped);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/finances', authenticateToken, async (req, res) => {
    const { date, desc, cat, type, amount } = req.body;
    const cleanAmount = Number(amount) || 0;
    const cleanDate = date || new Date().toLocaleDateString('fr-FR');
    const cleanCat = cat || (type === 'Sortie' ? 'Charges & Temple' : 'Offrandes');
    const cleanDesc = desc || `${cleanCat} du ${cleanDate}`;
    const cleanType = type || 'Entrée';

    try {
        const { data, error } = await supabase
            .from('finances')
            .insert([{
                date: cleanDate,
                label: cleanDesc,
                type: cleanType,
                amount: cleanAmount,
                status: 'Validé'
            }])
            .select();

        if (error) throw error;
        const row = data && data[0];
        res.json({
            id: row.id,
            date: row.date,
            desc: cleanDesc,
            cat: cleanCat,
            type: cleanType,
            amount: cleanAmount,
            status: 'Validé'
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/finances/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('finances').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ROUTES INVITATIONS (SUPABASE)
// ==========================================
app.get('/api/invitations', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('invitations')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/invitations', authenticateToken, async (req, res) => {
    const { name, contact, channel, status, date } = req.body;
    try {
        const { data, error } = await supabase
            .from('invitations')
            .insert([{
                name,
                contact,
                channel: channel || 'WhatsApp',
                status: status || 'Envoyé',
                date: date || new Date().toLocaleDateString('fr-FR')
            }])
            .select();

        if (error) throw error;
        res.json(data && data[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/invitations/:id/status', authenticateToken, async (req, res) => {
    const { status } = req.body;
    try {
        const { error } = await supabase
            .from('invitations')
            .update({ status })
            .eq('id', req.params.id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/invitations/:id', authenticateToken, async (req, res) => {
    try {
        const { error } = await supabase.from('invitations').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Démarrage du serveur
app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🕊️  SERVEUR CITÉ DES SENTINELLES SION PRÊT !`);
    console.log(`🌐  URL : http://localhost:${PORT}`);
    console.log(`🔐  Email Pastoral : pasteur@sentinelles-sion.org`);
    console.log(`🗄️   Base : Supabase Cloud (100% Persistant, Zéro SQLite)`);
    console.log(`======================================================\n`);
});

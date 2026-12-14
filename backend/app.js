const cors = require('cors');
const express = require('express');
const errorHandler = require('./middleware/error-handler');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const recordRoutes = require('./routes/records');

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin(origin, callback) {
        const isLocalDevelopmentOrigin = process.env.NODE_ENV !== 'production' &&
            /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || '');
        callback(null, !origin || allowedOrigins.includes(origin) || isLocalDevelopmentOrigin);
    }
}));
app.use(express.json({ limit: '10mb' }));

app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/records', recordRoutes);
app.use('/api', profileRoutes);

// --- AI routes proxied to exampad service via Vercel service binding ---
// The exampad service is internal and reachable only through the EXAMPAD_URL
// binding injected by Vercel. This replaces the previous direct import of
// EXAMPAD/routes/ai with an HTTP proxy call so the two services are decoupled.
async function proxyToExampad(req, res) {
    const exampadUrl = process.env.EXAMPAD_URL;
    if (!exampadUrl) {
        return res.status(500).json({ error: 'EXAMPAD service not configured' });
    }
    try {
        const targetUrl = new URL(req.originalUrl, exampadUrl.endsWith('/') ? exampadUrl : exampadUrl + '/');
        const body = req.method !== 'GET' && req.method !== 'HEAD'
            ? JSON.stringify(req.body || {})
            : undefined;
        const headers = {
            'content-type': 'application/json',
            ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
        };
        const response = await fetch(targetUrl.toString(), {
            method: req.method,
            headers,
            body,
        });
        const data = await response.text();
        res.status(response.status);
        res.setHeader('content-type', response.headers.get('content-type') || 'application/json');
        res.send(data);
    } catch (err) {
        res.status(502).json({ error: 'AI service unavailable' });
    }
}

app.all('/api/ask-ai', proxyToExampad);
app.all('/api/generate-questions', proxyToExampad);
app.all('/api/test-api-key', proxyToExampad);
app.all('/api/text-to-speech', proxyToExampad);
// ---------------------------------------------------------------------

app.use(errorHandler);

module.exports = app;

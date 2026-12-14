const cors = require('cors');
const express = require('express');
const errorHandler = require('./middleware/error-handler');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const recordRoutes = require('./routes/records');
const aiRoutes = require('../EXAMPAD/routes/ai');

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
app.use('/api', aiRoutes);
app.use('/api', profileRoutes);
app.use(errorHandler);

module.exports = app;

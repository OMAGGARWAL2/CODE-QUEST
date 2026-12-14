const express = require('express');
const {
    createAnonymousClient,
    createUserClient,
    requestUserAuth
} = require('../config/supabase');
const asyncHandler = require('../middleware/async-handler');
const authenticate = require('../middleware/authenticate');

const router = express.Router();
const validRequestedRoles = new Set(['student', 'teacher', 'recruiter']);

function isEmail(value) {
    return typeof value === 'string' &&
        value.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function allowedRedirectOrigin(value) {
    let origin;
    try {
        origin = new URL(value).origin;
    } catch (error) {
        return null;
    }

    const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://localhost:3000')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    const isLocalDevelopmentOrigin = process.env.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

    return allowedOrigins.includes(origin) || isLocalDevelopmentOrigin ? origin : null;
}

function serializeSession(session) {
    return {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: session.expires_at,
        token_type: session.token_type
    };
}

async function getProfile(supabase, userId) {
    const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, role, requested_role, account_status, created_at, updated_at')
        .eq('id', userId)
        .single();

    if (error) {
        throw error;
    }

    return data;
}

async function createAuthenticatedResponse(session, user) {
    const userClient = createUserClient(session.access_token);
    const profile = await getProfile(userClient, user.id);

    if (profile.account_status !== 'active') {
        await requestUserAuth(session.access_token, 'logout', 'POST');
        return {
            status: 403,
            body: { error: 'This account is not active. Contact an administrator.' }
        };
    }

    return {
        status: 200,
        body: {
            session: serializeSession(session),
            user: {
                id: user.id,
                email: user.email,
                profile
            }
        }
    };
}

function isEmailRateLimitError(error) {
    if (!error) return false;
    const status = Number(error.status || error.statusCode || 0);
    const code = String(error.code || '').toLowerCase();
    const message = String(error.message || '').toLowerCase();
    return status === 429 ||
        code === 'over_email_send_rate_limit' ||
        code === 'over_sms_send_rate_limit' ||
        /rate\s*limit|email.*limit|too many requests|sending.*email/i.test(message);
}

function isUserAlreadyExistsError(error) {
    if (!error) return false;
    const code = String(error.code || '').toLowerCase();
    const message = String(error.message || '').toLowerCase();
    return code === 'user_already_exists' ||
        code === 'email_exists' ||
        /already\s+(been\s+)?registered|already\s+exists/i.test(message);
}

router.post('/signup', asyncHandler(async (req, res) => {
    const {
        email,
        password,
        display_name: displayName,
        requested_role: requestedRole,
        redirect_origin: redirectOrigin
    } = req.body || {};
    const name = typeof displayName === 'string' ? displayName.trim() : '';
    const origin = allowedRedirectOrigin(redirectOrigin);

    if (!isEmail(email)) {
        return res.status(400).json({ error: 'Enter a valid email address to create an account.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (!name || name.length > 80) {
        return res.status(400).json({ error: 'Name must be between 1 and 80 characters.' });
    }
    if (!validRequestedRoles.has(requestedRole)) {
        return res.status(400).json({ error: 'Choose a valid account type.' });
    }
    if (!origin) {
        return res.status(400).json({ error: 'Signup is not enabled for this app URL.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const supabase = createAnonymousClient();

    // If a service role key is configured, auto-confirm the user without sending rate-limited emails.
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const { createClient } = require('@supabase/supabase-js');
        const adminClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
            auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false }
        });
        const { error: adminError } = await adminClient.auth.admin.createUser({
            email: normalizedEmail,
            password,
            email_confirm: true,
            user_metadata: {
                display_name: name,
                requested_role: requestedRole
            }
        });
        if (adminError) {
            if (isUserAlreadyExistsError(adminError)) {
                return res.status(409).json({ error: adminError.message, code: 'USER_EXISTS' });
            }
            return res.status(400).json({ error: adminError.message });
        }
        const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password
        });
        if (!loginError && loginData.session && loginData.user) {
            const result = await createAuthenticatedResponse(loginData.session, loginData.user);
            return res.status(result.status).json(result.body);
        }
    }

    const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
            data: {
                display_name: name,
                requested_role: requestedRole
            },
            emailRedirectTo: `${origin}/firstpage.html`
        }
    });

    if (error) {
        if (isEmailRateLimitError(error)) {
            return res.status(429).json({
                error: 'Cloud email verification limit reached. Creating local account instead.',
                code: 'EMAIL_RATE_LIMIT',
                fallback_allowed: true
            });
        }
        if (isUserAlreadyExistsError(error)) {
            return res.status(409).json({
                error: error.message,
                code: 'USER_EXISTS'
            });
        }
        return res.status(400).json({ error: error.message });
    }

    if (!data.session || !data.user) {
        return res.status(202).json({
            confirmation_required: true,
            message: 'Check your email to confirm your account, then sign in.'
        });
    }

    const result = await createAuthenticatedResponse(data.session, data.user);
    return res.status(result.status).json(result.body);
}));

router.post('/login', asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};

    if (!isEmail(email) || typeof password !== 'string' || !password) {
        return res.status(400).json({ error: 'Enter your email address and password.' });
    }

    const supabase = createAnonymousClient();
    const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password
    });

    if (error || !data.session || !data.user) {
        return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const result = await createAuthenticatedResponse(data.session, data.user);
    return res.status(result.status).json(result.body);
}));

router.post('/google', asyncHandler(async (req, res) => {
    const origin = allowedRedirectOrigin(req.body && req.body.redirect_origin);
    if (!origin) {
        return res.status(400).json({ error: 'Google sign-in is not enabled for this app URL.' });
    }

    const supabase = createAnonymousClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${origin}/firstpage.html` }
    });

    if (error || !data.url) {
        return res.status(503).json({
            error: 'Google sign-in is unavailable. Check that the Google provider is enabled in Supabase Auth.'
        });
    }

    return res.json({ url: data.url });
}));

router.post('/refresh', asyncHandler(async (req, res) => {
    const refreshToken = req.body && req.body.refresh_token;
    if (typeof refreshToken !== 'string' || !refreshToken) {
        return res.status(400).json({ error: 'Refresh token is required.' });
    }

    const supabase = createAnonymousClient();
    const { data, error } = await supabase.auth.refreshSession({
        refresh_token: refreshToken
    });

    if (error || !data.session || !data.user) {
        return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }

    const result = await createAuthenticatedResponse(data.session, data.user);
    return res.status(result.status).json(result.body);
}));

router.post('/password-reset', asyncHandler(async (req, res) => {
    const email = req.body && req.body.email;
    const redirectOrigin = req.body && req.body.redirect_origin;

    if (!isEmail(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const origin = allowedRedirectOrigin(redirectOrigin);
    if (!origin) {
        return res.status(400).json({ error: 'Password recovery is not enabled for this app URL.' });
    }

    const supabase = createAnonymousClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${origin}/firstpage.html`
    });

    if (error) {
        return res.status(502).json({ error: 'Could not send the recovery email. Try again later.' });
    }

    return res.status(202).json({
        message: 'If an account exists for that email, a password recovery link has been sent.'
    });
}));

router.put('/password', authenticate, asyncHandler(async (req, res) => {
    const password = req.body && req.body.password;
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const { error } = await requestUserAuth(req.accessToken, 'user', 'PUT', { password });
    if (error) {
        return res.status(400).json({ error: 'Could not update the password. Request a new recovery link.' });
    }

    return res.status(204).end();
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
    const profile = await getProfile(req.supabase, req.user.id);
    if (profile.account_status !== 'active') {
        return res.status(403).json({ error: 'This account is not active.' });
    }

    return res.json({
        user: {
            id: req.user.id,
            email: req.user.email,
            profile
        }
    });
}));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
    const { error } = await requestUserAuth(req.accessToken, 'logout', 'POST');
    if (error) {
        throw error;
    }

    return res.status(204).end();
}));

module.exports = router;

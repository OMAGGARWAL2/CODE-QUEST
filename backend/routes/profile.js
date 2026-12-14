const express = require('express');
const asyncHandler = require('../middleware/async-handler');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

router.get('/profile', authenticate, asyncHandler(async (req, res) => {
    const { data, error } = await req.supabase
        .from('profiles')
        .select('id, display_name, role, requested_role, account_status, created_at, updated_at')
        .eq('id', req.user.id)
        .maybeSingle();

    if (error) {
        throw error;
    }

    return res.json({ profile: data });
}));

router.put('/profile', authenticate, asyncHandler(async (req, res) => {
    const displayName = typeof req.body.display_name === 'string'
        ? req.body.display_name.trim()
        : '';

    if (!displayName || displayName.length > 80) {
        return res.status(400).json({ error: 'display_name must be between 1 and 80 characters' });
    }

    const { data, error } = await req.supabase
        .from('profiles')
        .upsert({ id: req.user.id, display_name: displayName })
        .select('id, display_name, role, requested_role, account_status, created_at, updated_at')
        .single();

    if (error) {
        throw error;
    }

    return res.json({ profile: data });
}));

module.exports = router;

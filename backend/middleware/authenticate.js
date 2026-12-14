const { createUserClient } = require('../config/supabase');
const asyncHandler = require('./async-handler');

const authenticate = asyncHandler(async (req, res, next) => {
    const authorization = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(authorization);

    if (!match) {
        return res.status(401).json({ error: 'Authentication required' });
    }

    const supabase = createUserClient(match[1]);
    const { data, error } = await supabase.auth.getUser(match[1]);

    if (error || !data.user) {
        return res.status(401).json({ error: 'Invalid or expired session' });
    }

    const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, account_status')
        .eq('id', data.user.id)
        .single();

    if (profileError) {
        throw profileError;
    }
    if (profile.account_status !== 'active') {
        return res.status(403).json({ error: 'This account is not active.' });
    }

    req.supabase = supabase;
    req.user = data.user;
    req.profile = profile;
    req.accessToken = match[1];
    return next();
});

module.exports = authenticate;

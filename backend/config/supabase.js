const { createClient } = require('@supabase/supabase-js');

function createAnonymousClient(options = {}) {
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured');
    }

    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            autoRefreshToken: false,
            detectSessionInUrl: false,
            persistSession: false,
            flowType: 'implicit'
        },
        ...options
    });
}

function createUserClient(accessToken) {
    return createAnonymousClient({
        global: {
            headers: { Authorization: `Bearer ${accessToken}` }
        }
    });
}

async function requestUserAuth(accessToken, endpoint, method, body) {
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured');
    }

    const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/${endpoint}`, {
        method,
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        },
        body: body ? JSON.stringify(body) : undefined
    });

    if (response.status === 204) {
        return { data: null, error: null };
    }

    const responseText = await response.text();
    let data = null;
    if (responseText) {
        try {
            data = JSON.parse(responseText);
        } catch (error) {
            if (response.ok) {
                throw new Error('Supabase returned an invalid authentication response');
            }
        }
    }

    if (!response.ok) {
        return {
            data: null,
            error: data || { message: `Supabase authentication request failed (${response.status})` }
        };
    }

    return { data, error: null };
}

module.exports = { createAnonymousClient, createUserClient, requestUserAuth };

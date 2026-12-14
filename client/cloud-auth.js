(function () {
    const metaApiBase = document.querySelector('meta[name="codequest-api-base"]');
    const defaultOriginApi = window.location.protocol === 'file:'
        ? 'http://localhost:3000/api'
        : `${window.location.origin}/api`;
    const configuredApiBase = window.CODEQUEST_API_BASE ||
        (metaApiBase && metaApiBase.content) ||
        defaultOriginApi;
    const apiBase = configuredApiBase.replace(/\/+$/, '');
    const accessKey = 'CQ_AUTH_ACCESS_TOKEN';
    const refreshKey = 'CQ_AUTH_REFRESH_TOKEN';
    const expiresKey = 'CQ_AUTH_EXPIRES_AT';

    function saveTokenSession(session) {
        if (!session || !session.access_token || !session.refresh_token) {
            throw new Error('The server did not return a valid sign-in session.');
        }

        sessionStorage.setItem(accessKey, session.access_token);
        sessionStorage.setItem(refreshKey, session.refresh_token);
        sessionStorage.setItem(expiresKey, String(session.expires_at || ''));
        try {
            localStorage.setItem(accessKey, session.access_token);
            localStorage.setItem(refreshKey, session.refresh_token);
            localStorage.setItem(expiresKey, String(session.expires_at || ''));
        } catch (e) {}
    }

    function clearTokenSession() {
        sessionStorage.removeItem(accessKey);
        sessionStorage.removeItem(refreshKey);
        sessionStorage.removeItem(expiresKey);
        try {
            localStorage.removeItem(accessKey);
            localStorage.removeItem(refreshKey);
            localStorage.removeItem(expiresKey);
        } catch (e) {}
    }

    function writeAppSession(user) {
        const profile = user.profile;
        const session = {
            userId: user.id,
            name: profile.display_name,
            email: user.email,
            rollNo: '',
            regNo: '',
            role: profile.role,
            roleDisplay: typeof window.getRoleDisplayName === 'function'
                ? window.getRoleDisplayName(profile.role)
                : profile.role,
            requestedRole: profile.requested_role,
            status: profile.account_status,
            loggedInAt: new Date().toISOString()
        };

        localStorage.setItem('CodeQuest_active_session', JSON.stringify(session));
        localStorage.setItem('TESTPAD_current_user', JSON.stringify(session));
        return session;
    }

    async function request(path, options, retry) {
        const requestOptions = options || {};
        const headers = Object.assign({}, requestOptions.headers || {});
        const accessToken = sessionStorage.getItem(accessKey) || localStorage.getItem(accessKey);

        if (requestOptions.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        if (accessToken && !requestOptions.skipAuth) {
            headers.Authorization = `Bearer ${accessToken}`;
        }

        const response = await fetch(`${apiBase}${path}`, {
            method: requestOptions.method || 'GET',
            headers,
            body: requestOptions.body
                ? JSON.stringify(requestOptions.body)
                : undefined
        });

        if (response.status === 401 &&
            retry !== false &&
            !requestOptions.skipAuth &&
            path !== '/auth/login' &&
            path !== '/auth/refresh') {
            const refreshToken = sessionStorage.getItem(refreshKey) || localStorage.getItem(refreshKey);
            if (refreshToken) {
                try {
                    const refreshed = await request('/auth/refresh', {
                        method: 'POST',
                        body: { refresh_token: refreshToken },
                        skipAuth: true
                    }, false);
                    saveTokenSession(refreshed.session);
                    return request(path, requestOptions, false);
                } catch (error) {
                    clearTokenSession();
                    localStorage.removeItem('CodeQuest_active_session');
                    localStorage.removeItem('TESTPAD_current_user');
                    throw error;
                }
            }
        }

        const payload = response.status === 204
            ? null
            : await response.json().catch(() => ({}));
        if (!response.ok) {
            const err = new Error(payload && payload.error
                ? payload.error
                : 'The cloud service could not complete the request.');
            err.status = response.status;
            err.code = payload && payload.code;
            err.fallbackAllowed = Boolean(payload && payload.fallback_allowed);
            throw err;
        }
        return payload;
    }

    async function completeSignIn(response) {
        saveTokenSession(response.session);
        const session = writeAppSession(response.user);

        if (typeof window.openExampadSession === 'function') {
            window.openExampadSession({
                id: response.user.id,
                role: response.user.profile.role
            }, response.user.profile.role);
        }

        return session;
    }

    function redirectForRole(role) {
        const normalizedRole = String(role || 'student').toLowerCase();
        if (normalizedRole === 'admin' || normalizedRole === 'administrator' ||
            normalizedRole === 'superadmin') {
            sessionStorage.setItem('ONLALP_admin_auth', 'true');
            window.location.assign('ONLALP.html');
        } else if (['recruiter', 'employer', 'hr', 'company_recruiter', 'company'].includes(normalizedRole)) {
            window.location.assign('recruiterindex.html');
        } else if (normalizedRole === 'student') {
            window.location.assign('studentindex.html');
        } else {
            window.location.assign('teacherindex.html');
        }
    }

    async function login(email, password) {
        const result = await request('/auth/login', {
            method: 'POST',
            body: { email, password },
            skipAuth: true
        });
        return completeSignIn(result);
    }

    async function signup(name, email, password, requestedRole) {
        const result = await request('/auth/signup', {
            method: 'POST',
            body: {
                display_name: name,
                email,
                password,
                requested_role: requestedRole,
                redirect_origin: window.location.origin
            },
            skipAuth: true
        });

        if (result.confirmation_required) {
            return { confirmationRequired: true, message: result.message };
        }

        return { session: await completeSignIn(result), confirmationRequired: false };
    }

    async function currentUser() {
        const result = await request('/auth/me');
        return result.user;
    }

    async function logout() {
        try {
            if (sessionStorage.getItem(accessKey)) {
                await request('/auth/logout', { method: 'POST' });
            }
        } finally {
            clearTokenSession();
            localStorage.removeItem('CodeQuest_active_session');
            localStorage.removeItem('TESTPAD_current_user');
        }
    }

    function saveLoginHistory(email, password, role) {
        try {
            const encode = (val) => {
                try { return btoa(unescape(encodeURIComponent(String(val || '')))); }
                catch (e) { return String(val || ''); }
            };
            const decode = (val) => {
                try { return decodeURIComponent(escape(atob(String(val || '')))); }
                catch (e) { return String(val || ''); }
            };
            let hist = JSON.parse(localStorage.getItem('TESTPAD_login_history')) || [];
            hist = hist.filter((h) => decode(h && h.e).toLowerCase() !== String(email).toLowerCase());
            hist.push({ e: encode(email), p: encode(password), r: role || 'student', t: Date.now() });
            localStorage.setItem('TESTPAD_login_history', JSON.stringify(hist.slice(-10)));

            let remembered = JSON.parse(localStorage.getItem('CodeQuest_remembered_ids')) || [];
            remembered = remembered.filter((item) => String(item && item.identifier || '').toLowerCase() !== String(email).toLowerCase());
            remembered.unshift({
                identifier: email,
                password,
                role: role || 'student',
                name: email.split('@')[0],
                timestamp: Date.now()
            });
            localStorage.setItem('CodeQuest_remembered_ids', JSON.stringify(remembered.slice(0, 10)));
        } catch (e) {}
    }

    const localHandleLoginSubmit = typeof window.handleLoginSubmit === 'function'
        ? window.handleLoginSubmit
        : null;
    const localHandleSignupSubmit = typeof window.handleSignupSubmit === 'function'
        ? window.handleSignupSubmit
        : null;

    function isValidEmail(value) {
        return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
    }

    function hasLocalUser(identifier) {
        const needle = String(identifier || '').trim().toLowerCase();
        if (!needle) return false;
        try {
            const users = JSON.parse(localStorage.getItem('TESTPAD_users')) || [];
            if (users.some((u) => u && (
                String(u.email || '').trim().toLowerCase() === needle ||
                String(u.loginId || '').trim().toLowerCase() === needle ||
                String(u.rollNo || '').trim().toLowerCase() === needle ||
                String(u.username || '').trim().toLowerCase() === needle
            ))) {
                return true;
            }
        } catch (e) {}
        try {
            if (typeof window.db !== 'undefined' && window.db && window.db.getUser) {
                if (window.db.getUser(identifier) || (window.db.getUserByRollNo && window.db.getUserByRollNo(identifier))) {
                    return true;
                }
            }
        } catch (e) {}
        return false;
    }

    function isFallbackSignupError(error) {
        if (!error) return true;
        if (error.fallbackAllowed || error.code === 'EMAIL_RATE_LIMIT' || error.status === 429) {
            return true;
        }
        if (!error.status || error.status >= 500) {
            return true;
        }
        const msg = String(error.message || '').toLowerCase();
        return /rate\s*limit|email.*limit|too many requests|sending.*email|signup is not enabled|failed to fetch|networkerror|load failed/.test(msg);
    }

    async function handleLoginSubmit(event) {
        event.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        const button = document.getElementById('loginSubmitBtn');

        if (!email || !password) {
            window.showMessage('Enter your email address or ID and password.');
            return;
        }

        // Enrollment IDs / non-email identifiers always use local login directly
        if (!isValidEmail(email)) {
            if (localHandleLoginSubmit) {
                return localHandleLoginSubmit(event);
            }
            window.showMessage('Enter a valid email address and password.');
            return;
        }

        button.disabled = true;
        const label = button.querySelector('span');
        if (label) label.textContent = 'Signing in...';
        try {
            const session = await login(email, password);
            saveLoginHistory(email, password, session.role);
            window.showMessage(`Welcome back, ${session.name}.`);
            setTimeout(() => redirectForRole(session.role), 400);
        } catch (error) {
            // Fall back smoothly to local account if present (e.g. unconfirmed email or local-only signup)
            if (localHandleLoginSubmit && hasLocalUser(email)) {
                button.disabled = false;
                if (label) label.textContent = 'Login';
                return localHandleLoginSubmit(event);
            }
            window.showMessage(error.message);
        } finally {
            button.disabled = false;
            if (label) label.textContent = 'Login';
        }
    }

    async function handleSignupSubmit(event) {
        event.preventDefault();
        const name = document.getElementById('signupName').value.trim();
        const email = document.getElementById('signupEmail').value.trim();
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const requestedRole = document.getElementById('signupRole').value;
        const button = document.getElementById('signupSubmitBtn');

        if (!name || !email || !password || !confirmPassword) {
            window.showMessage('Complete all required fields.');
            return;
        }
        if (password !== confirmPassword) {
            window.showMessage('Passwords do not match.');
            return;
        }
        if (password.length < 6) {
            window.showMessage('Password must be at least 6 characters.');
            return;
        }

        // Teacher/Recruiter portal accounts, Enrollment IDs, or 6-7 char passwords use local signup flow
        // so the user gets their requested Teacher or Recruiter dashboard immediately.
        if (requestedRole === 'teacher' || requestedRole === 'recruiter' || !isValidEmail(email) || password.length < 8) {
            if (localHandleSignupSubmit) {
                return localHandleSignupSubmit(event);
            }
            window.showMessage('Password must be at least 8 characters.');
            return;
        }

        button.disabled = true;
        const label = button.querySelector('span');
        if (label) label.textContent = 'Creating account...';
        try {
            const result = await signup(name, email, password, requestedRole);
            if (result.confirmationRequired) {
                // Do not block the user on email confirmation; complete local session so they can enter immediately
                if (localHandleSignupSubmit) {
                    button.disabled = false;
                    if (typeof window.updateSignupRoleFields === 'function') window.updateSignupRoleFields();
                    return localHandleSignupSubmit(event);
                }
                window.showMessage(result.message);
                window.showLoginSection();
                document.getElementById('loginEmail').value = email;
                return;
            }

            saveLoginHistory(email, password, result.session.role);
            const rolePending = requestedRole !== 'student';
            window.showMessage(rolePending
                ? 'Account created. Your selected role needs administrator approval; you can use the student portal for now.'
                : 'Account created! Signing you in...');
            const form = document.getElementById('signupForm');
            if (form) {
                form.reset();
                window.updateSignupRoleFields();
            }
            setTimeout(() => redirectForRole(result.session.role), 700);
        } catch (error) {
            if (error.code === 'USER_EXISTS' || error.status === 409) {
                try {
                    const session = await login(email, password);
                    saveLoginHistory(email, password, session.role);
                    window.showMessage(`Account found — welcome back, ${session.name}!`);
                    setTimeout(() => redirectForRole(session.role), 400);
                    return;
                } catch (loginErr) {
                    if (localHandleSignupSubmit && hasLocalUser(email)) {
                        button.disabled = false;
                        if (typeof window.updateSignupRoleFields === 'function') window.updateSignupRoleFields();
                        return localHandleSignupSubmit(event);
                    }
                    window.showMessage('An account with this email already exists. Please sign in.');
                    if (typeof window.showLoginSection === 'function') window.showLoginSection();
                    const loginEmailEl = document.getElementById('loginEmail');
                    if (loginEmailEl) loginEmailEl.value = email;
                    return;
                }
            }

            if (localHandleSignupSubmit && isFallbackSignupError(error)) {
                button.disabled = false;
                if (typeof window.updateSignupRoleFields === 'function') window.updateSignupRoleFields();
                return localHandleSignupSubmit(event);
            }

            window.showMessage(error.message);
        } finally {
            button.disabled = false;
            if (label) label.textContent = 'Create Account';
            if (typeof window.updateSignupRoleFields === 'function') {
                window.updateSignupRoleFields();
            }
        }
    }

    async function handleForgotSubmit(event) {
        event.preventDefault();
        const email = document.getElementById('forgotEmail').value.trim();
        const human = document.getElementById('hcaptchaCheck');
        if (!email) {
            window.showMessage('Enter the email address for your cloud account.');
            return;
        }
        if (!human || !human.checked) {
            window.showMessage('Please complete the human verification.');
            return;
        }

        try {
            const result = await request('/auth/password-reset', {
                method: 'POST',
                body: {
                    email,
                    redirect_origin: window.location.origin
                },
                skipAuth: true
            });
            window.showMessage(result.message);
        } catch (error) {
            window.showMessage(error.message);
        }
    }

    async function handleAuthRedirect() {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const isRecovery = params.get('type') === 'recovery';

        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        if (!isRecovery && accessToken && refreshToken) {
            saveTokenSession({
                access_token: accessToken,
                refresh_token: refreshToken,
                expires_at: params.get('expires_at')
            });
            window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
            try {
                const user = await currentUser();
                const session = writeAppSession(user);
                window.showMessage(`Welcome, ${session.name}.`);
                setTimeout(() => redirectForRole(session.role), 400);
            } catch (error) {
                clearTokenSession();
                localStorage.removeItem('CodeQuest_active_session');
                localStorage.removeItem('TESTPAD_current_user');
                window.showMessage(error.message);
            }
            return;
        }

        if (!isRecovery) return;
        if (!accessToken || !refreshToken) {
            window.showMessage('That recovery link is invalid or expired. Request another one.');
            return;
        }

        saveTokenSession({
            access_token: accessToken,
            refresh_token: refreshToken,
            expires_at: params.get('expires_at')
        });
        window.history.replaceState(null, document.title, window.location.pathname + window.location.search);

        const password = window.prompt('Enter a new password (at least 8 characters):');
        if (password === null) return;
        const confirmation = window.prompt('Confirm your new password:');
        if (password !== confirmation) {
            clearTokenSession();
            window.showMessage('Passwords do not match.');
            return;
        }

        try {
            await request('/auth/password', {
                method: 'PUT',
                body: { password }
            });
            clearTokenSession();
            window.showMessage('Password updated. Sign in with your new password.');
        } catch (error) {
            window.showMessage(error.message);
        }
    }

    window.CQCloudAuth = {
        apiBase,
        clearTokenSession,
        currentUser,
        hasSession: () => Boolean(
            sessionStorage.getItem(accessKey) || sessionStorage.getItem(refreshKey)
        ),
        login,
        logout,
        request,
        signup
    };
    window.handleLoginSubmit = handleLoginSubmit;
    window.handleSignupSubmit = handleSignupSubmit;
    window.handleForgotSubmit = handleForgotSubmit;
    window.initiateRealGoogleAuth = async function () {
        try {
            const result = await request('/auth/google', {
                method: 'POST',
                body: { redirect_origin: window.location.origin },
                skipAuth: true
            });
            window.location.assign(result.url);
        } catch (error) {
            window.showMessage(error.message);
        }
    };
    window.saveVerifiedUser = function () {
        window.showMessage('Complete Google sign-in in the Supabase provider flow.');
    };
    window.handleGoogleOAuthHashRedirect = function () {};

    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && (event.key === 'q' || event.key === 'Q')) {
            event.stopImmediatePropagation();
            event.preventDefault();
        }
    }, true);

    window.addEventListener('DOMContentLoaded', handleAuthRedirect);
})();

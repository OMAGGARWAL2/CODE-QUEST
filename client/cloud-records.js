(function () {
    if (window.CQCloud && window.CQCloud.__initialized) return;

    const metaApiBase = document.querySelector('meta[name="codequest-api-base"]');
    const defaultOriginApi = window.location.protocol === 'file:'
        ? 'http://localhost:3000/api'
        : `${window.location.origin}/api`;
    const apiBase = (
        window.CODEQUEST_API_BASE ||
        (metaApiBase && metaApiBase.content) ||
        defaultOriginApi
    ).replace(/\/+$/, '');

    const ACCESS_KEY = 'CQ_AUTH_ACCESS_TOKEN';
    const REFRESH_KEY = 'CQ_AUTH_REFRESH_TOKEN';
    const EXPIRES_KEY = 'CQ_AUTH_EXPIRES_AT';

    const nativeGetItem = Storage.prototype.getItem;
    const nativeSetItem = Storage.prototype.setItem;
    const nativeRemoveItem = Storage.prototype.removeItem;

    // Map localStorage keys -> Supabase cloud_records collections
    const KEY_CONFIG = {
        CodeQuest_teacher_courses: { collection: 'course', visibility: 'universal', mode: 'array', idFields: ['id', 'courseId'] },
        CodeQuest_course_snapshots: { collection: 'course_snapshot', visibility: 'universal', mode: 'array', idFields: ['id', 'courseId'] },
        CodeQuest_teacher_tests: { collection: 'exam', visibility: 'universal', mode: 'array', idFields: ['id', 'testId'] },
        CodeQuest_batches: { collection: 'batch', visibility: 'private', mode: 'array', idFields: ['id', 'batchId'] },
        CodeQuest_job_postings: { collection: 'job_posting', visibility: 'universal', mode: 'array', idFields: ['id', 'jobId'] },
        CodeQuest_job_applications: { collection: 'job_application', visibility: 'private', mode: 'array', idFields: ['id', 'applicationId'] },
        CodeQuest_universities: { collection: 'university', visibility: 'universal', mode: 'array', idFields: ['id', 'universityId'] },
        CodeQuest_dsa_problems: { collection: 'dsa_problem', visibility: 'universal', mode: 'array', idFields: ['id', 'problemId'] },
        CodeQuest_recruiter_posts: { collection: 'recruiter_post', visibility: 'universal', mode: 'array', idFields: ['id', 'postId'] },
        CodeQuest_published_results: { collection: 'published_result', visibility: 'universal', mode: 'array', idFields: ['id', 'resultId'] },
        CodeQuest_chat_groups: { collection: 'chat_group', visibility: 'private', mode: 'array', idFields: ['id', 'groupId'] },
        CodeQuest_chat_messages: { collection: 'chat_message', visibility: 'private', mode: 'array', idFields: ['id', 'msgId'] },
        CodeQuest_student_resumes: { collection: 'resume', visibility: 'private', mode: 'array', idFields: ['id', 'studentId', 'email'] },
        CodeQuest_official_applications: { collection: 'official_application', visibility: 'private', mode: 'array', idFields: ['id', 'officialId', 'username'] },
        CodeQuest_student_profiles: { collection: 'student_profile', visibility: 'private', mode: 'array', idFields: ['id', 'email', 'rollNo'] },
        CodeQuest_student_invites: { collection: 'student_invite', visibility: 'private', mode: 'array', idFields: ['id', 'email'] },
        CodeQuest_test_results: { collection: 'exam_attempt', visibility: 'private', mode: 'array', idFields: ['id', 'attemptId'] },
        TESTPAD_exams: { collection: 'testpad_exam', visibility: 'universal', mode: 'array', idFields: ['id', 'examId'] },
        TESTPAD_attempts: { collection: 'testpad_attempt', visibility: 'private', mode: 'array', idFields: ['id', 'attemptId'] },
        CodeQuest_online_interviews: { collection: 'interview', visibility: 'universal', mode: 'array', idFields: ['id', 'interviewId'] },
        CodeQuest_online_interview_attempts: { collection: 'interview_attempt', visibility: 'private', mode: 'array', idFields: ['id', 'attemptId'] },
        CodeQuest_online_interview_publications: { collection: 'published_result', visibility: 'universal', mode: 'array', idFields: ['id', 'resultId'] },
        TESTPAD_courses: { collection: 'testpad_course', visibility: 'universal', mode: 'array', idFields: ['id', 'courseId'] },
        TESTPAD_course_progress: { collection: 'testpad_course_progress', visibility: 'private', mode: 'array', idFields: ['id', 'courseId'] },
        TESTPAD_question_pool: { collection: 'question_pool', visibility: 'private', mode: 'array', idFields: ['poolId', 'id'] },
        TESTPAD_circulars: { collection: 'circular', visibility: 'universal', mode: 'array', idFields: ['id'] },

        // Singleton object/array state keys
        CodeQuest_course_progress: { collection: 'course_progress', visibility: 'private', mode: 'singleton' },
        CodeQuest_solved_problems: { collection: 'student_progress', visibility: 'private', mode: 'singleton' },
        CodeQuest_solved_topics: { collection: 'student_progress', visibility: 'private', mode: 'singleton' },
        CodeQuest_dsa_attempts: { collection: 'student_progress', visibility: 'private', mode: 'singleton' },
        CodeQuest_dsa_comments: { collection: 'student_progress', visibility: 'private', mode: 'singleton' },
        TESTPAD_bookmarks: { collection: 'kv_store', visibility: 'private', mode: 'singleton' },
        TESTPAD_practice_sessions: { collection: 'kv_store', visibility: 'private', mode: 'singleton' },
        TESTPAD_saved_classes: { collection: 'kv_store', visibility: 'private', mode: 'singleton' },
        TESTPAD_runner_highscore: { collection: 'kv_store', visibility: 'private', mode: 'singleton' },
        CodeQuest_read_posts: { collection: 'kv_store', visibility: 'private', mode: 'singleton' }
    };

    const ownedCloudIdsByKey = new Map();
    const cloudOwnersByKey = new Map();
    const pendingPushTimers = new Map();
    let isHydrating = false;

    function getAccessToken() {
        return sessionStorage.getItem(ACCESS_KEY) || nativeGetItem.call(localStorage, ACCESS_KEY);
    }

    function getRefreshToken() {
        return sessionStorage.getItem(REFRESH_KEY) || nativeGetItem.call(localStorage, REFRESH_KEY);
    }

    function getActiveUserId() {
        try {
            const raw = nativeGetItem.call(localStorage, 'CodeQuest_active_session');
            const parsed = raw ? JSON.parse(raw) : null;
            return parsed && parsed.userId ? String(parsed.userId) : '';
        } catch (e) {
            return '';
        }
    }

    function saveTokens(session) {
        if (!session || !session.access_token || !session.refresh_token) return;
        sessionStorage.setItem(ACCESS_KEY, session.access_token);
        sessionStorage.setItem(REFRESH_KEY, session.refresh_token);
        sessionStorage.setItem(EXPIRES_KEY, String(session.expires_at || ''));
        try {
            nativeSetItem.call(localStorage, ACCESS_KEY, session.access_token);
            nativeSetItem.call(localStorage, REFRESH_KEY, session.refresh_token);
            nativeSetItem.call(localStorage, EXPIRES_KEY, String(session.expires_at || ''));
        } catch (e) {}
    }

    async function apiRequest(path, options, retry) {
        const token = getAccessToken();
        if (!token) return null;

        const opts = options || {};
        const headers = Object.assign({}, opts.headers || {});
        headers.Authorization = `Bearer ${token}`;
        if (opts.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }

        const res = await fetch(`${apiBase}${path}`, {
            method: opts.method || 'GET',
            headers,
            body: opts.body ? JSON.stringify(opts.body) : undefined
        });

        if (res.status === 401 && retry !== false) {
            const refreshToken = getRefreshToken();
            if (refreshToken) {
                const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh_token: refreshToken })
                });
                if (refreshRes.ok) {
                    const refreshed = await refreshRes.json().catch(() => null);
                    if (refreshed && refreshed.session) {
                        saveTokens(refreshed.session);
                        return apiRequest(path, opts, false);
                    }
                }
            }
            return null;
        }

        if (res.status === 204) return null;
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
            throw new Error((payload && payload.error) || `Cloud request failed (${res.status})`);
        }
        return payload;
    }

    function resolveRecordId(item, cfg, index) {
        if (item && typeof item === 'object') {
            for (const field of cfg.idFields || ['id']) {
                if (item[field] !== undefined && item[field] !== null && String(item[field]).trim() !== '') {
                    return String(item[field]).trim().slice(0, 160);
                }
            }
        }
        return `item_${index}_${Date.now()}`.slice(0, 160);
    }

    function safeJsonParse(raw, fallback) {
        if (raw === null || raw === undefined || raw === '') return fallback;
        try {
            const parsed = JSON.parse(raw);
            return parsed === null || parsed === undefined ? fallback : parsed;
        } catch (e) {
            return fallback;
        }
    }

    function stripCloudMeta(obj) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
        const copy = Object.assign({}, obj);
        delete copy.__cqCloudKey;
        return copy;
    }

    function getRecordVisibility(cfg, item) {
        if (cfg.collection === 'course' || cfg.collection === 'testpad_course') {
            const audience = String(item.audience || 'universal').toLowerCase();
            const status = String(item.status || '').toLowerCase();
            return status === 'draft' || audience !== 'universal' ? 'private' : 'universal';
        }
        return cfg.visibility;
    }

    async function pushKeyToCloud(key, rawValue) {
        const cfg = KEY_CONFIG[key];
        if (!cfg || !getAccessToken()) return;

        if (cfg.mode === 'singleton') {
            if (rawValue === null || rawValue === undefined) {
                await apiRequest(`/records/${cfg.collection}/${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => {});
                return;
            }
            const parsed = safeJsonParse(rawValue, rawValue);
            await apiRequest(`/records/${cfg.collection}/${encodeURIComponent(key)}`, {
                method: 'PUT',
                body: {
                    visibility: cfg.visibility,
                    data: { key, value: parsed }
                }
            });
            return;
        }

        const list = safeJsonParse(rawValue, []);
        if (!Array.isArray(list)) return;

        const userId = getActiveUserId();
        const cloudOwners = cloudOwnersByKey.get(key) || new Map();
        const currentIds = new Set();
        const records = [];
        list.forEach((item, idx) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return;
            const recordId = resolveRecordId(item, cfg, idx);
            const knownOwner = cloudOwners.get(recordId);
            if (knownOwner === '*' || (knownOwner && knownOwner !== userId)) return;
            currentIds.add(recordId);
            const data = Object.assign({}, stripCloudMeta(item), { __cqCloudKey: key });
            records.push({
                recordId,
                visibility: getRecordVisibility(cfg, item),
                data
            });
        });

        // Push upserts in chunks of 200
        for (let i = 0; i < records.length; i += 200) {
            const result = await apiRequest(`/records/${cfg.collection}/bulk`, {
                method: 'PUT',
                body: { records: records.slice(i, i + 200) }
            });
            if (!result || !Array.isArray(result.records)) {
                throw new Error('Cloud save failed because the session is no longer valid.');
            }
            for (const saved of result.records) {
                cloudOwners.set(saved.record_id, saved.owner_id);
            }
        }

        // Delete owned records removed locally
        const prevOwned = ownedCloudIdsByKey.get(key) || new Set();
        for (const oldId of prevOwned) {
            if (!currentIds.has(oldId)) {
                await apiRequest(`/records/${cfg.collection}/${encodeURIComponent(oldId)}`, {
                    method: 'DELETE'
                }).catch(() => {});
            }
        }
        ownedCloudIdsByKey.set(key, currentIds);
        cloudOwnersByKey.set(key, cloudOwners);
    }

    function schedulePush(key, rawValue) {
        if (pendingPushTimers.has(key)) {
            clearTimeout(pendingPushTimers.get(key));
        }
        const timer = setTimeout(() => {
            pendingPushTimers.delete(key);
            pushKeyToCloud(key, rawValue).catch((err) => {
                console.warn('[CQCloud] Background sync failed for', key, err.message);
                window.dispatchEvent(new CustomEvent('cq:cloud-sync-error', {
                    detail: { key, message: err.message }
                }));
            });
        }, 250);
        pendingPushTimers.set(key, timer);
    }

    async function hydrateFromCloud() {
        if (!getAccessToken() || isHydrating) return { synced: false, count: 0 };
        isHydrating = true;
        try {
            const payload = await apiRequest('/records/bootstrap/all');
            if (!payload || !Array.isArray(payload.records)) {
                return { synced: false, count: 0 };
            }

            const userId = getActiveUserId();
            const recordsByCollection = new Map();
            for (const rec of payload.records) {
                if (!recordsByCollection.has(rec.collection)) {
                    recordsByCollection.set(rec.collection, []);
                }
                recordsByCollection.get(rec.collection).push(rec);
            }

            const pendingImports = [];
            let totalRecords = 0;

            for (const [key, cfg] of Object.entries(KEY_CONFIG)) {
                const collectionRecords = recordsByCollection.get(cfg.collection) || [];

                if (cfg.mode === 'singleton') {
                    const match = collectionRecords.find((r) => r.record_id === key);
                    if (match && match.data && Object.prototype.hasOwnProperty.call(match.data, 'value')) {
                        nativeSetItem.call(localStorage, key, JSON.stringify(match.data.value));
                        totalRecords += 1;
                    } else {
                        const localRaw = nativeGetItem.call(localStorage, key);
                        const localParsed = safeJsonParse(localRaw, null);
                        if (localParsed !== null && (typeof localParsed !== 'object' || Object.keys(localParsed).length > 0)) {
                            pendingImports.push({ key, raw: localRaw });
                        }
                    }
                    continue;
                }

                // Array mode: filter records belonging to this key (or legacy records without __cqCloudKey)
                const matchingCloud = collectionRecords.filter((r) => {
                    const k = r.data && r.data.__cqCloudKey;
                    return !k || k === key;
                });

                const cloudMap = new Map();
                const ownedIds = new Set();
                const cloudOwners = new Map();
                for (const rec of matchingCloud) {
                    const clean = stripCloudMeta(rec.data);
                    cloudMap.set(rec.record_id, clean);
                    if (cloudOwners.has(rec.record_id) && cloudOwners.get(rec.record_id) !== rec.owner_id) {
                        cloudOwners.set(rec.record_id, '*');
                    } else {
                        cloudOwners.set(rec.record_id, rec.owner_id);
                    }
                    if (!userId || rec.owner_id === userId) {
                        ownedIds.add(rec.record_id);
                    }
                }
                ownedCloudIdsByKey.set(key, ownedIds);
                cloudOwnersByKey.set(key, cloudOwners);

                // Check existing localStorage items for any un-imported browser data
                const localRaw = nativeGetItem.call(localStorage, key);
                const localList = safeJsonParse(localRaw, []);
                const localOnlyItems = [];

                if (Array.isArray(localList)) {
                    localList.forEach((item, idx) => {
                        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
                        const rid = resolveRecordId(item, cfg, idx);
                        if (!cloudMap.has(rid)) {
                            cloudMap.set(rid, item);
                            localOnlyItems.push(item);
                        }
                    });
                }

                const merged = Array.from(cloudMap.values());
                if (merged.length > 0 || matchingCloud.length > 0) {
                    nativeSetItem.call(localStorage, key, JSON.stringify(merged));
                    totalRecords += merged.length;
                }

                if (localOnlyItems.length > 0) {
                    pendingImports.push({ key, raw: JSON.stringify(merged) });
                }
            }

            // Import any existing local-only browser data into Supabase
            for (const imp of pendingImports) {
                await pushKeyToCloud(imp.key, imp.raw).catch((err) => {
                    console.warn('[CQCloud] Import failed for', imp.key, err.message);
                });
            }

            window.dispatchEvent(new CustomEvent('cq:cloud-synced', {
                detail: { count: totalRecords, importedKeys: pendingImports.length }
            }));

            return { synced: true, count: totalRecords, importedKeys: pendingImports.length };
        } finally {
            isHydrating = false;
        }
    }

    // Transparently intercept localStorage writes for cloud-backed keys
    Storage.prototype.setItem = function (key, value) {
        nativeSetItem.call(this, key, value);
        if (this === window.localStorage && Object.prototype.hasOwnProperty.call(KEY_CONFIG, key)) {
            schedulePush(key, value);
        }
    };

    Storage.prototype.removeItem = function (key) {
        nativeRemoveItem.call(this, key);
        if (this === window.localStorage && Object.prototype.hasOwnProperty.call(KEY_CONFIG, key)) {
            schedulePush(key, null);
        }
    };

    window.CQCloud = {
        __initialized: true,
        apiBase,
        isAuthenticated: () => !!getAccessToken(),
        syncAll: hydrateFromCloud,
        pushKey: (key) => pushKeyToCloud(key, nativeGetItem.call(localStorage, key)),
        supportedKeys: () => Object.keys(KEY_CONFIG)
    };

    if (getAccessToken()) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                hydrateFromCloud().catch((err) => console.warn('[CQCloud] Initial sync error:', err.message));
            });
        } else {
            hydrateFromCloud().catch((err) => console.warn('[CQCloud] Initial sync error:', err.message));
        }
    }
})();

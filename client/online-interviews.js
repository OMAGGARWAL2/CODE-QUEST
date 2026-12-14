(function () {
    const KEYS = {
        interviews: 'CodeQuest_online_interviews',
        attempts: 'CodeQuest_online_interview_attempts',
        publications: 'CodeQuest_online_interview_publications',
        jobs: 'CodeQuest_job_postings'
    };
    function read(key, fallback) {
        try { const value = JSON.parse(localStorage.getItem(key)); return value == null ? fallback : value; }
        catch (_) { return fallback; }
    }
    function write(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
        return value;
    }
    function session() {
        return read('CodeQuest_active_session', null) || read('TESTPAD_current_user', {}) || {};
    }
    function id(prefix) {
        return (prefix || 'oi') + '_' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '_' + Math.random().toString(36).slice(2, 10));
    }
    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    async function askAI(message) {
        const headers = { 'Content-Type': 'application/json' };
        const token = sessionStorage.getItem('CQ_AUTH_ACCESS_TOKEN') || localStorage.getItem('CQ_AUTH_ACCESS_TOKEN');
        if (token) headers.Authorization = 'Bearer ' + token;
        const response = await fetch('/api/ask-ai', { method: 'POST', headers, body: JSON.stringify({ message }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.reply) throw new Error(data.error || 'The AI service is unavailable.');
        return String(data.reply);
    }
    window.CQOnline = { KEYS, read, write, session, id, esc, askAI };
})();

(function () {
    window.clearCodeQuestCloudSession = function () {
        sessionStorage.removeItem('CQ_AUTH_ACCESS_TOKEN');
        sessionStorage.removeItem('CQ_AUTH_REFRESH_TOKEN');
        sessionStorage.removeItem('CQ_AUTH_EXPIRES_AT');
        sessionStorage.removeItem('ONLALP_admin_auth');
        localStorage.removeItem('CQ_AUTH_ACCESS_TOKEN');
        localStorage.removeItem('CQ_AUTH_REFRESH_TOKEN');
        localStorage.removeItem('CQ_AUTH_EXPIRES_AT');
        localStorage.removeItem('CodeQuest_active_session');
        localStorage.removeItem('TESTPAD_current_user');
    };
})();

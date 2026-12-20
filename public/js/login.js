// js/login.js: behaviour of login.html
(() => {
    const $ = (id) => document.getElementById(id);
    const APP_URL = 'app.html';

    const els = {
        checking: $('authChecking'), content: $('authContent'),
        title: $('authTitle'), sub: $('authSub'), alert: $('authAlert'),
        tabLogin: $('tabLogin'), tabSignup: $('tabSignup'),
        login: $('panelLogin'), signup: $('panelSignup'), reset: $('panelReset'),
        or: $('orDivider'), guestBtn: $('guestBtn'), guestNote: $('guestNote'),
        meterBar: $('pwMeterBar'), meterLabel: $('pwMeterLabel'), rules: $('pwRules')
    };

    let busy = false;        // true while a sign-in/sign-up request is running
    let redirected = false;
    let lockTimer = null;

    const TITLES = {
        login: ['Welcome back', 'Log in to sync your test banks and notes across devices.'],
        signup: ['Create your account', 'Sign up to keep your test banks, notes, and scores on every device.'],
        reset: ['Reset your password', '']
    };

    /* ---------------- helpers ---------------- */
    function showAlert(message, type = 'error') {
        els.alert.textContent = message;
        els.alert.className = 'auth-alert' + (type === 'error' ? '' : ' ' + type);
        els.alert.hidden = false;
    }
    function clearAlert() { els.alert.hidden = true; els.alert.textContent = ''; }

    function setFieldError(inputId, message) {
        const input = $(inputId);
        const err = $(inputId + 'Error');
        if (message) {
            input.setAttribute('aria-invalid', 'true');
            input.setAttribute('aria-describedby', inputId + 'Error');
            err.textContent = message;
        } else {
            input.removeAttribute('aria-invalid');
            err.textContent = '';
        }
    }
    function clearErrors(form) {
        form.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
        form.querySelectorAll('.field-error').forEach((e) => (e.textContent = ''));
    }

    function setBusy(button, isBusy, busyText) {
        busy = isBusy;
        if (isBusy) { button.dataset.label = button.textContent; button.textContent = busyText; }
        else if (button.dataset.label) { button.textContent = button.dataset.label; }
        button.disabled = isBusy;
    }

    function goToApp() {
        if (redirected) return;
        redirected = true;
        window.location.replace(APP_URL);
    }

    /* ---------------- views ---------------- */
    function showView(view) {
        clearAlert();
        [els.login, els.signup, els.reset].forEach((f) => (f.hidden = true));
        const isReset = view === 'reset';
        els[view].hidden = false;
        els.title.textContent = TITLES[view][0];
        els.sub.textContent = TITLES[view][1];
        els.sub.hidden = !TITLES[view][1];
        document.querySelector('.auth-tabs').hidden = isReset;
        els.or.hidden = isReset;
        els.guestBtn.hidden = isReset;
        els.guestNote.hidden = isReset;
        $('googleBtn').hidden = isReset;
        if (!isReset) {
            const loginActive = view === 'login';
            els.tabLogin.classList.toggle('active', loginActive);
            els.tabSignup.classList.toggle('active', !loginActive);
            els.tabLogin.setAttribute('aria-selected', String(loginActive));
            els.tabSignup.setAttribute('aria-selected', String(!loginActive));
            els.tabLogin.tabIndex = loginActive ? 0 : -1;
            els.tabSignup.tabIndex = loginActive ? -1 : 0;
            history.replaceState(null, '', loginActive ? location.pathname : '#signup');
        }
        const first = els[view].querySelector('input');
        if (first) first.focus({ preventScroll: true });
    }

    els.tabLogin.addEventListener('click', () => showView('login'));
    els.tabSignup.addEventListener('click', () => showView('signup'));
    [els.tabLogin, els.tabSignup].forEach((tab) => {
        tab.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const next = tab === els.tabLogin ? els.tabSignup : els.tabLogin;
                next.click(); next.focus();
            }
        });
    });
    $('forgotLink').addEventListener('click', () => {
        showView('reset');
        $('resetEmail').value = $('loginEmail').value.trim();
    });
    $('resetBack').addEventListener('click', () => showView('login'));

    // show / hide password
    document.querySelectorAll('.pw-toggle').forEach((btn) => {
        btn.addEventListener('click', () => {
            const input = $(btn.dataset.target);
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            btn.textContent = show ? 'Hide' : 'Show';
            btn.setAttribute('aria-pressed', String(show));
            btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        });
    });

    /* ---------------- brute-force cool-down (client-side, on top of Firebase's own limits) ---------------- */
    const LOCK_KEY = 'qm_login_lock';
    function getLock() {
        try { return JSON.parse(sessionStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; } catch (e) { return { fails: 0, until: 0 }; }
    }
    function setLock(v) { try { sessionStorage.setItem(LOCK_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } }
    function registerFailure() {
        const lock = getLock();
        lock.fails += 1;
        if (lock.fails >= 5) { lock.until = Date.now() + 30000; lock.fails = 0; }
        setLock(lock);
        applyLock();
    }
    function applyLock() {
        const btn = $('loginSubmit');
        clearInterval(lockTimer);
        const tick = () => {
            const remaining = Math.ceil((getLock().until - Date.now()) / 1000);
            if (remaining > 0) {
                btn.disabled = true;
                btn.textContent = `Try again in ${remaining}s`;
                return true;
            }
            btn.disabled = busy;
            btn.textContent = 'Log in';
            return false;
        };
        if (tick()) {
            lockTimer = setInterval(() => { if (!tick()) clearInterval(lockTimer); }, 1000);
        }
    }

    /* ---------------- LOG IN ---------------- */
    els.login.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        clearAlert(); clearErrors(els.login);

        const email = $('loginEmail').value;
        const password = $('loginPassword').value;
        let ok = true;
        const emailProblem = authManager.validateEmail(email);
        if (emailProblem) { setFieldError('loginEmail', emailProblem); ok = false; }
        if (!password) { setFieldError('loginPassword', 'Enter your password.'); ok = false; }
        if (!ok) { (els.login.querySelector('[aria-invalid="true"]') || {}).focus?.(); return; }
        if (!navigator.onLine) { showAlert('You are offline. Logging in needs an internet connection, but you can continue as a guest.', 'info'); return; }

        const btn = $('loginSubmit');
        setBusy(btn, true, 'Logging in…');
        try {
            await authManager.signIn(email, password, $('rememberMe').checked);
            setLock({ fails: 0, until: 0 });
            authManager.endGuest();
            goToApp();
        } catch (err) {
            setBusy(btn, false);
            $('loginPassword').value = '';
            showAlert(err.message || 'Could not log in. Please try again.');
            if (err.code !== 'auth/network-request-failed') registerFailure();
            $('loginPassword').focus();
        }
    });

    /* ---------------- SIGN UP ---------------- */
    function updatePasswordFeedback() {
        const pw = $('signupPassword').value;
        const res = authManager.checkPassword(pw, $('signupEmail').value);
        els.rules.querySelectorAll('li').forEach((li) => {
            const passed = res.checks[li.dataset.rule];
            li.classList.toggle('ok', !!pw && passed);
            li.classList.toggle('bad', !!pw && !passed);
        });
        const colors = ['#dc3545', '#dc3545', '#ffc107', '#17a2b8', '#28a745'];
        els.meterBar.style.width = pw ? `${(res.score + (res.score === 0 ? 0.5 : 1)) * 20}%` : '0';
        els.meterBar.style.background = colors[res.score];
        els.meterLabel.textContent = pw ? `Password strength: ${res.label}` : '';
        return res;
    }
    function updateConfirmFeedback() {
        const c = $('signupConfirm').value;
        if (!c) { setFieldError('signupConfirm', ''); return; }
        setFieldError('signupConfirm', c === $('signupPassword').value ? '' : 'Passwords do not match.');
    }
    $('signupPassword').addEventListener('input', () => { updatePasswordFeedback(); updateConfirmFeedback(); });
    $('signupEmail').addEventListener('input', updatePasswordFeedback);
    $('signupConfirm').addEventListener('input', updateConfirmFeedback);

    els.signup.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        clearAlert(); clearErrors(els.signup);

        const email = $('signupEmail').value;
        const password = $('signupPassword').value;
        const confirm = $('signupConfirm').value;
        let ok = true;

        const emailProblem = authManager.validateEmail(email);
        if (emailProblem) { setFieldError('signupEmail', emailProblem); ok = false; }
        const res = updatePasswordFeedback();
        if (!res.valid) { setFieldError('signupPassword', 'Your password does not meet all the requirements below.'); ok = false; }
        if (!confirm) { setFieldError('signupConfirm', 'Re-enter your password.'); ok = false; }
        else if (confirm !== password) { setFieldError('signupConfirm', 'Passwords do not match.'); ok = false; }
        if (!ok) { (els.signup.querySelector('[aria-invalid="true"]') || {}).focus?.(); return; }
        if (!navigator.onLine) { showAlert('You are offline. Creating an account needs an internet connection.', 'info'); return; }

        const btn = $('signupSubmit');
        setBusy(btn, true, 'Creating account…');
        try {
            await authManager.signUp(email, password);
            authManager.endGuest();
            try { sessionStorage.setItem('qm_flash', 'Account created! Check your email to verify your address.'); } catch (e2) { /* ignore */ }
            goToApp();
        } catch (err) {
            setBusy(btn, false);
            showAlert(err.message || 'Could not create your account. Please try again.');
        }
    });

    /* ---------------- FORGOT PASSWORD ---------------- */
    els.reset.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        clearAlert(); clearErrors(els.reset);
        const email = $('resetEmail').value;
        const problem = authManager.validateEmail(email);
        if (problem) { setFieldError('resetEmail', problem); $('resetEmail').focus(); return; }
        if (!navigator.onLine) { showAlert('You are offline. Try again when you are connected.', 'info'); return; }

        const btn = $('resetSubmit');
        setBusy(btn, true, 'Sending…');
        try {
            await authManager.sendPasswordReset(email);
            showAlert('If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.', 'success');
        } catch (err) {
            showAlert(err.message || 'Could not send the reset email. Please try again.');
        } finally {
            setBusy(btn, false);
        }
    });

    /* ---------------- GOOGLE ---------------- */
    $('googleBtn').addEventListener('click', async () => {
        if (busy) return;
        clearAlert();
        if (!navigator.onLine) { showAlert('You are offline. Google sign-in needs internet. You can continue as a guest.', 'info'); return; }
        const btn = $('googleBtn');
        const label = btn.querySelector('span');
        const original = label.textContent;
        busy = true; btn.disabled = true; label.textContent = 'Opening Google…';
        try {
            await authManager.signInWithGoogle(false);
            authManager.endGuest();
            goToApp();
        } catch (err) {
            busy = false; btn.disabled = false; label.textContent = original;
            if (err.code === 'auth/popup-blocked') {
                showAlert('Your browser blocked the Google window. Taking you to Google in this tab instead…', 'info');
                setTimeout(() => authManager.signInWithGoogle(true).catch((e2) => showAlert(e2.message)), 1200);
            } else {
                showAlert(err.message || 'Could not sign in with Google. Try again.');
            }
        }
    });

    /* ---------------- GUEST ---------------- */
    els.guestBtn.addEventListener('click', () => {
        authManager.startGuest();
        goToApp();
    });

    /* ---------------- messages left by other pages ---------------- */
    function showFlash() {
        let msg = null;
        try { msg = sessionStorage.getItem('qm_flash_login'); sessionStorage.removeItem('qm_flash_login'); } catch (e) { /* ignore */ }
        if (msg) showAlert(msg, 'success');
    }

    /* ---------------- boot ---------------- */
    function reveal() {
        els.checking.hidden = true;
        els.content.hidden = false;
        showView(location.hash === '#signup' ? 'signup' : 'login');
        applyLock();
        if (!navigator.onLine) showAlert('You are offline. Log in and sign up need internet. Guest mode works offline.', 'info');
    }

    if (typeof firebase === 'undefined' || typeof auth === 'undefined') {
        // Firebase SDK blocked or offline on first visit: only guest mode can work
        els.checking.hidden = true;
        els.content.hidden = false;
        [els.login, els.signup].forEach((f) => (f.hidden = true));
        document.querySelector('.auth-tabs').hidden = true;
        els.or.hidden = true;
        $('googleBtn').hidden = true;
        els.sub.textContent = 'We could not reach the sign-in service.';
        showAlert('Log in and sign up are unavailable right now. You can still continue as a guest.', 'info');
    } else {
        let first = true;
        let redirectError = null;
        authManager.finishRedirectSignIn()
            .catch((err) => { redirectError = err; })
            .finally(() => {
                auth.onAuthStateChanged((user) => {
                    if (user && !busy) { authManager.endGuest(); goToApp(); return; }
                    if (first) {
                        first = false;
                        reveal();
                        if (redirectError) showAlert(redirectError.message);
                        else showFlash();
                    }
                });
            });
    }

    window.addEventListener('online', () => { if (els.alert.classList.contains('info')) clearAlert(); });
})();

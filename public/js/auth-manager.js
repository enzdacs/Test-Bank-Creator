// js/auth-manager.js
// Email + password authentication on top of Firebase Auth.
// Accounts created by older versions of QuizMaster ("username@quizmaster.app") keep working:
// those users simply log in with that full address.

const GUEST_KEY = 'qm_guest';

class AuthManager {
    constructor() {
        this.currentUser = null;
    }

    /* ---------------- Guest mode ---------------- */
    isGuest() {
        try { return localStorage.getItem(GUEST_KEY) === '1'; } catch (e) { return false; }
    }
    startGuest() {
        try { localStorage.setItem(GUEST_KEY, '1'); } catch (e) { /* storage blocked */ }
    }
    endGuest() {
        try { localStorage.removeItem(GUEST_KEY); } catch (e) { /* ignore */ }
    }

    /* ---------------- Validation ---------------- */
    normalizeEmail(email) {
        return String(email || '').trim().toLowerCase();
    }

    validateEmail(email) {
        const value = this.normalizeEmail(email);
        if (!value) return 'Enter your email address.';
        if (value.length > 254) return 'That email address is too long.';
        // pragmatic RFC-5322 subset: something@domain.tld, no spaces
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'Enter a valid email address, like name@example.com.';
        return null;
    }

    // Returns { valid, checks: {key: boolean}, label, score(0-4) }
    checkPassword(password) {
        const pw = String(password || '');
        const common = ['password', 'password1', 'password123', '12345678', '123456789', 'qwerty123', 'iloveyou', 'admin123', 'letmein1', 'welcome1'];
        const checks = {
            length: pw.length >= 8 && pw.length <= 128,
            upper: /[A-Z]/.test(pw),
            lower: /[a-z]/.test(pw),
            number: /[0-9]/.test(pw),
            special: /[^A-Za-z0-9\s]/.test(pw),
            noSpaces: !/\s/.test(pw),
            notCommon: !common.includes(pw.toLowerCase())
        };
        const valid = Object.values(checks).every(Boolean);
        const variety = [checks.upper, checks.lower, checks.number, checks.special].filter(Boolean).length;
        let score = 0;
        if (pw.length >= 8) score = variety >= 3 ? 2 : 1;
        if (pw.length >= 12 && variety >= 3) score = 3;
        if (pw.length >= 14 && variety === 4) score = 4;
        if (!valid) score = Math.min(score, 1);
        if (!pw) score = 0;
        return { valid, checks, score, label: ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score] };
    }

    /* ---------------- Error messages ---------------- */
    friendlyError(error) {
        const code = (error && error.code) || '';
        const map = {
            'auth/invalid-email': 'That email address is not valid.',
            'auth/user-disabled': 'This account has been disabled. Contact support.',
            'auth/user-not-found': 'Incorrect email or password.',
            'auth/wrong-password': 'Incorrect email or password.',
            'auth/invalid-credential': 'Incorrect email or password.',
            'auth/invalid-login-credentials': 'Incorrect email or password.',
            'auth/email-already-in-use': 'An account with this email already exists. Try logging in instead.',
            'auth/weak-password': 'Password is too weak. Use 8+ characters with upper and lower case letters, a number, and a symbol.',
            'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
            'auth/network-request-failed': 'No connection. Check your internet and try again.',
            'auth/requires-recent-login': 'For your security, please log out, log in again, and retry.',
            'auth/operation-not-allowed': 'This sign-in method is not turned on yet. The site owner needs to enable it in Firebase.',
            'auth/popup-closed-by-user': 'The Google window was closed before you finished. Try again and complete the steps.',
            'auth/cancelled-popup-request': 'Another sign-in window is already open. Close it and try again.',
            'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, or use the redirect option.',
            'auth/account-exists-with-different-credential': 'This email already has an account with a different sign-in method. Log in with your password instead.',
            'auth/user-token-expired': 'Your session ended. Log in again to continue.',
            'auth/credential-already-in-use': 'That email belongs to another account. Use a different email.',
            'auth/unauthorized-domain': 'This site is not approved for Google sign-in yet. The site owner needs to add it in Firebase.',
            'auth/expired-action-code': 'This link has expired. Request a new one.',
            'auth/invalid-action-code': 'This link is invalid or was already used.',
            'permission-denied': 'You do not have permission to do that.'
        };
        if (map[code]) return map[code];
        console.error('Unmapped auth error:', error);
        return 'Something went wrong. Please try again.';
    }

    /* ---------------- Sign up / in / out ---------------- */
    async signUp(email, password, displayName = '') {
        const cleanEmail = this.normalizeEmail(email);
        const emailProblem = this.validateEmail(cleanEmail);
        if (emailProblem) throw this._err('auth/invalid-email', emailProblem);
        const pw = this.checkPassword(password);
        if (!pw.valid) throw this._err('auth/weak-password', 'Your password does not meet all the requirements.');

        try {
            await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
            const cred = await auth.createUserWithEmailAndPassword(cleanEmail, password);
            const user = cred.user;
            const name = (displayName || cleanEmail.split('@')[0]).trim().slice(0, 40);

            try {
                await db.collection('users').doc(user.uid).set({
                    username: name,
                    email: cleanEmail,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                    testBanks: {},
                    notes: {}
                });
            } catch (dbErr) {
                // Account exists even if the profile write failed; the app re-creates it on first save.
                console.error('Profile write failed:', dbErr);
            }

            // Best effort: verification email (does not block using the app)
            user.sendEmailVerification().catch((e) => console.warn('Verification email not sent:', e));

            this.currentUser = user;
            return user;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    async signIn(email, password, remember = true) {
        const cleanEmail = this.normalizeEmail(email);
        const emailProblem = this.validateEmail(cleanEmail);
        if (emailProblem) throw this._err('auth/invalid-email', emailProblem);
        if (!password) throw this._err('auth/invalid-credential', 'Enter your password.');

        try {
            await auth.setPersistence(remember
                ? firebase.auth.Auth.Persistence.LOCAL
                : firebase.auth.Auth.Persistence.SESSION);
            const cred = await auth.signInWithEmailAndPassword(cleanEmail, password);
            this.currentUser = cred.user;
            return cred.user;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    // Always resolves the same way so the form never reveals whether an email is registered.
    async sendPasswordReset(email) {
        const cleanEmail = this.normalizeEmail(email);
        const emailProblem = this.validateEmail(cleanEmail);
        if (emailProblem) throw this._err('auth/invalid-email', emailProblem);
        try {
            await auth.sendPasswordResetEmail(cleanEmail);
        } catch (error) {
            const code = error && error.code;
            if (code === 'auth/user-not-found') return true;     // do not reveal
            throw this._wrap(error);
        }
        return true;
    }

    async signOut() {
        try {
            await auth.signOut();
            this.currentUser = null;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    /* ---------------- Google ---------------- */
    _googleProvider() {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return provider;
    }

    // Opens the Google popup. If the browser blocks it, the caller can retry with useRedirect = true.
    async signInWithGoogle(useRedirect = false) {
        try {
            await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
            if (useRedirect) {
                await auth.signInWithRedirect(this._googleProvider());
                return null;
            }
            const cred = await auth.signInWithPopup(this._googleProvider());
            await this.ensureProfile(cred.user);
            this.currentUser = cred.user;
            return cred.user;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    async finishRedirectSignIn() {
        try {
            const result = await auth.getRedirectResult();
            if (result && result.user) {
                await this.ensureProfile(result.user);
                return result.user;
            }
            return null;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    // Creates the Firestore profile the first time someone signs in with Google
    async ensureProfile(user) {
        try {
            const ref = db.collection('users').doc(user.uid);
            const snap = await ref.get();
            if (!snap.exists) {
                await ref.set({
                    username: (user.displayName || (user.email || 'user').split('@')[0]).slice(0, 40),
                    email: user.email || '',
                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                    testBanks: {},
                    notes: {}
                });
            }
        } catch (e) {
            console.warn('Profile check failed:', e);
        }
    }

    hasPasswordLogin() {
        const u = auth.currentUser;
        return !!u && u.providerData.some((p) => p.providerId === 'password');
    }

    isGoogleUser() {
        const u = auth.currentUser;
        return !!u && u.providerData.some((p) => p.providerId === 'google.com');
    }

    /* ---------------- Account management ---------------- */
    _user() {
        const u = this.currentUser || auth.currentUser;
        if (!u) throw this._err('auth/no-user', 'You are not logged in.');
        this.currentUser = u;
        return u;
    }

    async getCurrentUsername() {
        const user = this._user();
        const fallback = (user.email || 'user').split('@')[0];
        try {
            const doc = await db.collection('users').doc(user.uid).get();
            return (doc.exists && doc.data().username) || fallback;
        } catch (e) {
            return fallback;
        }
    }

    // The visible name only. The login email is not changed here.
    async updateUsername(newName) {
        const user = this._user();
        const name = String(newName || '').trim();
        if (name.length < 3) throw this._err('app/validation', 'Display name must be at least 3 characters.');
        if (name.length > 40) throw this._err('app/validation', 'Display name must be 40 characters or fewer.');
        if (!/^[\p{L}\p{N} ._-]+$/u.test(name)) throw this._err('app/validation', 'Use letters, numbers, spaces, dots, dashes, or underscores only.');
        try {
            await db.collection('users').doc(user.uid).set({
                username: name,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            return name;
        } catch (error) {
            throw this._wrap(error);
        }
    }

    async _reauth(password) {
        const user = this._user();
        if (!this.hasPasswordLogin() && this.isGoogleUser()) {
            await user.reauthenticateWithPopup(this._googleProvider());
            return user;
        }
        const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
        await user.reauthenticateWithCredential(credential);
        return user;
    }

    async changeEmail(newEmail, password) {
        const user = this._user();
        if (!this.hasPasswordLogin()) throw this._err('app/validation', 'Your email comes from Google. Change it in your Google account.');
        const clean = this.normalizeEmail(newEmail);
        const problem = this.validateEmail(clean);
        if (problem) throw this._err('app/validation', problem);
        if (clean === this.normalizeEmail(user.email)) throw this._err('app/validation', 'That is already your email.');
        if (clean.endsWith('@quizmaster.app')) throw this._err('app/validation', 'Use a real email you can open, like a Gmail address.');
        try {
            await this._reauth(password);
            await user.verifyBeforeUpdateEmail(clean);
            return clean;
        } catch (error) {
            if (error && (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential')) {
                throw this._err(error.code, 'Wrong password. Enter your current password.');
            }
            throw this._wrap(error);
        }
    }

    async updatePassword(currentPassword, newPassword) {
        const user = this._user();
        const check = this.checkPassword(newPassword);
        if (!check.valid) throw this._err('auth/weak-password', 'Your new password does not meet all the requirements.');
        if (currentPassword === newPassword) throw this._err('app/validation', 'Your new password must be different from the current one.');
        try {
            await this._reauth(currentPassword);
            await user.updatePassword(newPassword);
            return true;
        } catch (error) {
            if (error && (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential')) {
                throw this._err(error.code, 'Your current password is incorrect.');
            }
            throw this._wrap(error);
        }
    }

    async deleteAccount(password) {
        try {
            const user = await this._reauth(password);
            const uid = user.uid;

            // 1) saved quizzes (sub-collection is NOT removed automatically with the parent doc)
            const saved = await db.collection('users').doc(uid).collection('savedQuizzes').get();
            // 2) anything this user shared
            const sharedBanks = await db.collection('sharedBanks').where('createdBy', '==', uid).get();
            const sharedNotes = await db.collection('sharedNotes').where('createdBy', '==', uid).get();

            const batch = db.batch();
            saved.forEach((d) => batch.delete(d.ref));
            sharedBanks.forEach((d) => batch.delete(d.ref));
            sharedNotes.forEach((d) => batch.delete(d.ref));
            batch.delete(db.collection('users').doc(uid));
            await batch.commit();

            await user.delete();
            this.currentUser = null;
            return true;
        } catch (error) {
            if (error && (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential')) {
                throw this._err(error.code, 'Incorrect password.');
            }
            throw this._wrap(error);
        }
    }

    getCurrentUserId() { return auth.currentUser ? auth.currentUser.uid : null; }
    isLoggedIn() { return auth.currentUser !== null; }

    /* ---------------- internals ---------------- */
    _err(code, message) {
        const e = new Error(message);
        e.code = code;
        return e;
    }
    _wrap(error) {
        if (error && error.userMessage) return error;
        const e = new Error(error && error.code && (error.code.startsWith('app/') || error.code === 'auth/no-user') ? error.message : this.friendlyError(error));
        e.code = error && error.code;
        e.userMessage = true;
        return e;
    }
}

const authManager = new AuthManager();

// js/database-manager.js
// All Firestore reads/writes used by the app.
class DatabaseManager {
    constructor() {
        this.userId = null;
    }

    setUser(userId) {
        this.userId = userId;
    }

    // Online: wait for the server. Offline: Firestore keeps the write and sends it when the connection returns.
    async _commit(promise) {
        if (!navigator.onLine) {
            promise.catch((e) => console.warn('Queued write failed:', e));
            return { success: true, queued: true };
        }
        await promise;
        return { success: true };
    }

    _requireUser() {
        if (!this.userId) throw new Error('User not logged in');
        return this.userId;
    }

    _userDoc() {
        return db.collection('users').doc(this._requireUser());
    }

    /* ---------------- Test banks ---------------- */
    // set(..., {merge:true}) also works if the profile document was never created
    async saveTestBanks(testBanks) {
        return this._commit(this._userDoc().set({
            testBanks: testBanks,
            lastModified: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }));
    }

    async loadTestBanks() {
        const doc = await this._userDoc().get();
        return doc.exists ? (doc.data().testBanks || {}) : {};
    }

    /* ---------------- Notes ---------------- */
    async saveNotes(notes) {
        return this._commit(this._userDoc().set({
            notes: notes,
            lastModified: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }));
    }

    async loadNotes() {
        const doc = await this._userDoc().get();
        return doc.exists ? (doc.data().notes || {}) : {};
    }

    /* ---------------- Sharing ---------------- */
    // Share codes act like passwords for the shared item, so they must be unguessable.
    generateShareCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        const bytes = new Uint32Array(32);
        crypto.getRandomValues(bytes);
        let code = '';
        for (let i = 0; i < 32; i++) code += chars.charAt(bytes[i] % chars.length);
        return code;
    }

    async createShareCode(bankKey, bankData, type = 'testbank') {
        const uid = this._requireUser();
        const shareCode = this.generateShareCode();
        const collection = type === 'note' ? 'sharedNotes' : 'sharedBanks';

        await db.collection(collection).doc(shareCode).set({
            bankKey: bankKey,
            bankData: bankData,
            createdBy: uid,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            expiresAt: firebase.firestore.Timestamp.fromDate(new Date(Date.now() + 60 * 60 * 1000)) // 1 hour
        });
        return shareCode;
    }

    async importFromShareCode(shareCode, type = 'testbank') {
        this._requireUser();
        const isNoteCode = /^QM-NOTE-/.test(shareCode);
        if ((type === 'note') !== isNoteCode && /^QM-/.test(shareCode)) {
            throw new Error(type === 'note' ? 'That link is for a test bank. Use Import in the Manage tab instead.' : 'That link is for a note. Use Import in the Notes tab instead.');
        }
        const cleanCode = shareCode.trim().replace(/^QM-(NOTE-)?/, '');
        if (!/^[A-Za-z0-9]{32}$/.test(cleanCode)) throw new Error('That link looks incomplete. Copy the whole link again and paste it.');

        const collection = type === 'note' ? 'sharedNotes' : 'sharedBanks';
        const shareDoc = await db.collection(collection).doc(cleanCode).get();
        if (!shareDoc.exists) throw new Error('That link is invalid or has expired. Ask the sender for a new one.');

        const data = shareDoc.data();
        if (data.expiresAt && data.expiresAt.toDate() < new Date()) throw new Error('This link expired. Share links last 1 hour. Ask the sender for a new one.');
        return { bankKey: data.bankKey, bankData: data.bankData };
    }

    /* ---------------- Saved quizzes (continue later) ---------------- */
    // Firestore document IDs cannot contain "/" and cannot be "." / ".." / start with "__"
    sanitizeBankKey(bankKey) {
        let key = String(bankKey).replace(/[\/\\\.]/g, '_');
        if (key.startsWith('__')) key = 'bank' + key;
        return key || 'bank';
    }

    async saveQuizProgress(bankKey, quizState) {
        const uid = this._requireUser();
        const sanitizedKey = this.sanitizeBankKey(bankKey);
        await db.collection('users').doc(uid).collection('savedQuizzes').doc(sanitizedKey).set({
            bankKey: bankKey,
            sanitizedKey: sanitizedKey,
            currentIndex: quizState.currentIndex,
            answers: quizState.answers,
            // the exact questions (order + shuffled options) of this attempt, so resuming matches the saved answers
            questions: quizState.questions || null,
            startTime: quizState.startTime,
            immediateMode: quizState.immediateMode,
            savedAt: firebase.firestore.FieldValue.serverTimestamp(),
            totalQuestions: quizState.totalQuestions
        });
        return { success: true };
    }

    async loadQuizProgress(bankKey) {
        const uid = this._requireUser();
        const doc = await db.collection('users').doc(uid).collection('savedQuizzes').doc(this.sanitizeBankKey(bankKey)).get();
        return doc.exists ? doc.data() : null;
    }

    async deleteQuizProgress(bankKey) {
        const uid = this._requireUser();
        await db.collection('users').doc(uid).collection('savedQuizzes').doc(this.sanitizeBankKey(bankKey)).delete();
        return { success: true };
    }

    async getAllSavedQuizzes() {
        const uid = this._requireUser();
        const snapshot = await db.collection('users').doc(uid).collection('savedQuizzes').get();
        const result = {};
        snapshot.forEach((doc) => { result[doc.id] = doc.data(); });
        return result;
    }
}

const dbManager = new DatabaseManager();

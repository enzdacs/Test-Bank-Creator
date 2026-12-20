// js/firebase-config.js
// Firebase web config. These values identify your project; they are NOT secrets.
// Your data is protected by Firebase Authentication + Firestore Security Rules (see firestore.rules).
const firebaseConfig = {
    apiKey: "AIzaSyB_uoLwQrYDDvkSKEGZHJXB2aPa3HyAPOA",
    authDomain: "quizmaster-87a18.firebaseapp.com",
    projectId: "quizmaster-87a18",
    storageBucket: "quizmaster-87a18.firebasestorage.app",
    messagingSenderId: "452265040552",
    appId: "1:452265040552:web:dcabc0038e1a6af846009d"
};

firebase.initializeApp(firebaseConfig);

// Shared handles used by auth-manager.js, database-manager.js and the pages
const auth = firebase.auth();
const db = firebase.firestore();

// Keep a local copy of cloud data so the app can show it (and queue edits) while offline
if (typeof db.enablePersistence === 'function') db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
    // 'failed-precondition' = several tabs in an old browser, 'unimplemented' = browser lacks support
    console.info('Offline cache not enabled:', err && err.code);
});

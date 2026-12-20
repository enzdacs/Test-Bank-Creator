# QuizMaster v2.1 (PWA)

Landing page, then login or guest, then the app. Night theme only.

## Structure
```
public/                  the only folder Netlify publishes
  index.html             landing page (animated)
  login.html             log in, sign up, Google, forgot password, guest
  app.html               the app
  manifest.webmanifest   sw.js   (PWA)
  css/  theme.css · landing.css · auth.css · app.css
  js/   ui.js · firebase-config.js · auth-manager.js · database-manager.js · login.js · app.js · landing.js
  assets/icons/
netlify/functions/generate-questions.js   Gemini proxy (key stays on the server)
netlify.toml · firestore.rules · .env.example · .gitignore · package.json
```

## What is new in this update
- **Email change for every account, including old `@quizmaster.app` ones.** Manage Account > Profile > enter a real email (for example Gmail) > Change email. We send a confirmation link to the new address. The email changes after you open it. Google accounts keep their Google email.
- **Log in with Google** on the login and sign-up tabs (popup, with automatic redirect if the popup is blocked).
- Removed the "does not contain your email name" password rule.
- **Manage Account** spacing rebuilt (sections, labels, hints, buttons).
- **Landing page motion**: live sample quiz, drifting symbols, animated illustration per feature, scroll reveal. Motion is turned off for users who prefer reduced motion.
- **States, used the same way everywhere**
  - Loading: skeletons that match the content (banks, notes, analytics, AI result, first page load).
  - Empty: says why it is empty and offers one next step button.
  - Error: what went wrong, whose side, how to fix (toasts, inline blocks with Try again).
  - Offline: banner explains what still works; last content stays on screen; edits sync when back online.
  - Permission: Google pop-up blocked, copy blocked, login needed to share/import, permission denied. Each explains why and offers a way back.
  - Session expired: dialog with reassurance that data is safe and will update after login.
  - Validation: inline, under the exact field, with how to fix. Question imports name the exact question that needs fixing.
  - Success: says what happened and what to do next (some include a next-step button).
- Wording is short and consistent. No em dashes anywhere.

## One-time setup
1. **Firebase Console**
   - Authentication > Sign-in method: enable **Email/Password** and **Google** (choose a support email).
   - Authentication > Settings > Authorized domains: add your Netlify and custom domains.
   - Authentication > Settings > Password policy: require 8+ chars, upper, lower, number, symbol.
   - Authentication > Templates: set the sender name; edit "Email address change" and "Verify email" text if you like.
   - Firestore > Rules: paste `firestore.rules` and publish.
2. **Netlify** > Environment variables: `GEMINI_API_KEY` (required). Optional: `ALLOWED_ORIGINS`, `REQUIRE_LOGIN_FOR_AI=true` with `FIREBASE_API_KEY`.
3. Delete the old TinyMCE key in its dashboard (no longer used). Remove `.vs/` from GitHub: `git rm -r --cached .vs`.
4. Deploy, then hard refresh once so the new service worker (cache `qm-v2`) takes over.

## Exposed keys and endpoints (excluding Firebase)
- No other API keys are in the published code.
- Gemini key: only in the Netlify variable. The browser never sees it.
- Public by design: `/.netlify/functions/generate-questions` (now checks origin, validates input, builds prompts on the server, optional login requirement) and pinned CDN scripts (Firebase, TinyMCE, DOMPurify, jsPDF, html2pdf).
- Set a spending cap or quota alert on the Gemini key in Google AI Studio.

## What to test
- **Email change**: legacy account > Profile > new Gmail > password > check the Gmail inbox > open link > log in with the new email. Wrong password shows an error. Existing email shows an inline error.
- **Google**: sign up with Google, log out, log in again. Block pop-ups to see the redirect fallback. Google users see no password form and no email edit.
- **Loading**: throttle the network in DevTools, reload the app, watch the skeletons.
- **Empty**: new account or guest with no data: check Manage, Quiz, Study, Notes, Analytics.
- **Errors**: turn the network off and try AI, share, import. Each says what to do.
- **Offline**: install the app, go offline, reopen it. Banner shows; banks and notes still open; edits sync after reconnect.
- **Session expired**: log in on two devices, change the password on one, use the other.
- **Validation**: save a bank with no title, with a question that has 3 options, with no `*`.
- **Success**: save a bank (Study now button), export, copy a share link, change password.
- **Landing**: scroll the whole page; check reduced-motion (OS setting) and phone width.

## Known limits
- Offline edits use last-write-wins. If you edit on two devices while offline, the later sync wins.
- Guest data is not merged into an account after sign-up.
- Banks, notes, and attempts live in one Firestore document per user (1 MB limit).
- Old `@quizmaster.app` accounts cannot receive emails until they add a real email.

# 📚 QuizMaster

**Turn your own questions into quizzes, flashcards, and scores.**

QuizMaster is a free study web app. Paste your questions into test banks, review them as flashcards, take timed or untimed quizzes, keep notes, and track how your scores change. It works in any modern browser and can be installed on your phone or computer like an app.

> **Try it:** `https://your-site.netlify.app` *(replace with the live link)*

---

## Contents

- [What you can do](#what-you-can-do)
- [How it works](#how-it-works)
- [How to use it](#how-to-use-it)
- [Install it as an app](#install-it-as-an-app)
- [Get the code](#get-the-code)
- [Run it yourself](#run-it-yourself)
- [Project structure](#project-structure)
- [Tech stack](#tech-stack)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)
- [Credits](#credits)

---

## What you can do

| Tab | What it does |
|---|---|
| **Manage** | Create test banks by pasting questions. View, search, edit, and delete questions. Export to JSON or PDF, import from JSON, or share a bank by link. |
| **AI Generate** | Draft questions from a topic or an uploaded file (PDF, JPG, PNG, TXT). Choose the number, length, and difficulty. Review before adding. |
| **Study** | Flip through flashcards. Move with Previous and Next, or swipe on a phone. Shuffle any time. |
| **Quiz** | Pick how many questions. Shuffle questions and answers. Show answers right away or at the end. Add a timer. Save a quiz and continue later. Review every answer when you finish. |
| **Notes** | Write rich-text notes. Import PDFs. Export as PDF, DOCX, TXT, or HTML. Share by link. |
| **Analytics** | See totals, averages, best and worst scores, a bar chart, a score pie chart, and a table. |

### Account or guest?

| | With an account | As a guest |
|---|---|---|
| Sign in with | Email and password, or Google | Nothing needed |
| Where data lives | Online, on all your devices | This browser only |
| Share links | Yes (expire after 1 hour) | No |
| Works offline | Yes, edits sync later | Yes |

---

## How it works

```mermaid
flowchart LR
    A[Landing page] --> B[Log in or sign up]
    A --> G[Continue as guest]
    B --> C[App]
    G --> C
    C --> D[Manage<br/>test banks]
    D --> E[Study<br/>flashcards]
    D --> F[Quiz]
    F --> H[Analytics]
    C --> N[Notes]
```

---

## How to use it

### 1. Open the app
Select **Get started**, then log in, sign up, or choose **Continue as guest**.

### 2. Create a test bank
Go to **Manage**, type a title, and paste your questions in this format:

```text
Q1: Which layer of the OSI model routes packets?
A. Data Link layer
B. Transport layer
*C. Network layer
D. Session layer

Q2: Pick all prime numbers.
*A. 2
B. 4
*C. 5
D. 9
```

**Format rules**

| Rule | Example |
|---|---|
| Start each question with a number and colon | `Q1:` |
| Use exactly 4 options | `A.` `B.` `C.` `D.` |
| Put `*` before each correct answer | `*C. Network layer` |
| More than one `*` makes a multiple-answer question | `*A.` and `*C.` |
| Leave one blank line between questions | |

If a question cannot be read, the app tells you which one and how to fix it.

No questions yet? Select **AI Generate** and describe a topic or upload a file.

### 3. Study, quiz, review

1. **Study:** open the **Study** tab, choose a bank, and flip cards.
2. **Quiz:** open the **Quiz** tab, choose a bank, set your options, and select **Start Quiz**. Use **Save Quiz** to continue later.
3. **Analytics:** open **Analytics** to see how you are doing.

---

## Install it as an app

QuizMaster is a Progressive Web App (PWA). No app store needed.

| Device | Steps |
|---|---|
| **Windows (Chrome or Edge)** | Open the site, then select the install icon in the address bar, or **⋮ > Install QuizMaster**. |
| **Mac (Chrome or Edge)** | Same as Windows. In Safari: **File > Add to Dock**. |
| **Android (Chrome)** | Open the site, tap **⋮ > Install app** (or **Add to Home screen**). |
| **Huawei (Huawei Browser)** | Open the site, tap **⋮ > Add to home screen**. |
| **iPhone or iPad (Safari)** | Open the site, tap **Share > Add to Home Screen**. |

---

## Get the code

Pick the option that matches your device.

### Computer (Windows, Mac, Linux)

**Option A: Download ZIP (easiest)**

1. Open the repository page on GitHub.
2. Select the green **Code** button, then **Download ZIP**.
3. Unzip the file.

**Option B: Clone with Git**

1. Install [Git](https://git-scm.com/downloads).
2. Open **Command Prompt** or **PowerShell** (Windows), or **Terminal** (Mac), and run:

```bash
git clone https://github.com/YOUR-USERNAME/YOUR-REPO.git
cd YOUR-REPO
```

### Phone or tablet

You do not need the code to *use* QuizMaster on a phone. Just open the live site and [install it](#install-it-as-an-app). To get the code on a phone:

| Device | Download ZIP | Clone with Git |
|---|---|---|
| **Android** | In Chrome, open the repo, tap **⋮ > Desktop site**, then **Code > Download ZIP**. Open the file in **Files**. | Install **Termux** from F-Droid. Run `pkg install git`, then `git clone <repo-url>`. |
| **Huawei** | Same as Android using Huawei Browser. Open the file in **Files**. | Install **Termux** (APK from F-Droid or its GitHub releases, since Google Play may be missing). |
| **iPhone / iPad** | In Safari, open the repo, tap **aA > Request Desktop Website**, then **Code > Download ZIP**. Open it in **Files**. | Install **Working Copy** (App Store) and clone the repo URL. |

> Running the app locally on a phone is not practical. Use a computer for development.

---

## Run it yourself

You need your own free **Firebase** project (login and data). The **AI** feature also needs a **Gemini API key**, kept safe on the server.

### 1. Quick local preview (no AI)

```bash
cd YOUR-REPO
npx serve public
```

No Node? Use Python instead:

```bash
python -m http.server 8000 --directory public
```

Then open `http://localhost:3000` (serve) or `http://localhost:8000` (Python).

### 2. Use your own Firebase

1. Create a project at the [Firebase console](https://console.firebase.google.com/).
2. **Authentication > Sign-in method:** turn on **Email/Password** and **Google**.
3. **Firestore Database:** create a database, then paste `firestore.rules` into **Rules** and publish.
4. **Project settings > Your apps > Web:** copy the config into `public/js/firebase-config.js`.
5. **Authentication > Settings > Authorized domains:** add your site's domain.

### 3. Deploy to Netlify (with AI)

1. Push your copy to GitHub.
2. In [Netlify](https://www.netlify.com/), choose **Add new site > Import from Git**.
3. The settings are already in `netlify.toml` (publish folder `public`, functions folder `netlify/functions`).
4. In **Site configuration > Environment variables**, add:

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes, for AI | Your Google Gemini key. Never put it in the code. |
| `ALLOWED_ORIGINS` | No | Extra allowed site URLs, comma separated. |
| `REQUIRE_LOGIN_FOR_AI` | No | Set `true` so only logged-in users can use AI. |
| `FIREBASE_API_KEY` | Only with the line above | Your Firebase web API key. |

To test AI locally, install the [Netlify CLI](https://docs.netlify.com/cli/get-started/), copy `.env.example` to `.env`, add your key, and run `netlify dev`.

---

## Project structure

```text
public/                    Website files (this is what gets published)
  index.html               Landing page
  login.html               Log in, sign up, Google, guest
  app.html                 The app
  manifest.webmanifest     Install info (PWA)
  sw.js                    Offline support (service worker)
  css/                     theme, landing, auth, app styles
  js/                      app logic, auth, database, UI helpers
  assets/icons/            App icons
netlify/functions/
  generate-questions.js    Server-side AI request (keeps the key private)
firestore.rules            Database security rules
netlify.toml               Deploy settings and security headers
.env.example               Names of the environment variables
```

---

## Tech stack

| Part | Technology |
|---|---|
| Front end | HTML, CSS, JavaScript (no build step) |
| Login and data | Firebase Authentication and Cloud Firestore |
| AI questions | Google Gemini through a Netlify Function |
| Notes editor | TinyMCE (open-source build) |
| Exports | jsPDF, html2pdf.js |
| Safe HTML | DOMPurify |
| Hosting | Netlify |
| Install and offline | PWA (manifest and service worker) |

---

## Privacy and security

- Your data is stored under your account. Database rules let each person read and write only their own data.
- Guest data never leaves your browser.
- Passwords need 8+ characters with upper and lower case letters, a number, and a symbol.
- Share links use long random codes and expire after 1 hour.
- The Gemini key stays on the server and is never sent to your browser.
- Imported and shared content is cleaned before it is shown.

---

## Troubleshooting

| Problem | Try this |
|---|---|
| "You are offline" banner | Check your internet. Saved content still works, and edits sync when you reconnect. |
| Google pop-up does not open | Allow pop-ups for the site. The app also tries a redirect automatically. |
| A question was skipped | Check it has a number (`Q1:`), exactly 4 options, and a `*` on the correct one. |
| "You were logged out" | Your data is safe. Log in again to continue. |
| Page looks old after an update | Hard refresh (Ctrl+Shift+R), or close and reopen the installed app. |
| AI says it is busy | Wait a minute and try again. |

---

## Credits

© 2025 Lorenzo Gabriel D. Dacanay. All rights reserved.

Questions or bugs? Open an **Issue** on this repository.

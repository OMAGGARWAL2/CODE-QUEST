# CODE-QUEST

CodeQuest is a web and desktop platform for coding education — a student/teacher/recruiter ecosystem for DSA problems, courses, coding-round tests, batches, group chat, notifications, and job postings. The existing pages still use `localStorage`; a separate Express/Supabase API foundation is available for gradual cloud migration.

## Project Structure

- `html/` — top-level CodeQuest pages. The local server keeps existing top-level page URLs working.
- `images/` — shared image assets. The local server serves moved images at their existing URLs.
- `backend/` — Express API app, routes, middleware, and Supabase client configuration.
- `supabase/migrations/` — cloud database schema and row-level security policies.
- `EXAMPAD/css/` and `EXAMPAD/pages/css/` — stylesheets for the EXAMPAD subproject.
- `android/` — Android app and its standalone WebView assets.
- Root-level scripts/configuration remain in place because build and desktop entry points reference them by their existing paths.

## 🧭 The Ecosystem

### 🔐 Accounts & Portals
| Page | What it does |
|---|---|
| `html/firstpage.html` | Main login / signup — routes you to the right portal by role |
| `html/loginforcomp.html` | Company / official registration (goes through admin approval) |
| `html/ONLALP.html` | Admin panel to approve official & recruiter accounts |
| `html/studentindex.html` | Student dashboard — tests, courses, DSA problems, chat, notifications |
| `html/teacherindex.html` | Teacher dashboard — rounds, courses, DSA problems, batches, chat |
| `html/recruiterindex.html` | Recruiter portal — post notifications, manage job postings & applications |

### 🛠 Creation Tools
| Page | What it does |
|---|---|
| `html/interview-maker.html` | Full coding-round / interview test builder (steps 1–5, publish with audience scoping) |
| `html/CQCmaker.html` | Course builder — modules, assignments, library |
| `html/createDSA.html` | DSA problem authoring — statement, examples, hidden test cases, code skeletons (Ace editor), send-to-chat |
| `html/CQmcqmaker.html` | MCQ question maker |
| `html/exceluploadcode.html` | Bulk question import from Excel |
| `html/createBatch.html` | Batch manager — add students by range (roll numbers auto-fill), bulk paste, shared password |
| `html/createpost.html` | Post a recruiter notification (with PDF / document attachments) |
| `html/createjob.html` | Build a job posting with a custom registration form, fees & QR, qualifications |

### 🎯 Attempt & Consume
| Page | What it does |
|---|---|
| `html/CodeQuestattempt.html` | The coding test / problem attempt experience (Ace editor, Consolas theme, console drawer) |
| `html/interound-attempt.html` | Interview-round attempt flow |
| `html/course-player.html` | Course viewer / player |
| `html/CodeQuestProgress.html` | Progress & submission analytics |
| `html/recPosts.html` | Notification timeline for students & teachers (ERP-style) |
| `html/openjobposting.html` | Browse jobs, apply via the dynamic form, review applications |
| `html/interview-makerforrecruiter.html` | Selection-test builder wrapper for recruiters (registered-candidates-only publish) |
| `html/createchat.html` | WhatsApp-style group chat — attachments, wallpapers, reminders, admin controls |

## 📦 Data Layer
Existing pages store their data in `localStorage` under `CodeQuest_*` and `TESTPAD_*` keys:

- `CodeQuest_active_session` — current logged-in user
- `CodeQuest_teacher_tests` / `CodeQuest_teacher_courses` — published content
- `CodeQuest_dsa_problems` — problem bank (incl. hidden test cases)
- `CodeQuest_batches` — batches & student credentials
- `CodeQuest_chat_groups` / `CodeQuest_chat_messages` — chat
- `CodeQuest_recruiter_posts` / `CodeQuest_job_postings` / `CodeQuest_job_applications` — recruiter flow

Content published with **audience scoping**: `universal` (everyone), `batch` (linked batch members only), or `registered` (job applicants only) — enforced on the student dashboard.

## 🚀 Run It
Simply start the local development app server:

```bash
npm start
```

Or run `node server.js`. The server automatically:
- Launches your default browser to `http://localhost:3000/`
- Activates live-reloading (edits to files immediately refresh connected tabs)
- Smart-routes sessions to Student/Teacher/Recruiter portals or the Login page

> ⚠️ Existing client-side data is not shared across users or devices. The API foundation below is the first step toward shared cloud data; feature-by-feature migration is still required.

## 📱 CodeQuest Mobile Platform (Android & Mobile Web)

CodeQuest now includes a complete mobile app architecture:
- **`App.jsx`**: Full-featured React mobile app covering Student, Faculty, Recruiter, and University Admin workflows.
- **`html/mobile.html`**: Touch-optimized container with a desktop phone simulator frame, responsive edge-to-edge mobile mode, and offline asset fallback.
- **`app.bundle.js`**: Precompiled standalone bundle generated via `npm run bundle:mobile` for instant offline execution without runtime Babel compilation.
- **`android/`**: Android Studio project (`com.codequest.app`) loading `file:///android_asset/mobile.html` with camera/audio WebChrome permissions for WebView.

### Mobile Features Included:
1. **Multi-Role Switcher & 1-Tap Login**: Student, Faculty, Recruiter, and University Hub.
2. **Coding Arena & Mobile Solver**: Full problem catalog, multi-language support (Java, C++, Python, JavaScript, Rust), mobile quick-symbol keyboard accessory bar (`{`, `}`, `(`, `)`, `;`, `[`, `]`, `"`, `tab`), in-browser testcase runner, and XP submission tracker.
3. **Course Video Player**: Interactive lecture player, timeline scrubber, curriculum checklist, lecture notes, and quick knowledge quizzes.
4. **Campus Drives & Job Board**: Interactive job cards, comprehensive `JobDetailView`, eligibility check, selection timeline, and 1-tap easy application.
5. **Community Chat**: Multi-channel discussions (`#general-dsa`, `#placement-2026`, `#interview-prep`, `#doubts-and-bugs`), auto-replies, and code snippet sharing.
6. **Student Talent Profile**: Verified campus digital ID card, endorsed skill tags (with add/delete), projects showcase, and verified resume PDF export.
7. **Progress Analytics & Leaderboards**: Easy/Medium/Hard breakdown bars, accuracy metrics, and Chitkara CSE batch leaderboard.
8. **Faculty & Recruiter Portals**: Author DSA problems, post new job drives, and screen campus candidates with CodeQuest scores.
9. **Desktop-Only Proctored Gate**: Clear desktop webcam/fullscreen requirement for proctored rounds with live laptop QR code scanner and instant link copy.

### Run & Bundle Mobile App:
```bash
# Preview Mobile App in Browser
http://localhost:3000/mobile.html

# Re-bundle App.jsx into standalone offline assets:
npm run bundle:mobile
```

## 🎨 Design System
- **Fonts:** Hind (body), Mulish (headings), JetBrains Mono / Consolas (code)
- **Teacher / recruiter accent:** `#D92D20`
- **Chat accent:** `#075E54`
- **Card style:** simple lesson-module cards with square orange progress bars

## Backend API and Cloud Database

The API is separated from the existing static/Electron server in `backend/`:

```text
backend/
  config/       Supabase client configuration
  middleware/   Authentication, async route handling, and error handling
  routes/       API endpoints
  app.js        Express middleware and route registration
  server.js     API process entry point
supabase/
  migrations/   SQL schema and row-level security policies
```

Supabase Auth now handles email/password signup, sign-in, session refresh, logout, and password recovery through the Express API. The migrations create private profiles; new users have the `student` role by default, while teacher/recruiter selections are recorded as role requests and do not grant privileges. The API uses the signed-in user's access token and database row-level security; it does not use a service-role key.

The profile endpoints are `GET /api/profile` and `PUT /api/profile`. API auth endpoints are under `/api/auth` (`signup`, `login`, `google`, `refresh`, `me`, `logout`, `password-reset`, and `password`). Enable Google as an OAuth provider in Supabase Auth if you want the Google button to work.

To configure the hosted database:

1. Create a Supabase project and enable the authentication providers you want.
2. Copy `.env.example` to `.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` from the project settings. Keep `.env` private.
3. Run `20261211000000_create_profiles.sql` once, then `20261211200500_add_cloud_auth_profiles.sql`, then `20261211210000_create_cloud_records.sql`. If earlier migrations were already applied, run only the later migration files that have not yet been applied; the initial migration is not designed to be re-created.
4. Start the API with `npm run api`. It listens on port `4000` by default; set `CLIENT_ORIGINS` to the allowed frontend origins when deploying.
5. In Supabase Auth settings, enable email/password and allow the app origin plus its `/firstpage.html` redirect URL. Cloud signup currently requires an email address; enrollment IDs alone cannot sign in.

For a deployed frontend with a separately hosted API, set the `content` value of the `codequest-api-base` meta tag in `html/firstpage.html` and `html/index.html` to the deployed API base URL ending in `/api`, and include the frontend origin in `CLIENT_ORIGINS`.

The authenticated record API is under `/api/records/:collection` and supports course, progress, batch, exam, interview, chat, resume, university, job posting, and application records. Record ownership is enforced by RLS. Only universal courses, universities, and job postings are readable by all signed-in users; exams, interviews, chat, resumes, batches, and personal records stay owner-private until assignment/membership rules are implemented.

Existing browser accounts and feature data are not imported automatically, and the HTML pages have not yet been rewired to this record API. Their current feature data still uses `localStorage`; each feature still needs an integration and an import step. Elevated teacher/recruiter roles require administrator approval; the approval UI is not implemented yet.

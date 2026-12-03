# Reference screen audit

**Source:** `WT_Project_reference_photos.zip`, containing 17 PNG screenshots at 1920×1080. Screens 1 and 3 are identical, so there are 16 unique screens.

All reference screens show the **student** experience of an existing LMS. No faculty, evaluator or administrator screens were provided, so those portals were designed from the written requirements.

The screenshots contain a real student's name, email, phone number and roll number. **None of that data is used anywhere in EduOrbit.** All seed data is fictional. The original product's name and logo are not used.

## Inventory

| # | Reference screen | User | Purpose and key elements | EduOrbit equivalent |
|---|---|---|---|---|
| 1, 3 | My Profile | Student | Name, photo upload, contact number, email (read-only note), registration number (locked), roll number, program / standard / division drop-downs, Save. Tabs: Profile, Skill, Transactions, Certificates, Settings. | `/profile` (personal details editable; academic record read-only, maintained by the college) and `/profile/security` (password, sessions). Certificates are at `/student/certificates`. |
| 2 | Sign in | All | Logo panel and form: username, password with show/hide, Forgot password, "press Ctrl+Shift+R" cache note | `/login` (email, registration number or employee ID), `/forgot-password`, `/reset-password` |
| 4 | Training video tutorials, plus avatar menu | Student | Embedded tutorial videos. Menu: User Profile, Change Password, Logout, Resume Building, external login | `/help` (FAQ) and the account menu (Profile, Password & sessions, Help, Sign out) |
| 5 | My Calendar | Student | Month grid, New Event, Today, previous/next, Month view, assignment deadlines | `/calendar`: month and agenda views, type filters, personal reminders, deadlines, tests, sessions, holidays |
| 6 | Course Progress | Student | Table: course, video, material, assignment, webinar and quiz counts (done/total), total, progress %, search, pagination | `/student/progress`: only required items count, empty columns are hidden, meters plus orbit ring |
| 7 | Course → Certificate | Student | Progress by content type; "complete 100% to generate" | `/courses/[id]/certificate`: configurable completion and score thresholds, PDF and verification link |
| 8 | Course → Review | Student | 1–5 stars, title, description, Save review | `/courses/[id]/reviews`: editable review, aggregate shown after 3 reviews, staff moderation |
| 9 | Course → Announcements | Student | Notices list / empty state | `/courses/[id]/announcements` and `/announcements` |
| 10 | Assignment / Subjective | Student | Question number, unit, due date, marks, file-size/type note, file **or** text answer, uploaded file link, edit | `/assignments/[id]`: file **and/or** text, drafts, receipt, attempt history, published result with rubric |
| 11 | Course → Lecture & Webinar | Student | Course selector; table: course, title, type, date, time, attended, link, video | `/courses/[id]/sessions`: join link, recording, attendance |
| 12 | Course → Course Materials | Student | Materials for a unit: view, download, "Check to complete" | Material rows on `/courses/[id]/content`: preview, download (if allowed), Mark complete |
| 13–15 | Course → Course Content | Student | Unit accordion with counts (video, material, link, quiz, assignment) | `/courses/[id]/content`: unit accordion with counts, per-unit completion, release locks; staff editing and reordering |
| 16 | Course → Overview | Student | Image, title, progress bar, description, lessons, useful links | `/courses/[id]`: description, outcomes, prerequisites, progress by activity, details, teaching team, useful links |
| 17 | My Courses | Student | Join course by class code, new features, upcoming events, active courses with filter, search and cards | `/student/courses` (join code, filters, search, cards with progress) and `/student/dashboard` |
| sidebar | Navigation | Student | My Courses, Courses Catalog, Progress, Discussion Forum, My Calendar, Job, Surveys | Role-based sidebar. Jobs and Surveys are **not built yet** (see `progress.md`). |

## Course tabs in the reference

Overview · Course Contents · Lecture & Webinar · Test/Quiz · Assignment · Announcements · Discussion Forum · Review · Certificate

All nine exist in EduOrbit. Staff also get: Students, Gradebook, Internal marks, Reports, Settings.

## Problems found in the reference, and what EduOrbit does instead

| Issue in reference | EduOrbit |
|---|---|
| Breadcrumb shows "undefined / Course Material" | Breadcrumbs come from loaded data. Nothing renders until the data is available. |
| Typos: "Leacture", "Decription", "Calender" | Copy reviewed |
| File-type note cut off mid-word ("File only in j…") | Accepted types, size and file count are shown in full beside the upload area |
| "500000KB" upload limit | Per-assignment limits (default 10 MB). Files are checked on the server by extension and by content. |
| File **or** text only | File and/or text, plus question sets |
| Users told to "press Ctrl+Shift+R" and use manual reload buttons | Proper loading, error and retry states. Data refreshes after every action. |
| Nine course tabs overflow off-screen | Tabs wrap on desktop and become a drop-down on phones |
| 0/0 columns in the progress table | Content types a course doesn't use are hidden. A course with nothing required shows "—", not 0%. |
| Certificate requires 100% | Threshold is configurable per course |
| Registration number shows a placeholder and can't be edited | Academic fields shown read-only, sourced from college records |
| Status shown by colour only | Every status has text, and icons where useful |

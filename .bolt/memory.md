# Project memory

## Product intent & audience

- SmartAttend AI Frontend: professional student attendance management app.
- Audiences: admins (manage students/attendance, own data) and students (view only their own attendance).
- Core surfaces: admin portal, student portal, attendance kiosk using native laptop webcam.
- Strict zero-fake-data policy: UI shows real records or honest empty states, never invented/sample data.
- Designed to connect with a local FastAPI backend (see open questions).

## Brand personality & voice

- Professional, production-grade, trustworthy; not cookie-cutter.
- Honest/transparent tone: panels communicate "no data yet" rather than pretending.

## Visual design & UX direction

- Stack: JSX + Tailwind + shadcn/ui + React hooks + lucide-react (see `.bolt/prompt`).
- Aesthetic: polished, production-worthy admin experience.
- Auth UX: single login screen with Admin/Student access toggle; supports sign-in and account creation; session persists; explicit sign-out.
- Role-based routing: authenticated profile role drives redirect to admin or student portal.
- Protected routes: admin pages blocked unless authenticated as admin; student pages blocked unless authenticated as student.
- Panel pattern: dashboard panels render real data with empty states until records exist.
- Student dashboard: private profile + attendance history views; empty states when no attendance recorded.
- Prefer shadcn/ui components and lucide-react icons; avoid extra UI/theme packages.

## Decisions, constraints & rationale

- Implemented auth + DB via Supabase (email/password) as the immediate "small database" solution.
- Protected DB foundation:
  - Tables: admin profiles, students, attendance records.
  - Admin-owned records via ownership fields.
  - Row-level security (RLS): admins only access their own data; students only access their own attendance rows.
  - Anonymous access removed; ownership fields cannot be forged by client.
- Student auth model: students sign in/create account with the email registered by the school; account auto-linked to matching student record by email.
- Prerequisite: students must first be registered (with email) by an admin before they can create a student account.
- Students cannot access admin panels, other students, or attendance management; enforced at database level.
- Zero-fake-data enforced: no seed/demo rows; first admin and student accounts created from the login screen.
- Production build must pass before considering work complete.

## Open questions & assumptions

- Backend mismatch: project summary specifies a local FastAPI backend, but current implementation uses Supabase for auth/DB. Reconcile whether Supabase is temporary/stand-in or whether FastAPI will replace it for data + auth.
- Webcam kiosk capture + attendance recognition flow not yet built.
- Multi-admin scoping: current RLS isolates per-admin data; need to confirm whether students/attendance should ever be shared across admins.
- Assumed email/password is the intended auth method for both admins and students (no SSO/OAuth added).
- Student email linking assumes email values are unique per student record; duplicate-email edge cases not yet handled.
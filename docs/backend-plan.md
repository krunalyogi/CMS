# Gunivan: plan for the full backend

Today Gunivan is a demo. QR check-in runs on a real server (Neon Postgres on Vercel), but everything else lives in each browser's local storage. So a register submitted on the teacher's phone never reaches the student, an announcement is seen only on the phone that posted it, and anyone can edit marks with the browser's developer tools.

This plan moves every module to the server, so all phones see the same data and the server decides what each person may do.

## Goal

One server is the single source of truth for every role. Each phone shows only what that person is allowed to see, and every change is checked and logged on the server.

The day-to-day experience should be:

- A teacher submits a register and the student's attendance page shows it within seconds.
- An admin adds or suspends a student and it takes effect on that student's phone at once.
- Marks, leave, disputes and notices reach the right people with a notification.
- The college runs on its real calendar. The fixed demo clock stays only in a separate demo copy used for pitching.

## Starting point (what we keep)

The code is already shaped for a backend, which makes this a move rather than a rewrite.

- **Business rules are plain functions.** Every action (`sessions.start`, `sessions.submit`, `disputes.resolve`, `leaves.approve`, `marks.publish` and the rest) is one function that checks the rules and returns a result or an error message. These can run on the server almost unchanged.
- **The data model is complete.** It has 24 record types: users, departments, programs, years, sections, subjects, rooms, enrollments, coordinator terms, timetable slots, class sessions, attendance records, devices, leave, proxy classes, disputes, corrections, assessments, assignments, announcements, notifications, settings, audit log and auth sessions. Each becomes a table.
- **The server already exists.** QR check-in already has the database, sign-in cookies, signed device keys and one-time codes.
- **The tests stay.** The 39 browser tests (every page, every role, accessibility, mobile) keep guarding the user interface while the data layer changes under it.

## How it will work

```
 Phone / laptop (Next.js pages, same UI as today)
        │  reads: one "what I can see" bundle per page, refreshed on change
        │  writes: one call per action (start class, submit, approve leave…)
        ▼
 Next.js server on Vercel (Singapore)
   - checks who you are (session cookie) and your role
   - runs the same rule functions the demo uses today
   - writes to the database in one transaction, plus an audit entry
   - queues notifications
        ▼
 Postgres on Neon (Singapore): one table per record type, with keys, constraints and indexes
```

### Reads: a scoped snapshot

The pages already read one big state object and use helper functions on it. The server will build that same object, but filtered to what the signed-in person may see:

- **Student:** their own section, timetable, attendance, marks and notices.
- **Teacher:** their classes and sections, plus coordinator data if they coordinate one.
- **HOD:** their department.
- **Admin:** everything.

The pages keep working with very few changes, and a student can never download another student's marks. Large lists (the audit log, attendance history) are fetched in pages instead.

### Writes: actions

Each action becomes a server call with the same name. The server:

1. Loads the rows it needs.
2. Runs the existing rule function.
3. Saves the result in one transaction.
4. Returns the same success or error message the UI shows today.

The UI change is mostly adding `await`.

### Live updates

The class register, the QR page and the notification bell poll every 2–5 seconds while open, as QR check-in does today. Other pages refresh when you open them or after you act. Server-sent events can replace polling later if load needs it.

### Time

The server uses real Indian Standard Time. Rules such as "attendance opens 15 minutes early", "missed after 30 minutes" and "locks after 48 hours" run on real time. A scheduled job (Vercel Cron, every 5 minutes) marks missed classes and locks registers.

### Sign-in

- **Server-side accounts.** Accounts live on the server, with passwords hashed using Argon2id or scrypt.
- **Sessions.** Each sign-in gets a session cookie, which can be revoked from the Profile page.
- **Lockout.** An account locks for a while after repeated failed attempts.
- **Password reset.** Reset works by email (decision 2).
- **Device change needs approval.** A student's first phone registers freely. Registering a different phone sends a request to the class coordinator, which closes today's proxy loophole.

## Phases

Each phase ends with something usable and deployed. The time estimates assume part-time work alongside classes.

| Phase | What moves to the server | Done when | Rough time |
| --- | --- | --- | --- |
| 0. Foundations | Real schema and migrations (Drizzle), server accounts and sessions, roles checked on every call, audit log, real clock, demo copy split out | A user signs in on two phones and sees the same profile; demo site still works for pitching | 1–2 weeks |
| 1. Attendance | Class sessions, register, QR (already there), hand marks, submit, auto-absent, missed and lock jobs, disputes, corrections, device-change approval | Teacher submits on one phone and the student's attendance page shows it; a dispute goes teacher → coordinator across phones | 2–3 weeks |
| 2. College structure and people | Departments, programs, sections, subjects, rooms, enrollments, coordinators, timetable slots, admin user management, CSV or Google Sheets import | Admin imports a real class list and timetable from a sheet, and those students can sign in | 2 weeks |
| 3. Marks and assignments | Assessments, marks entry and publish, assignments and verification, Playground leaderboard | Teacher publishes marks and only that section's students see them | 1–2 weeks |
| 4. Leave, proxy, notices | Leave requests and approval, proxy classes, announcements by audience, notifications (in-app, then web push to the installed app) | An announcement to "CSE Sem 5" reaches exactly those phones with a push notification | 1–2 weeks |
| 5. Ready for real use | Rate limits, backups and restore drill, error monitoring, load test with a full class, privacy notice and data retention rules, admin guide | One department pilots it for a month with no data loss | 1–2 weeks plus the pilot |

Total: about 2–3 months of part-time work before a pilot. Phase 1 alone already fixes the biggest gap found in the review.

## Database outline

The tables follow the existing types. The constraints that matter are:

- **Attendance.** One record per student per class, keyed on session and student. A class session can only move along the allowed status path (scheduled → active → submitted → locked, or missed or cancelled).
- **Enrollments.** Each has a from date and a to date, so transfers keep their history. Queries ask "enrolled on this date".
- **Devices.** A student has at most one active device. Changing it needs an approval row.
- **Audit log.** The log is append-only. Every write action adds an entry in the same transaction.
- **Indexes.** Indexes cover the common lookups: a student's attendance by date, a teacher's classes by date, and a section's timetable.

## Moving real data in

The college keeps data in Google Sheets and Excel today. Phase 2 adds an import screen:

1. Upload the CSV, or link the sheet.
2. Preview the rows, with errors shown per row (missing roll number, duplicate email, unknown section).
3. Import in one go.

Students, teachers, sections and the timetable come in this way, so nobody types data twice.

## Testing

- The existing browser tests keep running on every change.
- Each phase adds server tests for its rules: who may do what, the status changes, and the edge cases from the review.
- Neon database branches give each test run its own throwaway copy of the database.

## Costs and limits (check before the pilot)

- **Neon free plan.** It is enough for a demo and a small pilot. It pauses when idle, so the first request after a quiet spell is slower. A full department may need a paid plan.
- **Vercel Hobby plan.** It is meant for personal, non-commercial projects. A college deployment may need Vercel Pro, or hosting on the college's own server. Confirm this with the college and with Vercel's terms.
- **Push notifications.** Web push to the installed app is free. Email (for password reset) needs a sending service, and most have a free tier.

## Privacy

Student attendance and marks are personal data under India's Digital Personal Data Protection Act, 2023. Before real data goes in, the plan needs:

- A short privacy notice.
- Access limited by role (the scoped snapshot above).
- An audit trail.
- A retention period agreed with the college.

## Decisions needed before Phase 0

1. **How people sign in:** college Google accounts, or email and password managed by the admin.
2. **Password reset:** by email (needs a sending service), or the admin resets it.
3. **Hosting:** Vercel and Neon on paid plans, or a college server.
4. **Pilot:** which department and semester tries it first.
5. **Data source:** which sheets hold the student list and timetable today.
6. **Demo site:** keep gunivan.vercel.app as the pitch demo and put the real system on a new address (recommended).

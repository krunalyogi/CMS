"use client";

import { DEMO_PASSWORD } from "./seed";
import { fail, good, log, need, nid, notify, tx, type Result } from "./core";
import {
  byId, canTransition, coordinatorOf, currentSectionOf, effectiveStatus, eligibleStudents, enrolledOn, isOverdue, nameOf, recordFor,
} from "./rules";
import { MANUAL_REASONS, type AttendanceStatus, type Challenge, type ClassSession, type DemoState, type ManualReason, type Role, type User } from "./types";

const subjectNameOf = (d: DemoState, s: ClassSession) => byId(d.subjects, s.subjectId)?.name ?? "class";

/* ───────────── authentication & sessions ───────────── */
export const auth = {
  login(email: string, password: string, role?: Role): Result<User> {
    return tx(
      (d) => {
        const key = email.trim().toLowerCase();
        if ((d.failedLogins[key] ?? 0) >= 5) return fail("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
        const u = d.users.find((x) => x.email.toLowerCase() === key);
        const okPassword = u ? (d.passwords[u.id] ?? DEMO_PASSWORD) === password : false;
        // One generic message for unknown email, wrong password, suspended or deactivated accounts.
        if (!u || !okPassword || u.status !== "ACTIVE" || (role && u.role !== role)) {
          d.failedLogins[key] = (d.failedLogins[key] ?? 0) + 1;
          return fail("INVALID_CREDENTIALS", "Invalid email or password.");
        }
        d.failedLogins[key] = 0;
        d.currentUserId = u.id;
        d.authSessions = d.authSessions.filter((x) => x.id !== `cur-${u.id}`);
        d.authSessions.push({ id: `cur-${u.id}`, userId: u.id, device: "This browser", lastActive: d.now, ip: "203.0.113.24" });
        (
          [
            ["Windows · Edge", "198.51.100.8"],
            ["Android · Chrome", "192.0.2.77"],
          ] as const
        ).forEach(([device, ip], i) => {
          if (!d.authSessions.some((x) => x.userId === u.id && x.device === device)) d.authSessions.push({ id: `old-${u.id}-${i}`, userId: u.id, device, lastActive: "2026-12-01T18:20:00+05:30", ip });
        });
        log(d, u.id, "LOGIN", `user ${u.id}`, "Signed in");
        return good(u);
      },
      { anon: true },
    );
  },
  logout() {
    return tx(
      (d) => {
        if (d.currentUserId) d.authSessions = d.authSessions.filter((x) => x.id !== `cur-${d.currentUserId}`);
        d.currentUserId = null;
        return good();
      },
      { anon: true },
    );
  },
  revokeSession(id: string) {
    return tx((d, me) => {
      const s = d.authSessions.find((x) => x.id === id && x.userId === me.id);
      if (!s) return fail("NOT_FOUND", "Session not found.");
      if (s.id.startsWith("cur-")) return fail("CONFLICT", "Use Sign out to end this session.");
      d.authSessions = d.authSessions.filter((x) => x.id !== id);
      log(d, me.id, "SESSION_REVOKED", `session ${id}`, s.device);
      return good(undefined, "Session signed out.");
    });
  },
  changePassword(current: string, next: string) {
    return tx((d, me) => {
      if ((d.passwords[me.id] ?? DEMO_PASSWORD) !== current) return fail("INVALID_CREDENTIALS", "Your current password is not correct.");
      if (next.length < 10) return fail("VALIDATION_FAILED", "Use at least 10 characters.");
      if (next === current) return fail("VALIDATION_FAILED", "Choose a password you have not used before.");
      d.passwords[me.id] = next;
      const revoked = d.authSessions.filter((x) => x.userId === me.id && !x.id.startsWith("cur-")).length;
      d.authSessions = d.authSessions.filter((x) => x.userId !== me.id || x.id.startsWith("cur-"));
      log(d, me.id, "PASSWORD_CHANGED", `user ${me.id}`, `${revoked} other sessions revoked`);
      return good(undefined, `Password changed. ${revoked} other ${revoked === 1 ? "session was" : "sessions were"} signed out.`);
    });
  },
};

/* ───────────── devices & QR attendance ───────────── */
export const devices = {
  register(label: string, publicJwk: JsonWebKey): Result<string> {
    return tx((d, me) => {
      const denied = need(me, "student");
      if (denied) return denied;
      if (d.devices.filter((x) => x.studentId === me.id).length >= d.settings.maxDevices) return fail("LIMIT", `You can register at most ${d.settings.maxDevices} devices. Remove one first.`);
      const id = nid(d, "dev");
      d.devices.forEach((x) => {
        if (x.studentId === me.id) x.thisBrowser = false;
      });
      d.devices.push({ id, studentId: me.id, label, publicJwk, registeredAt: d.now, thisBrowser: true });
      log(d, me.id, "DEVICE_REGISTERED", `device ${id}`, label);
      return good(id, "This device is registered.");
    });
  },
  remove(id: string) {
    return tx((d, me) => {
      const dev = d.devices.find((x) => x.id === id && x.studentId === me.id);
      if (!dev) return fail("NOT_FOUND", "Device not found.");
      d.devices = d.devices.filter((x) => x.id !== id);
      log(d, me.id, "DEVICE_REMOVED", `device ${id}`, dev.label);
      return good(undefined, "Device removed.");
    });
  },
  adminReset(studentId: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const n = d.devices.filter((x) => x.studentId === studentId).length;
      d.devices = d.devices.filter((x) => x.studentId !== studentId);
      notify(d, studentId, "Devices reset", "An administrator reset your registered devices. Register your phone again to use QR attendance.", "/student/profile");
      log(d, me.id, "DEVICES_RESET", `user ${studentId}`, `${n} devices removed`);
      return good(undefined, `${n} device${n === 1 ? "" : "s"} removed.`);
    });
  },
};

/** The ACTIVE class the student can currently check in to. */
export const activeSessionFor = (d: DemoState, studentId: string) => d.sessions.find((x) => x.status === "ACTIVE" && enrolledOn(d, studentId, x.sectionId, x.date));

export const qr = {
  issue(deviceId: string): Result<Challenge> {
    return tx((d, me) => {
      const denied = need(me, "student");
      if (denied) return denied;
      const dev = d.devices.find((x) => x.id === deviceId && x.studentId === me.id);
      if (!dev || !dev.publicJwk) return fail("DEVICE_VERIFICATION_FAILED", "Register this device before showing a QR code.");
      const session = activeSessionFor(d, me.id);
      if (!session) return fail("SESSION_NOT_ACTIVE", "No class is open for attendance right now.");
      if (recordFor(d, session.id, me.id)?.status === "PRESENT") return fail("ALREADY_PRESENT", "You are already marked present for this class.");
      // One open challenge per student per class: asking again replaces any live, unverified one.
      d.challenges = d.challenges.filter((c) => !(c.studentId === me.id && c.sessionId === session.id && !c.consumed && !c.verified));
      const ch: Challenge = { id: nid(d, "ch"), studentId: me.id, sessionId: session.id, deviceId, nonce: crypto.randomUUID(), expiresAt: Date.now() + 30_000, verified: false, consumed: false, signature: "" };
      d.challenges.push(ch);
      return good(ch);
    });
  },
  attachSignature(challengeId: string, signature: string) {
    return tx((d, me) => {
      const ch = d.challenges.find((c) => c.id === challengeId && c.studentId === me.id);
      if (!ch) return fail("INVALID_TOKEN", "Challenge not found.");
      ch.signature = signature;
      return good();
    });
  },
  /** Step 1 (teacher): is this QR genuine? This does NOT mark anyone present. */
  verify(payload: string, signatureValid: boolean): Result<{ studentId: string; challengeId: string }> {
    return tx((d, me) => {
      const denied = need(me, "teacher", "hod");
      if (denied) return denied;
      const [id, sig] = payload.trim().split(".");
      const ch = d.challenges.find((c) => c.id === id);
      if (!ch || !sig) return fail("INVALID_TOKEN", "That QR code is not recognised.");
      if (ch.consumed) return fail("TOKEN_CONSUMED", "This QR code was already used.");
      if (ch.expiresAt < Date.now()) return fail("TOKEN_EXPIRED", "This QR code expired. Ask the student to show the refreshed code.");
      const session = byId(d.sessions, ch.sessionId);
      if (!session || session.actualTeacherId !== me.id) return fail("INVALID_SESSION", "This code is for a class you are not taking.");
      if (session.status !== "ACTIVE") return fail("SESSION_NOT_ACTIVE", "Attendance is not open for this class.");
      if (!enrolledOn(d, ch.studentId, session.sectionId, session.date)) return fail("NOT_ENROLLED", "This student is not enrolled in the class.");
      if (!signatureValid || ch.signature !== sig) return fail("DEVICE_VERIFICATION_FAILED", "The code was not signed by this student's registered device.");
      ch.verified = true;
      ch.verifiedAt = Date.now();
      return good({ studentId: ch.studentId, challengeId: ch.id }, "Code verified. Confirm the student in front of you to mark them present.");
    });
  },
  /** Step 2 (teacher): the teacher has seen the student. Only now is attendance created and the challenge consumed. */
  confirm(challengeId: string): Result<undefined> {
    return tx((d, me) => {
      const denied = need(me, "teacher", "hod");
      if (denied) return denied;
      const ch = d.challenges.find((c) => c.id === challengeId);
      if (!ch) return fail("INVALID_TOKEN", "That QR code is not recognised.");
      if (ch.consumed) return fail("TOKEN_CONSUMED", "This QR code was already used.");
      if (!ch.verified) return fail("CHALLENGE_NOT_VERIFIED", "Verify the QR code before confirming attendance.");
      if (Date.now() - (ch.verifiedAt ?? 0) > 60_000) return fail("TOKEN_EXPIRED", "Verification timed out. Scan the code again.");
      const session = byId(d.sessions, ch.sessionId);
      if (!session || session.actualTeacherId !== me.id) return fail("INVALID_SESSION", "This code is for a class you are not taking.");
      if (session.status !== "ACTIVE") return fail("SESSION_NOT_ACTIVE", "Attendance is not open for this class.");
      const existing = recordFor(d, session.id, ch.studentId);
      ch.consumed = true;
      if (existing?.status === "PRESENT") return fail("ALREADY_PRESENT", `${nameOf(d, ch.studentId)} is already marked present.`);
      d.attendance = d.attendance.filter((r) => !(r.sessionId === session.id && r.studentId === ch.studentId));
      d.attendance.push({ sessionId: session.id, studentId: ch.studentId, status: "PRESENT", source: "QR", by: me.id, at: d.now });
      return good(undefined, `${nameOf(d, ch.studentId)} marked present.`);
    });
  },
};

/* ───────────── class sessions & attendance ───────────── */
export const sessions = {
  start(sessionId: string) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s) return fail("NOT_FOUND", "Class not found.");
      if (s.actualTeacherId !== me.id) return fail("FORBIDDEN", "Only the teacher taking this class can start it.");
      if (isOverdue(d, s)) return fail("SESSION_MISSED", "The 30-minute start window has passed; this class is now missed.");
      if (!canTransition(s.status, "ACTIVE")) return fail("INVALID_TRANSITION", `A ${s.status.toLowerCase()} class cannot be started.`);
      const minsToStart = (Date.parse(`${s.date}T${s.start}:00+05:30`) - Date.parse(d.now)) / 60_000;
      if (minsToStart > 15) return fail("TOO_EARLY", "Attendance opens 15 minutes before the class starts.");
      if (d.sessions.some((x) => x.status === "ACTIVE" && x.actualTeacherId === me.id)) return fail("CONFLICT", "Submit your other open class first.");
      s.status = "ACTIVE";
      s.startedAt = d.now;
      log(d, me.id, "SESSION_STARTED", `session ${s.id}`, subjectNameOf(d, s));
      return good(undefined, "Class started. Attendance is open.");
    });
  },
  /** Marking someone present by hand needs a reason, so QR stays the default and manual use is auditable. */
  mark(sessionId: string, studentId: string, status: AttendanceStatus, reason?: ManualReason) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s || s.actualTeacherId !== me.id) return fail("FORBIDDEN", "You are not taking this class.");
      if (s.status !== "ACTIVE") return fail("SESSION_NOT_ACTIVE", "Attendance can only be marked while the class is open.");
      if (!enrolledOn(d, studentId, s.sectionId, s.date)) return fail("NOT_ENROLLED", "This student is not enrolled in the class.");
      d.attendance = d.attendance.filter((r) => !(r.sessionId === sessionId && r.studentId === studentId));
      if (status === "PRESENT" && (!reason || !MANUAL_REASONS.includes(reason))) return fail("REASON_REQUIRED", "Choose why this student is being marked present by hand.");
      d.attendance.push({ sessionId, studentId, status, source: "MANUAL", by: me.id, at: d.now, ...(status === "PRESENT" ? { reason } : {}) });
      return good();
    });
  },
  /** Records a QR check-in that the attendance server has already verified (signature, one-time number, device). */
  markQr(sessionId: string, studentId: string) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s || s.actualTeacherId !== me.id) return fail("FORBIDDEN", "You are not taking this class.");
      if (s.status !== "ACTIVE") return fail("SESSION_NOT_ACTIVE", "Attendance can only be marked while the class is open.");
      if (!enrolledOn(d, studentId, s.sectionId, s.date)) return fail("NOT_ENROLLED", "This student is not enrolled in the class.");
      if (recordFor(d, sessionId, studentId)?.status === "PRESENT") return good();
      d.attendance = d.attendance.filter((r) => !(r.sessionId === sessionId && r.studentId === studentId));
      d.attendance.push({ sessionId, studentId, status: "PRESENT", source: "QR", by: me.id, at: d.now });
      return good();
    });
  },
  /** Atomic finalisation: unmarked eligible students become ABSENT and the class becomes SUBMITTED, or nothing changes. */
  submit(sessionId: string, opts: { confirmZeroPresent?: boolean } = {}) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s || s.actualTeacherId !== me.id) return fail("FORBIDDEN", "You are not taking this class.");
      if (!canTransition(s.status, "SUBMITTED")) return fail("SESSION_NOT_ACTIVE", "Only an open class can be submitted.");
      const eligible = eligibleStudents(d, s);
      const present = eligible.filter((u) => recordFor(d, s.id, u.id)?.status === "PRESENT").length;
      if (present === 0 && !opts.confirmZeroPresent) return fail("CONFIRM_ZERO_PRESENT", "Nobody is marked present. Confirm to submit an all-absent register.");
      for (const u of eligible) {
        if (!recordFor(d, s.id, u.id)) d.attendance.push({ sessionId: s.id, studentId: u.id, status: "ABSENT", source: "AUTO_ABSENT", by: me.id, at: d.now });
      }
      d.challenges = d.challenges.filter((c) => c.sessionId !== s.id);
      s.status = "SUBMITTED";
      s.submittedAt = d.now;
      for (const r of d.attendance.filter((x) => x.sessionId === s.id && x.status === "ABSENT")) {
        notify(d, r.studentId, "Marked absent", `You were marked absent for ${subjectNameOf(d, s)} on ${s.date}. You can dispute this.`, "/student/attendance");
      }
      const absent = eligible.length - present;
      log(d, me.id, "ATTENDANCE_SUBMITTED", `session ${s.id}`, `${present} present, ${absent} absent`);
      return good({ present, absent }, `Attendance submitted: ${present} present, ${absent} absent.`);
    });
  },
  cancel(sessionId: string, reason: string) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s) return fail("NOT_FOUND", "Class not found.");
      const allowed = s.actualTeacherId === me.id || (me.role === "hod" && byId(d.users, s.scheduledTeacherId)?.deptId === me.deptId);
      if (!allowed) return fail("FORBIDDEN", "You cannot cancel this class.");
      if (!canTransition(s.status, "CANCELLED")) return fail("INVALID_TRANSITION", "Only a scheduled class can be cancelled.");
      if (reason.trim().length < 3) return fail("VALIDATION_FAILED", "Give a short reason.");
      s.status = "CANCELLED";
      s.cancelReason = reason.trim();
      log(d, me.id, "SESSION_CANCELLED", `session ${s.id}`, reason.trim());
      return good(undefined, "Class cancelled. It will not count toward attendance.");
    });
  },
  /** Demo control: move the clock forward. Classes not started within 30 minutes become MISSED (a scheduled job in production). */
  advanceClock(iso: string) {
    return tx(
      (d) => {
        d.now = iso;
        let missed = 0;
        for (const s of d.sessions) {
          if (isOverdue(d, s) && canTransition(s.status, "MISSED")) {
            s.status = "MISSED";
            missed++;
          }
        }
        if (missed) log(d, "system", "SESSIONS_MISSED", "sweep", `${missed} classes marked missed`);
        return good(missed, missed ? `${missed} class${missed === 1 ? "" : "es"} marked missed.` : undefined);
      },
      { anon: true },
    );
  },
};

/* ───────────── disputes & corrections ───────────── */
function applyCorrection(d: DemoState, sessionId: string, studentId: string, to: AttendanceStatus, by: string, why: string) {
  const prev = recordFor(d, sessionId, studentId);
  d.attendance = d.attendance.filter((r) => !(r.sessionId === sessionId && r.studentId === studentId));
  d.attendance.push({ sessionId, studentId, status: to, source: "CORRECTION", by, at: d.now, note: `Was ${prev?.status ?? "unmarked"}. ${why}` });
  log(d, by, "ATTENDANCE_CORRECTED", `session ${sessionId}`, `${nameOf(d, studentId)}: ${prev?.status ?? "none"} → ${to}`);
}
/** Who approves a correction to a submitted/locked register: the section's class coordinator (never the requester), else an administrator. HODs are not involved in attendance. */
export const correctionApprover = (d: DemoState, sectionId: string, requestedBy: string): { userId: string | null; role: "coordinator" | "admin" } => {
  const cc = coordinatorOf(d, sectionId);
  if (cc && cc !== requestedBy) return { userId: cc, role: "coordinator" };
  return { userId: d.users.find((u) => u.role === "admin" && u.status === "ACTIVE")?.id ?? null, role: "admin" };
};
const canDecideCorrection = (d: DemoState, me: User, c: { sessionId: string; requestedBy: string }) => {
  const s = byId(d.sessions, c.sessionId);
  if (!s) return false;
  const a = correctionApprover(d, s.sectionId, c.requestedBy);
  return me.role === "admin" ? a.role === "admin" : a.userId === me.id;
};
/** Who reviews a dispute right now: the class teacher, then the class coordinator (final). */
export const stageReviewer = (d: DemoState, disputeId: string): string | null => {
  const dp = byId(d.disputes, disputeId);
  const sess = byId(d.sessions, dp?.sessionId);
  if (!dp || !sess) return null;
  if (dp.stage === "TEACHER") return sess.actualTeacherId;
  if (dp.stage === "CLASS_COORDINATOR") return coordinatorOf(d, sess.sectionId);
  return null;
};

export const disputes = {
  raise(sessionId: string, reason: string) {
    return tx((d, me) => {
      const denied = need(me, "student");
      if (denied) return denied;
      const s = byId(d.sessions, sessionId);
      const rec = recordFor(d, sessionId, me.id);
      if (!s || !rec) return fail("NOT_FOUND", "Attendance record not found.");
      if (rec.status === "PRESENT") return fail("INVALID", "Only absent or excused records can be disputed.");
      const st = effectiveStatus(d, s);
      if (st !== "SUBMITTED" && st !== "LOCKED") return fail("INVALID", "This class has not been submitted yet.");
      if (reason.trim().length < 10) return fail("VALIDATION_FAILED", "Explain what happened in at least 10 characters.");
      if (d.disputes.some((x) => x.studentId === me.id && x.sessionId === sessionId && x.status === "OPEN")) return fail("CONFLICT", "You already have an open dispute for this class.");
      const id = nid(d, "dp");
      d.disputes.push({ id, studentId: me.id, sessionId, fromStatus: rec.status as "ABSENT" | "EXCUSED", reason: reason.trim(), stage: "TEACHER", status: "OPEN", history: [{ stage: "STUDENT", actorId: me.id, action: "RAISED", note: reason.trim(), at: d.now }] });
      notify(d, s.actualTeacherId, "Attendance dispute", `${me.name} disputes ${rec.status.toLowerCase()} in ${subjectNameOf(d, s)} (${s.date}).`, "/teacher/disputes");
      log(d, me.id, "DISPUTE_RAISED", `dispute ${id}`, `${s.date} ${subjectNameOf(d, s)}`);
      return good(id, "Dispute sent to your teacher.");
    });
  },
  resolve(disputeId: string, action: "ACCEPT" | "REJECT" | "ESCALATE", note: string) {
    return tx((d, me) => {
      const dp = byId(d.disputes, disputeId);
      if (!dp) return fail("NOT_FOUND", "Dispute not found.");
      if (dp.status !== "OPEN") return fail("CONFLICT", "This dispute has already been decided.");
      if (stageReviewer(d, disputeId) !== me.id) return fail("FORBIDDEN", "It is not your turn to review this dispute.");
      if (note.trim().length < 3) return fail("VALIDATION_FAILED", "Add a short note for the student.");
      const sess = byId(d.sessions, dp.sessionId)!;
      const at = d.now;
      if (action === "ESCALATE") {
        if (dp.stage !== "TEACHER") return fail("INVALID", "The class coordinator is the final reviewer.");
        const cc = coordinatorOf(d, sess.sectionId);
        if (!cc || cc === me.id) return fail("INVALID", "There is no other class coordinator to escalate to, so please decide this one yourself.");
        dp.history.push({ stage: dp.stage, actorId: me.id, action: "ESCALATED", note: note.trim(), at });
        dp.stage = "CLASS_COORDINATOR";
        notify(d, cc, "Dispute escalated to you", `${nameOf(d, dp.studentId)} · ${subjectNameOf(d, sess)} (${sess.date})`, "/teacher/disputes");
        notify(d, dp.studentId, "Dispute escalated", "Your dispute moved to your class coordinator.", "/student/disputes");
        return good(undefined, "Escalated to the class coordinator.");
      }
      dp.history.push({ stage: dp.stage, actorId: me.id, action, note: note.trim(), at });
      if (action === "REJECT") {
        dp.status = "REJECTED";
        notify(d, dp.studentId, "Dispute rejected", note.trim(), "/student/disputes");
        return good(undefined, "Dispute rejected.");
      }
      dp.status = "ACCEPTED";
      if (effectiveStatus(d, sess) === "LOCKED" && dp.stage === "TEACHER") {
        // Locked history is never edited silently: the teacher's acceptance becomes a correction request for the coordinator (or an admin) to approve.
        d.corrections.push({ id: nid(d, "cr"), sessionId: sess.id, studentId: dp.studentId, toStatus: "PRESENT", reason: `Dispute accepted: ${note.trim()}`, requestedBy: me.id, source: "DISPUTE", status: "PENDING" });
        const ap = correctionApprover(d, sess.sectionId, me.id);
        if (ap.userId) notify(d, ap.userId, "Correction needs approval", `${nameOf(d, dp.studentId)} · ${subjectNameOf(d, sess)} (${sess.date}) is locked.`, ap.role === "admin" ? "/admin" : "/teacher/disputes");
        notify(d, dp.studentId, "Dispute accepted", "Your attendance is locked, so the correction is waiting for approval.", "/student/disputes");
        return good(undefined, `Accepted. Attendance is locked, so a correction was sent to ${ap.role === "admin" ? "an administrator" : "the class coordinator"} for approval.`);
      }
      applyCorrection(d, sess.id, dp.studentId, "PRESENT", me.id, `Dispute accepted: ${note.trim()}`);
      notify(d, dp.studentId, "Dispute accepted", "Your attendance was corrected to present.", "/student/attendance");
      return good(undefined, "Accepted. The record was corrected and the change is logged.");
    });
  },
  requestCorrection(sessionId: string, studentId: string, toStatus: AttendanceStatus, reason: string) {
    return tx((d, me) => {
      const s = byId(d.sessions, sessionId);
      if (!s || s.actualTeacherId !== me.id) return fail("FORBIDDEN", "You are not the teacher of this class.");
      const st = effectiveStatus(d, s);
      if (st !== "SUBMITTED" && st !== "LOCKED") return fail("INVALID", "Corrections apply to submitted classes only.");
      const rec = recordFor(d, sessionId, studentId);
      if (!rec) return fail("NOT_FOUND", "That student has no record for this class.");
      if (rec.status === toStatus) return fail("INVALID", "The record already has that status.");
      if (reason.trim().length < 5) return fail("VALIDATION_FAILED", "Explain why the record is wrong.");
      if (d.corrections.some((c) => c.sessionId === sessionId && c.studentId === studentId && c.status === "PENDING")) return fail("CONFLICT", "A correction for this student is already pending.");
      d.corrections.push({ id: nid(d, "cr"), sessionId, studentId, toStatus, reason: reason.trim(), requestedBy: me.id, source: "TEACHER", status: "PENDING" });
      const ap = correctionApprover(d, s.sectionId, me.id);
      if (ap.userId) notify(d, ap.userId, "Correction needs approval", `${nameOf(d, studentId)} · ${subjectNameOf(d, s)} (${s.date})`, ap.role === "admin" ? "/admin" : "/teacher/disputes");
      log(d, me.id, "CORRECTION_REQUESTED", `session ${sessionId}`, `${nameOf(d, studentId)} → ${toStatus}`);
      return good(undefined, `Correction request sent to ${ap.role === "admin" ? "an administrator" : "the class coordinator"}.`);
    });
  },
  decideCorrection(id: string, approve: boolean) {
    return tx((d, me) => {
      const c = byId(d.corrections, id);
      const s = byId(d.sessions, c?.sessionId);
      if (!c || !s) return fail("NOT_FOUND", "Request not found.");
      if (!canDecideCorrection(d, me, c)) return fail("FORBIDDEN", "This correction is not yours to decide.");
      // Conditional update: a correction can only be decided once, so two approvals cannot both apply.
      if (c.status !== "PENDING") return fail("CONFLICT", "This correction was already decided.");
      c.status = approve ? "APPROVED" : "REJECTED";
      c.decidedBy = me.id;
      c.decidedAt = d.now;
      if (approve) applyCorrection(d, c.sessionId, c.studentId, c.toStatus, me.id, c.reason);
      notify(d, c.studentId, approve ? "Attendance corrected" : "Correction declined", `${subjectNameOf(d, s)} on ${s.date}.`, "/student/attendance");
      return good(undefined, approve ? "Correction approved and applied." : "Correction declined.");
    });
  },
};

export { currentSectionOf };

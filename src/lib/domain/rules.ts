import type { AttendanceRecord, ClassSession, DemoState, Enrollment, SessionStatus, User } from "./types";
import { addDays, daysBetween, DEMO_TODAY, overlaps, weekday } from "./dates";

/* ───────────── lookups ───────────── */
export const byId = <T extends { id: string }>(list: T[], id: string | null | undefined) => list.find((x) => x.id === id);
export const nameOf = (s: DemoState, id: string | null | undefined) => byId(s.users, id)?.name ?? "—";
export const subjectName = (s: DemoState, id: string) => byId(s.subjects, id)?.name ?? "—";
export const sectionLabel = (s: DemoState, id: string) => {
  const sec = byId(s.sections, id);
  const prog = byId(s.programs, sec?.programId);
  return sec ? `${prog?.code.replace("BTECH-", "") ?? ""} · Sem ${sec.semester} · ${sec.label}` : "—";
};

/* ───────────── enrollment history ───────────── */
export const wasEnrolled = (e: Enrollment, date: string) => e.from <= date && (e.to === null || date < e.to);
export const enrolledOn = (s: DemoState, studentId: string, sectionId: string, date: string) =>
  s.enrollments.some((e) => e.studentId === studentId && e.sectionId === sectionId && wasEnrolled(e, date));
/** Students eligible for a historical session — derived from enrollment history, not from today's section. */
export const eligibleStudents = (s: DemoState, session: ClassSession): User[] =>
  s.users.filter((u) => u.role === "student" && u.status !== "DEACTIVATED" && enrolledOn(s, u.id, session.sectionId, session.date));
export const currentSectionOf = (s: DemoState, studentId: string) =>
  s.enrollments.find((e) => e.studentId === studentId && e.to === null)?.sectionId ?? null;
export const sectionSeatsUsed = (s: DemoState, sectionId: string) => s.enrollments.filter((e) => e.sectionId === sectionId && e.to === null).length;
export const coordinatorOf = (s: DemoState, sectionId: string) => s.coordinators.find((c) => c.sectionId === sectionId && c.to === null)?.teacherId ?? null;
export const coordinatedSections = (s: DemoState, teacherId: string) => s.coordinators.filter((c) => c.teacherId === teacherId && c.to === null).map((c) => c.sectionId);
export const departmentOfUser = (s: DemoState, u: User): string | undefined =>
  u.deptId ?? byId(s.programs, u.programId)?.deptId;

/* ───────────── session lifecycle ───────────── */
export const TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  SCHEDULED: ["ACTIVE", "CANCELLED", "MISSED"],
  ACTIVE: ["SUBMITTED"],
  SUBMITTED: ["LOCKED"],
  LOCKED: [],
  CANCELLED: [],
  MISSED: [],
};
export const canTransition = (from: SessionStatus, to: SessionStatus) => TRANSITIONS[from].includes(to);

/** SUBMITTED sessions lock themselves once the configured window passes; nothing is rewritten. */
export function effectiveStatus(s: DemoState, session: ClassSession): SessionStatus {
  if (session.status === "SUBMITTED" && session.submittedAt) {
    const hours = (Date.parse(s.now) - Date.parse(session.submittedAt)) / 3_600_000;
    if (hours >= s.settings.lockWindowHours) return "LOCKED";
  }
  return session.status;
}
/** A scheduled session not started within 30 minutes of its start is MISSED. */
export function isOverdue(s: DemoState, session: ClassSession) {
  if (session.status !== "SCHEDULED") return false;
  const startMs = Date.parse(`${session.date}T${session.start}:00+05:30`);
  return Date.parse(s.now) > startMs + 30 * 60_000;
}
export const sessionsOn = (s: DemoState, date: string) => s.sessions.filter((x) => x.date === date).sort((a, b) => a.start.localeCompare(b.start));

/* ───────────── attendance maths ───────────── */
export const recordFor = (s: DemoState, sessionId: string, studentId: string): AttendanceRecord | undefined =>
  s.attendance.find((r) => r.sessionId === sessionId && r.studentId === studentId);

export type Tally = { present: number; absent: number; excused: number; total: number; pct: number | null };
/**
 * Attendance for a student. Counts only sessions that were SUBMITTED/LOCKED (and MISSED if the policy says so),
 * and only those the student was enrolled for on that date. EXCUSED is left out of the denominator.
 */
export function tally(s: DemoState, studentId: string, filter: { subjectId?: string; from?: string; to?: string } = {}): Tally {
  let present = 0, absent = 0, excused = 0;
  const recs = new Map(s.attendance.filter((r) => r.studentId === studentId).map((r) => [r.sessionId, r]));
  for (const sess of s.sessions) {
    if (filter.subjectId && sess.subjectId !== filter.subjectId) continue;
    if (filter.from && sess.date < filter.from) continue;
    if (filter.to && sess.date > filter.to) continue;
    const st = effectiveStatus(s, sess);
    const counts = st === "SUBMITTED" || st === "LOCKED" || (st === "MISSED" && s.settings.missedPolicy === "ABSENT");
    if (!counts || !enrolledOn(s, studentId, sess.sectionId, sess.date)) continue;
    const r = recs.get(sess.id);
    const status = r?.status ?? (st === "MISSED" ? "ABSENT" : "ABSENT");
    if (status === "PRESENT") present++; else if (status === "EXCUSED") excused++; else absent++;
  }
  const total = present + absent;
  return { present, absent, excused, total, pct: total ? Math.round((present / total) * 100) : null };
}
export const eligibleSessionCount = (s: DemoState, studentId: string) => {
  let n = 0;
  for (const sess of s.sessions) {
    const st = effectiveStatus(s, sess);
    if ((st === "SUBMITTED" || st === "LOCKED") && enrolledOn(s, studentId, sess.sectionId, sess.date)) n++;
  }
  return n;
};

/* ───────────── timetable conflicts ───────────── */
export type Conflict = { kind: "TEACHER" | "ROOM" | "SECTION"; message: string };
export function slotConflicts(s: DemoState, draft: { sectionId: string; teacherId: string; roomId: string; day: number; start: string; end: string }, ignoreSlotId?: string): Conflict[] {
  const sec = byId(s.sections, draft.sectionId);
  const out: Conflict[] = [];
  for (const sl of s.slots) {
    if (sl.id === ignoreSlotId || sl.day !== draft.day || !overlaps(sl.start, sl.end, draft.start, draft.end)) continue;
    const other = byId(s.sections, sl.sectionId);
    // Only sections running in the same academic year and the same term (odd/even semester) can clash.
    if (!sec || !other || other.yearId !== sec.yearId || other.semester % 2 !== sec.semester % 2) continue;
    const when = `${sl.start}–${sl.end}`;
    if (sl.teacherId === draft.teacherId) out.push({ kind: "TEACHER", message: `${nameOf(s, sl.teacherId)} already teaches ${sectionLabel(s, sl.sectionId)} at ${when}.` });
    if (sl.roomId === draft.roomId) out.push({ kind: "ROOM", message: `${byId(s.rooms, sl.roomId)?.code} is already used by ${sectionLabel(s, sl.sectionId)} at ${when}.` });
    if (sl.sectionId === draft.sectionId) out.push({ kind: "SECTION", message: `${sectionLabel(s, sl.sectionId)} already has a class at ${when}.` });
  }
  return out;
}

/* ───────────── leave & proxy ───────────── */
export const onApprovedLeave = (s: DemoState, teacherId: string, date: string) =>
  s.leaves.some((l) => l.applicantId === teacherId && l.status === "APPROVED" && l.from <= date && date <= l.to);

/** Sessions where the scheduled teacher is on approved leave and nobody has been substituted yet. */
export const sessionsNeedingProxy = (s: DemoState, deptId?: string) =>
  s.sessions.filter((x) => {
    if (x.status !== "SCHEDULED" || x.type === "PROXY" || x.date < DEMO_TODAY) return false;
    if (!onApprovedLeave(s, x.scheduledTeacherId, x.date)) return false;
    return !deptId || byId(s.users, x.scheduledTeacherId)?.deptId === deptId;
  });

export function proxyEligibility(s: DemoState, session: ClassSession, teacher: User): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const scheduled = byId(s.users, session.scheduledTeacherId);
  if (teacher.id === session.scheduledTeacherId) reasons.push("Is the scheduled teacher");
  if (teacher.status !== "ACTIVE") reasons.push("Account is not active");
  if (teacher.deptId !== scheduled?.deptId) reasons.push("Belongs to a different department");
  if (onApprovedLeave(s, teacher.id, session.date)) reasons.push("On approved leave that day");
  const clash = s.sessions.find((x) => x.date === session.date && x.id !== session.id && x.status !== "CANCELLED" && x.actualTeacherId === teacher.id && overlaps(x.start, x.end, session.start, session.end));
  if (clash) reasons.push(`Teaching ${subjectName(s, clash.subjectId)} at ${clash.start}–${clash.end}`);
  return { ok: reasons.length === 0, reasons };
}

/* ───────────── marks / assignments ───────────── */
export function academicPct(s: DemoState, studentId: string): number | null {
  let num = 0, den = 0;
  for (const a of s.assessments) {
    const v = a.scores[studentId];
    if (!a.published || v == null) continue;
    num += (v / a.max) * a.weight;
    den += a.weight;
  }
  return den ? Math.round((num / den) * 100) : null;
}
export function assignmentPct(s: DemoState, studentId: string): number | null {
  let done = 0, total = 0;
  for (const a of s.assignments) {
    const c = a.completions[studentId];
    if (!c) continue;
    total++;
    if (c.state === "VERIFIED") done++;
  }
  return total ? Math.round((done / total) * 100) : null;
}
export function gradeFor(pct: number) {
  return pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B+" : pct >= 60 ? "B" : pct >= 50 ? "C" : "F";
}

/* ───────────── playground ───────────── */
export type LeaderRow = {
  studentId: string;
  name: string;
  roll: string;
  rank: number | null;
  score: number | null;
  movement: number | null;
  notRankedReason?: string;
  parts: { attendance: number | null; academics: number | null; assignments: number | null };
};
export const cohortOf = (s: DemoState, studentId: string) => {
  const sec = byId(s.sections, currentSectionOf(s, studentId));
  return sec ? { programId: sec.programId, yearId: sec.yearId, semester: sec.semester } : null;
};

export function leaderboard(s: DemoState, studentId: string): LeaderRow[] {
  const cohort = cohortOf(s, studentId);
  if (!cohort) return [];
  const sections = new Set(s.sections.filter((x) => x.programId === cohort.programId && x.yearId === cohort.yearId && x.semester === cohort.semester).map((x) => x.id));
  const members = s.users.filter((u) => u.role === "student" && u.status === "ACTIVE" && !u.optOutLeaderboard && sections.has(currentSectionOf(s, u.id) ?? ""));
  const w = s.settings.weights;
  const rows = members.map((u): LeaderRow => {
    const att = tally(s, u.id).pct;
    const acad = academicPct(s, u.id);
    const asg = assignmentPct(s, u.id);
    const enrolled = s.enrollments.find((e) => e.studentId === u.id && e.to === null);
    const days = enrolled ? daysBetween(enrolled.from, DEMO_TODAY) : 0;
    const eligible = eligibleSessionCount(s, u.id);
    const published = s.assessments.some((a) => a.published && a.scores[u.id] != null);
    let reason: string | undefined;
    if (eligible < s.settings.minSessions) reason = `Needs ${s.settings.minSessions} sessions (has ${eligible})`;
    else if (!published) reason = "Waiting for a published assessment";
    else if (days < s.settings.minEnrolledDays) reason = `Enrolled ${days} of ${s.settings.minEnrolledDays} days`;
    const score = reason ? null : Math.round(((att ?? 0) * w.attendance + (acad ?? 0) * w.academics + (asg ?? 0) * w.assignments) / (w.attendance + w.academics + w.assignments) * 10) / 10;
    return { studentId: u.id, name: u.name, roll: u.roll ?? "", rank: null, score, movement: null, notRankedReason: reason, parts: { attendance: att, academics: acad, assignments: asg } };
  });
  const ranked = rows.filter((r) => r.score !== null).sort((a, b) => b.score! - a.score! || a.name.localeCompare(b.name));
  ranked.forEach((r, i) => {
    r.rank = i + 1;
    const prev = s.previousRanks[r.studentId];
    r.movement = prev ? prev - r.rank : 0;
  });
  return [...ranked, ...rows.filter((r) => r.score === null).sort((a, b) => a.name.localeCompare(b.name))];
}

/* ───────────── announcements ───────────── */
export function audienceMatches(s: DemoState, a: DemoState["announcements"][number], user: User): boolean {
  const au = a.audience;
  if (!au.roles.includes(user.role) && user.role !== "admin") return false;
  if (au.scope === "INSTITUTION") return true;
  const dept = departmentOfUser(s, user);
  const secId = user.role === "student" ? currentSectionOf(s, user.id) : null;
  const sec = byId(s.sections, secId);
  if (au.scope === "DEPARTMENT") return user.role === "admin" || dept === au.deptId;
  if (user.role === "admin") return true;
  if (user.role !== "student") {
    // Staff see program/section-level notices of their own department, or of sections they teach.
    const teaches = s.slots.some((sl) => sl.teacherId === user.id && (!au.sectionId || sl.sectionId === au.sectionId));
    const sameDept = au.programId ? byId(s.programs, au.programId)?.deptId === dept : au.sectionId ? teaches || byId(s.programs, byId(s.sections, au.sectionId)?.programId)?.deptId === dept && user.role === "hod" : true;
    return sameDept;
  }
  if (!sec) return false;
  if (au.scope === "PROGRAM") return sec.programId === au.programId;
  if (au.scope === "ACADEMIC_YEAR") return sec.yearId === au.yearId;
  if (au.scope === "SEMESTER") return sec.semester === au.semester && (!au.programId || sec.programId === au.programId);
  return sec.id === au.sectionId;
}
export const describeAudience = (s: DemoState, au: DemoState["announcements"][number]["audience"]) => {
  const parts: Record<string, string> = {
    INSTITUTION: "Whole institution",
    DEPARTMENT: byId(s.departments, au.deptId)?.name ?? "Department",
    PROGRAM: byId(s.programs, au.programId)?.code ?? "Program",
    ACADEMIC_YEAR: `Year ${byId(s.years, au.yearId)?.label ?? ""}`,
    SEMESTER: `Semester ${au.semester}`,
    SECTION: au.sectionId ? sectionLabel(s, au.sectionId) : "Section",
  };
  return `${parts[au.scope]} · ${au.roles.map((r) => ({ student: "students", teacher: "teachers", hod: "HODs", admin: "admins" })[r]).join(", ")}`;
};

export { addDays, weekday };

"use client";

import { addDays, DEMO_TODAY } from "./dates";
import { fail, good, hodOf, log, need, nid, notify, tx, validDate } from "./core";
import {
  audienceMatches, byId, coordinatedSections, coordinatorOf, currentSectionOf, leaderboard, nameOf, proxyEligibility, sectionLabel, sectionSeatsUsed, slotConflicts,
} from "./rules";
import type { Audience, ClassSession, DemoState, Settings, User, UserStatus } from "./types";

const subjectNameOf = (d: DemoState, s: ClassSession) => byId(d.subjects, s.subjectId)?.name ?? "class";

/* ───────────── leave ───────────── */
export const leaves = {
  apply(input: { kind: string; from: string; to: string; reason: string }) {
    return tx((d, me) => {
      const denied = need(me, "student", "teacher");
      if (denied) return denied;
      if (!validDate(input.from) || !validDate(input.to)) return fail("VALIDATION_FAILED", "Choose valid dates.");
      if (input.to < input.from) return fail("VALIDATION_FAILED", "The end date is before the start date.");
      if (input.from < DEMO_TODAY) return fail("VALIDATION_FAILED", "Leave cannot start in the past.");
      if (input.reason.trim().length < 5) return fail("VALIDATION_FAILED", "Give a short reason.");
      if (d.leaves.some((l) => l.applicantId === me.id && l.status !== "REJECTED" && l.status !== "CANCELLED" && l.from <= input.to && input.from <= l.to)) {
        return fail("CONFLICT", "You already have leave covering those dates.");
      }
      let routedTo: string | null;
      let routedRole: "CLASS_COORDINATOR" | "HOD";
      if (me.role === "student") {
        const sec = currentSectionOf(d, me.id);
        const cc = sec ? coordinatorOf(d, sec) : null;
        // Student leave goes to the Class Coordinator. Only a section with none falls back to the HOD.
        if (cc) {
          routedTo = cc;
          routedRole = "CLASS_COORDINATOR";
        } else {
          routedTo = hodOf(d, byId(d.programs, me.programId)?.deptId);
          routedRole = "HOD";
        }
      } else {
        routedTo = hodOf(d, me.deptId);
        routedRole = "HOD";
      }
      if (!routedTo) return fail("CONFLICT", "No approver is assigned yet. Contact the office.");
      const id = nid(d, "lv");
      d.leaves.push({ id, applicantId: me.id, kind: input.kind, from: input.from, to: input.to, reason: input.reason.trim(), routedTo, routedRole, status: "PENDING" });
      notify(d, routedTo, "Leave request to review", `${me.name} · ${input.from}${input.to !== input.from ? ` to ${input.to}` : ""}`, routedRole === "HOD" ? "/hod/leave" : "/teacher/coordinator");
      log(d, me.id, "LEAVE_APPLIED", `leave ${id}`, `${input.from} to ${input.to}`);
      return good(id, `Sent to ${nameOf(d, routedTo)} (${routedRole === "HOD" ? "HOD" : "your class coordinator"}).`);
    });
  },
  decide(id: string, decision: "APPROVED" | "REJECTED", note: string) {
    return tx((d, me) => {
      const l = byId(d.leaves, id);
      if (!l) return fail("NOT_FOUND", "Request not found.");
      if (l.routedTo !== me.id) return fail("FORBIDDEN", "This request is not routed to you.");
      // Conditional update: only a PENDING request can be decided, so two decisions cannot both win.
      if (l.status !== "PENDING") return fail("CONFLICT", `Already ${l.status.toLowerCase()}.`);
      l.status = decision;
      l.decidedBy = me.id;
      l.decidedAt = d.now;
      l.note = note.trim() || undefined;
      notify(d, l.applicantId, `Leave ${decision.toLowerCase()}`, `${l.from}${l.to !== l.from ? ` to ${l.to}` : ""}${note.trim() ? ` · ${note.trim()}` : ""}`, `/${byId(d.users, l.applicantId)?.role}/leave`);
      log(d, me.id, `LEAVE_${decision}`, `leave ${id}`, nameOf(d, l.applicantId));
      return good(undefined, `Leave ${decision.toLowerCase()}.`);
    });
  },
  cancel(id: string) {
    return tx((d, me) => {
      const l = byId(d.leaves, id);
      if (!l || l.applicantId !== me.id) return fail("NOT_FOUND", "Request not found.");
      if (l.status !== "PENDING") return fail("CONFLICT", "Only a pending request can be withdrawn.");
      l.status = "CANCELLED";
      return good(undefined, "Request withdrawn.");
    });
  },
};

/* ───────────── proxy ───────────── */
export const proxies = {
  assign(sessionId: string, toTeacherId: string, reason: string) {
    return tx((d, me) => {
      const denied = need(me, "hod");
      if (denied) return denied;
      const s = byId(d.sessions, sessionId);
      const to = byId(d.users, toTeacherId);
      if (!s || !to) return fail("NOT_FOUND", "Class or teacher not found.");
      const scheduled = byId(d.users, s.scheduledTeacherId);
      if (scheduled?.deptId !== me.deptId) return fail("NOT_FOUND", "Class not found.");
      if (s.status !== "SCHEDULED" || s.date < DEMO_TODAY) return fail("INVALID", "Only an upcoming, scheduled class can receive a proxy.");
      if (s.type === "PROXY") return fail("CONFLICT", "This class already has a proxy.");
      const el = proxyEligibility(d, s, to);
      if (!el.ok) return fail("INELIGIBLE", el.reasons.join("; "));
      if (reason.trim().length < 3) return fail("VALIDATION_FAILED", "Add a short reason.");
      // The timetable slot is untouched; only this generated class changes, and both teachers stay on record.
      s.actualTeacherId = to.id;
      s.type = "PROXY";
      d.proxies.push({ id: nid(d, "px"), sessionId, fromTeacherId: s.scheduledTeacherId, toTeacherId: to.id, reason: reason.trim(), assignedBy: me.id, at: d.now });
      notify(d, to.id, "Proxy class assigned", `${subjectNameOf(d, s)} on ${s.date} at ${s.start} for ${scheduled?.name}.`, "/teacher/leave");
      notify(d, s.scheduledTeacherId, "Your class has a proxy", `${to.name} will take ${subjectNameOf(d, s)} on ${s.date}.`, "/teacher/leave");
      log(d, me.id, "PROXY_ASSIGNED", `session ${sessionId}`, `${scheduled?.name} → ${to.name}`);
      return good(undefined, `${to.name} will take this class.`);
    });
  },
};

/* ───────────── marks & assignments ───────────── */
const teaches = (d: DemoState, teacherId: string, subjectId: string, sectionId: string) => d.slots.some((sl) => sl.teacherId === teacherId && sl.subjectId === subjectId && sl.sectionId === sectionId);

export const marks = {
  save(assessmentId: string, baseVersion: number, scores: Record<string, number | null>) {
    return tx((d, me) => {
      const a = byId(d.assessments, assessmentId);
      if (!a) return fail("NOT_FOUND", "Assessment not found.");
      if (!teaches(d, me.id, a.subjectId, a.sectionId)) return fail("FORBIDDEN", "You do not teach this subject for this section.");
      if (a.published) return fail("CONFLICT", "Published marks cannot be edited here.");
      // Optimistic concurrency: a save made against a stale copy is rejected, never silently merged.
      if (a.version !== baseVersion) return fail("VERSION_CONFLICT", "These marks changed in another window. Reload to see the latest before saving.");
      for (const [sid, v] of Object.entries(scores)) {
        if (v !== null && (Number.isNaN(v) || v < 0 || v > a.max)) return fail("VALIDATION_FAILED", `Marks must be between 0 and ${a.max}.`);
        if (!(sid in a.scores)) return fail("NOT_ENROLLED", "A student in the list is not in this section.");
      }
      a.scores = { ...a.scores, ...scores };
      a.version += 1;
      log(d, me.id, "MARKS_SAVED", `assessment ${a.id}`, `version ${a.version}`);
      return good(a.version, "Marks saved.");
    });
  },
  publish(assessmentId: string) {
    return tx((d, me) => {
      const a = byId(d.assessments, assessmentId);
      if (!a) return fail("NOT_FOUND", "Assessment not found.");
      if (!teaches(d, me.id, a.subjectId, a.sectionId)) return fail("FORBIDDEN", "You do not teach this subject for this section.");
      if (a.published) return fail("CONFLICT", "Already published.");
      const missing = Object.values(a.scores).filter((v) => v === null).length;
      if (missing) return fail("INCOMPLETE", `${missing} student${missing === 1 ? " has" : "s have"} no marks yet. Enter a mark for everyone first.`);
      a.published = true;
      for (const sid of Object.keys(a.scores)) notify(d, sid, "Marks published", `${a.title} · ${byId(d.subjects, a.subjectId)?.name}`, "/student/marks");
      log(d, me.id, "MARKS_PUBLISHED", `assessment ${a.id}`, a.title);
      return good(undefined, "Marks published to students.");
    });
  },
  create(input: { sectionId: string; subjectId: string; title: string; max: number }) {
    return tx((d, me) => {
      if (!teaches(d, me.id, input.subjectId, input.sectionId)) return fail("FORBIDDEN", "You do not teach this subject for this section.");
      if (input.title.trim().length < 3) return fail("VALIDATION_FAILED", "Give the assessment a title.");
      if (!(input.max > 0 && input.max <= 1000)) return fail("VALIDATION_FAILED", "Maximum marks must be between 1 and 1000.");
      const scores: Record<string, number | null> = {};
      for (const e of d.enrollments.filter((x) => x.sectionId === input.sectionId && x.to === null)) scores[e.studentId] = null;
      const id = nid(d, "as");
      d.assessments.push({ id, subjectId: input.subjectId, sectionId: input.sectionId, title: input.title.trim(), max: input.max, weight: 1, published: false, version: 1, scores });
      return good(id, "Assessment created.");
    });
  },
};

export const assignments = {
  create(input: { sectionId: string; subjectId: string; title: string; details: string; due: string }) {
    return tx((d, me) => {
      if (!teaches(d, me.id, input.subjectId, input.sectionId)) return fail("FORBIDDEN", "You do not teach this subject for this section.");
      if (input.title.trim().length < 3) return fail("VALIDATION_FAILED", "Give the assignment a title.");
      if (!validDate(input.due) || input.due < DEMO_TODAY) return fail("VALIDATION_FAILED", "Choose a due date from today onward.");
      const completions: Record<string, { state: "NOT_VIEWED" }> = {};
      for (const e of d.enrollments.filter((x) => x.sectionId === input.sectionId && x.to === null)) completions[e.studentId] = { state: "NOT_VIEWED" };
      const id = nid(d, "asg");
      d.assignments.push({ id, sectionId: input.sectionId, subjectId: input.subjectId, title: input.title.trim(), details: input.details.trim(), due: input.due, createdBy: me.id, completions });
      for (const sid of Object.keys(completions)) notify(d, sid, "New assignment", `${input.title.trim()} · due ${input.due}`, "/student/assignments");
      log(d, me.id, "ASSIGNMENT_CREATED", `assignment ${id}`, input.title.trim());
      return good(id, "Assignment posted. Students hand it in physically; you verify completion.");
    });
  },
  view(id: string) {
    return tx((d, me) => {
      const a = byId(d.assignments, id);
      const c = a?.completions[me.id];
      if (!a || !c) return fail("NOT_FOUND", "Assignment not found.");
      if (c.state === "NOT_VIEWED") c.state = "VIEWED";
      return good();
    });
  },
  verify(id: string, studentIds: string[], confirmed: boolean) {
    return tx((d, me) => {
      const a = byId(d.assignments, id);
      if (!a || a.createdBy !== me.id) return fail("FORBIDDEN", "Only the teacher who set this assignment can verify it.");
      if (studentIds.length === 0) return fail("VALIDATION_FAILED", "Select at least one student.");
      // Bulk verification needs an explicit confirmation that the physical work was checked.
      if (studentIds.length > 1 && !confirmed) return fail("CONFIRM_REQUIRED", "Confirm that you have physically checked each submission.");
      let n = 0;
      for (const sid of studentIds) {
        const c = a.completions[sid];
        if (c && c.state !== "VERIFIED") {
          a.completions[sid] = { state: "VERIFIED", verifiedAt: d.now, verifiedBy: me.id };
          n++;
        }
      }
      if (n === 0) return fail("CONFLICT", "Those students are already verified.");
      log(d, me.id, "ASSIGNMENT_VERIFIED", `assignment ${id}`, `${n} students`);
      return good(n, `${n} submission${n === 1 ? "" : "s"} verified.`);
    });
  },
};

/* ───────────── announcements & notifications ───────────── */
export function canTarget(d: DemoState, me: User, au: Audience): string | null {
  if (me.role === "admin") return null;
  if (me.role === "student") return "Students cannot publish announcements.";
  if (me.role === "hod") {
    if (au.scope === "INSTITUTION" || au.scope === "ACADEMIC_YEAR") return "HODs can publish to their own department only.";
    if (au.scope === "DEPARTMENT" && au.deptId !== me.deptId) return "That is not your department.";
    if (au.programId && byId(d.programs, au.programId)?.deptId !== me.deptId) return "That program is not in your department.";
    if (au.sectionId && byId(d.programs, byId(d.sections, au.sectionId)?.programId)?.deptId !== me.deptId) return "That section is not in your department.";
    return null;
  }
  if (au.scope !== "SECTION" || !au.sectionId) return "Teachers can announce to sections they teach or coordinate.";
  const ok = d.slots.some((sl) => sl.teacherId === me.id && sl.sectionId === au.sectionId) || coordinatedSections(d, me.id).includes(au.sectionId);
  return ok ? null : "You do not teach that section.";
}
export const announcements = {
  publish(input: { title: string; body: string; audience: Audience }) {
    return tx((d, me) => {
      if (input.title.trim().length < 3) return fail("VALIDATION_FAILED", "Add a title.");
      if (input.body.trim().length < 5) return fail("VALIDATION_FAILED", "Write the message.");
      if (input.audience.roles.length === 0) return fail("VALIDATION_FAILED", "Choose who should receive it.");
      const denied = canTarget(d, me, input.audience);
      if (denied) return fail("FORBIDDEN", denied);
      const a = { id: nid(d, "an"), title: input.title.trim(), body: input.body.trim(), authorId: me.id, createdAt: d.now, audience: input.audience };
      d.announcements.unshift(a);
      let n = 0;
      for (const u of d.users) {
        if (u.id !== me.id && u.status === "ACTIVE" && audienceMatches(d, a, u)) {
          notify(d, u.id, a.title, a.body.slice(0, 90), `/${u.role}/announcements`);
          n++;
        }
      }
      log(d, me.id, "ANNOUNCEMENT_PUBLISHED", `announcement ${a.id}`, `${n} recipients`);
      return good(a.id, `Published. ${n} ${n === 1 ? "person was" : "people were"} notified.`);
    });
  },
};
export const notifications = {
  read(id: string) {
    return tx((d, me) => {
      const n = d.notifications.find((x) => x.id === id && x.userId === me.id);
      if (n) n.read = true;
      return good();
    });
  },
  readAll() {
    return tx((d, me) => {
      d.notifications.forEach((n) => {
        if (n.userId === me.id) n.read = true;
      });
      return good();
    });
  },
};

/* ───────────── admin: structure, people, enrollment, settings ───────────── */
const dupCode = (list: { code: string }[], v: string) => list.some((x) => x.code.toLowerCase() === v.toLowerCase());
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const admin = {
  createDepartment(code: string, name: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      code = code.trim().toUpperCase();
      if (!/^[A-Z0-9-]{2,12}$/.test(code)) return fail("VALIDATION_FAILED", "Code: 2–12 letters or digits.");
      if (name.trim().length < 3) return fail("VALIDATION_FAILED", "Give the department a name.");
      if (dupCode(d.departments, code)) return fail("CONFLICT", "A department with that code already exists.");
      d.departments.push({ id: nid(d, "d"), code, name: name.trim(), hodId: null, active: true });
      log(d, me.id, "DEPARTMENT_CREATED", code, name.trim());
      return good(undefined, "Department added.");
    });
  },
  setHod(deptId: string, userId: string | null) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const dept = byId(d.departments, deptId);
      if (!dept) return fail("NOT_FOUND", "Department not found.");
      if (userId) {
        const u = byId(d.users, userId);
        if (!u || u.role !== "hod" || u.deptId !== deptId || u.status !== "ACTIVE") return fail("VALIDATION_FAILED", "Choose an active HOD of this department.");
        if (d.departments.some((x) => x.id !== deptId && x.hodId === userId)) return fail("CONFLICT", "That person already heads another department.");
      }
      dept.hodId = userId;
      log(d, me.id, "HOD_ASSIGNED", dept.code, nameOf(d, userId));
      return good(undefined, "Head of department updated.");
    });
  },
  createProgram(input: { deptId: string; code: string; name: string; semesters: number }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const code = input.code.trim().toUpperCase();
      if (!byId(d.departments, input.deptId)) return fail("VALIDATION_FAILED", "Choose a department.");
      if (!/^[A-Z0-9-]{2,16}$/.test(code)) return fail("VALIDATION_FAILED", "Code: 2–16 letters, digits or dashes.");
      if (input.name.trim().length < 3) return fail("VALIDATION_FAILED", "Give the program a name.");
      if (!(input.semesters >= 1 && input.semesters <= 12)) return fail("VALIDATION_FAILED", "Semesters must be between 1 and 12.");
      if (dupCode(d.programs, code)) return fail("CONFLICT", "A program with that code already exists.");
      d.programs.push({ id: nid(d, "p"), deptId: input.deptId, code, name: input.name.trim(), semesters: input.semesters, active: true });
      log(d, me.id, "PROGRAM_CREATED", code, input.name.trim());
      return good(undefined, "Program added.");
    });
  },
  createYear(input: { label: string; start: string; end: string }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      if (!input.label.trim()) return fail("VALIDATION_FAILED", "Give the year a label, e.g. 2027-28.");
      if (!validDate(input.start) || !validDate(input.end)) return fail("VALIDATION_FAILED", "Choose valid dates.");
      if (input.end <= input.start) return fail("VALIDATION_FAILED", "The end date must be after the start date.");
      if (d.years.some((y) => y.label.toLowerCase() === input.label.trim().toLowerCase())) return fail("CONFLICT", "An academic year with that label already exists.");
      if (d.years.some((y) => y.start <= input.end && input.start <= y.end)) return fail("CONFLICT", "That academic year overlaps an existing one.");
      d.years.push({ id: nid(d, "y"), label: input.label.trim(), start: input.start, end: input.end, current: false });
      return good(undefined, "Academic year added.");
    });
  },
  setCurrentYear(id: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      if (!byId(d.years, id)) return fail("NOT_FOUND", "Academic year not found.");
      // Only a flag moves. Classes, enrollments and attendance keep pointing at their own year.
      d.years.forEach((y) => (y.current = y.id === id));
      log(d, me.id, "CURRENT_YEAR_CHANGED", id, byId(d.years, id)!.label);
      return good(undefined, "Current academic year changed. Past records are untouched.");
    });
  },
  createSection(input: { programId: string; yearId: string; semester: number; label: string; capacity: number }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const prog = byId(d.programs, input.programId);
      if (!prog || !byId(d.years, input.yearId)) return fail("VALIDATION_FAILED", "Choose a program and academic year.");
      if (!(input.semester >= 1 && input.semester <= prog.semesters)) return fail("VALIDATION_FAILED", `${prog.code} has ${prog.semesters} semesters.`);
      if (!input.label.trim()) return fail("VALIDATION_FAILED", "Give the section a label, e.g. A.");
      if (!(input.capacity >= 1 && input.capacity <= 500)) return fail("VALIDATION_FAILED", "Capacity must be between 1 and 500.");
      if (d.sections.some((x) => x.programId === input.programId && x.yearId === input.yearId && x.semester === input.semester && x.label.toLowerCase() === input.label.trim().toLowerCase())) {
        return fail("CONFLICT", "That section already exists.");
      }
      d.sections.push({ id: nid(d, "sec"), programId: input.programId, yearId: input.yearId, semester: input.semester, label: input.label.trim(), capacity: input.capacity, active: true });
      return good(undefined, "Section added.");
    });
  },
  setCapacity(sectionId: string, capacity: number) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const sec = byId(d.sections, sectionId);
      if (!sec) return fail("NOT_FOUND", "Section not found.");
      const used = sectionSeatsUsed(d, sectionId);
      if (!(capacity >= 1 && capacity <= 500)) return fail("VALIDATION_FAILED", "Capacity must be between 1 and 500.");
      if (capacity < used) return fail("CONFLICT", `${used} students are enrolled; capacity cannot go below that.`);
      sec.capacity = capacity;
      return good(undefined, "Capacity updated.");
    });
  },
  createSubject(input: { programId: string; semester: number; code: string; name: string; credits: number }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const prog = byId(d.programs, input.programId);
      const code = input.code.trim().toUpperCase();
      if (!prog) return fail("VALIDATION_FAILED", "Choose a program.");
      if (!(input.semester >= 1 && input.semester <= prog.semesters)) return fail("VALIDATION_FAILED", `${prog.code} has ${prog.semesters} semesters.`);
      if (!/^[A-Z0-9-]{2,16}$/.test(code)) return fail("VALIDATION_FAILED", "Code: 2–16 letters, digits or dashes.");
      if (input.name.trim().length < 3) return fail("VALIDATION_FAILED", "Give the subject a name.");
      if (d.subjects.some((s) => s.programId === input.programId && s.code === code)) return fail("CONFLICT", "That subject code already exists in this program.");
      d.subjects.push({ id: nid(d, "sub"), programId: input.programId, semester: input.semester, code, name: input.name.trim(), credits: input.credits, active: true });
      return good(undefined, "Subject added.");
    });
  },
  createRoom(input: { code: string; name: string; capacity: number }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const code = input.code.trim().toUpperCase();
      if (!/^[A-Z0-9-]{1,16}$/.test(code)) return fail("VALIDATION_FAILED", "Code: 1–16 letters, digits or dashes.");
      if (dupCode(d.rooms, code)) return fail("CONFLICT", "A room with that code already exists.");
      if (!(input.capacity >= 1)) return fail("VALIDATION_FAILED", "Capacity must be at least 1.");
      d.rooms.push({ id: nid(d, "r"), code, name: input.name.trim() || code, capacity: input.capacity });
      return good(undefined, "Room added.");
    });
  },
  setActive(entity: "departments" | "programs" | "subjects" | "sections", id: string, active: boolean) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const row = (d[entity] as { id: string; active: boolean }[]).find((x) => x.id === id);
      if (!row) return fail("NOT_FOUND", "Not found.");
      row.active = active; // never deleted: history keeps pointing at it
      log(d, me.id, active ? "ACTIVATED" : "DEACTIVATED", `${entity} ${id}`, "");
      return good(undefined, active ? "Activated." : "Deactivated. History is preserved.");
    });
  },
  createUser(input: { role: "student" | "teacher" | "hod"; name: string; email: string; roll?: string; programId?: string; deptId?: string }) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const email = input.email.trim().toLowerCase();
      if (input.name.trim().length < 3) return fail("VALIDATION_FAILED", "Enter the full name.");
      if (!EMAIL.test(email)) return fail("VALIDATION_FAILED", "Enter a valid email.");
      if (d.users.some((u) => u.email === email)) return fail("CONFLICT", "A user with that email already exists.");
      const id = nid(d, input.role === "student" ? "st" : "t");
      if (input.role === "student") {
        if (!byId(d.programs, input.programId)) return fail("VALIDATION_FAILED", "Choose a program.");
        if (!input.roll?.trim()) return fail("VALIDATION_FAILED", "Enter a roll number.");
        if (d.users.some((u) => u.roll?.toLowerCase() === input.roll!.trim().toLowerCase())) return fail("CONFLICT", "That roll number is already assigned.");
        d.users.push({ id, name: input.name.trim(), email, role: "student", status: "ACTIVE", roll: input.roll.trim(), programId: input.programId });
      } else {
        if (!byId(d.departments, input.deptId)) return fail("VALIDATION_FAILED", "Choose a department.");
        d.users.push({ id, name: input.name.trim(), email, role: input.role, status: "ACTIVE", deptId: input.deptId });
      }
      log(d, me.id, "USER_CREATED", `user ${id}`, input.role);
      return good(id, "Account created. In the real system a temporary password is emailed.");
    });
  },
  setStatus(userId: string, status: UserStatus) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const u = byId(d.users, userId);
      if (!u) return fail("NOT_FOUND", "User not found.");
      if (u.id === me.id && status !== "ACTIVE") return fail("CONFLICT", "You cannot suspend or deactivate your own account.");
      if (u.role === "admin" && status !== "ACTIVE" && d.users.filter((x) => x.role === "admin" && x.status === "ACTIVE").length <= 1) {
        return fail("CONFLICT", "Cannot disable the last active administrator.");
      }
      u.status = status;
      if (status !== "ACTIVE") d.authSessions = d.authSessions.filter((x) => x.userId !== userId); // access ends immediately
      log(d, me.id, "USER_STATUS_CHANGED", `user ${userId}`, status);
      return good(undefined, status === "ACTIVE" ? "Account reactivated." : "Account disabled and all sessions ended.");
    });
  },
  importStudents(rows: { name: string; email: string; roll: string; programCode: string }[], dryRun: boolean) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const errors: { row: number; message: string }[] = [];
      const seenE = new Set<string>();
      const seenR = new Set<string>();
      rows.forEach((r, i) => {
        const e: string[] = [];
        const email = (r.email ?? "").trim().toLowerCase();
        const roll = (r.roll ?? "").trim().toLowerCase();
        if ((r.name ?? "").trim().length < 3) e.push("name is too short");
        if (!EMAIL.test(email)) e.push("email is not valid");
        if (!roll) e.push("roll number is missing");
        if (!d.programs.some((p) => p.code === (r.programCode ?? "").trim().toUpperCase() && p.active)) e.push(`unknown or inactive program "${r.programCode}"`);
        if (d.users.some((u) => u.email === email)) e.push("email already exists");
        if (roll && d.users.some((u) => u.roll?.toLowerCase() === roll)) e.push("roll number already assigned");
        if (seenE.has(email)) e.push("email repeats an earlier row");
        if (roll && seenR.has(roll)) e.push("roll number repeats an earlier row");
        seenE.add(email);
        seenR.add(roll);
        if (e.length) errors.push({ row: i + 1, message: e.join("; ") });
      });
      // All-or-nothing: one bad row blocks the whole file.
      if (errors.length || dryRun) return good({ ok: errors.length === 0, errors, created: 0 });
      for (const r of rows) {
        const prog = d.programs.find((p) => p.code === r.programCode.trim().toUpperCase())!;
        d.users.push({ id: nid(d, "st"), name: r.name.trim(), email: r.email.trim().toLowerCase(), role: "student", status: "ACTIVE", roll: r.roll.trim(), programId: prog.id });
      }
      log(d, me.id, "STUDENTS_IMPORTED", "import", `${rows.length} students`);
      return good({ ok: true, errors: [], created: rows.length }, `${rows.length} students created.`);
    });
  },
  enroll(studentId: string, sectionId: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const sec = byId(d.sections, sectionId);
      const st = byId(d.users, studentId);
      if (!sec || !st || st.role !== "student") return fail("NOT_FOUND", "Student or section not found.");
      if (!sec.active) return fail("CONFLICT", "That section is not active.");
      if (st.programId !== sec.programId) return fail("VALIDATION_FAILED", "The student and section belong to different programs.");
      if (st.status !== "ACTIVE") return fail("CONFLICT", "The student's account is not active.");
      if (currentSectionOf(d, studentId)) return fail("CONFLICT", "The student is already in a section. Use transfer.");
      // Capacity is checked inside the same transaction as the insert, so the last seat cannot be given twice.
      if (sectionSeatsUsed(d, sectionId) >= sec.capacity) return fail("SECTION_FULL", "This section has no free seats.");
      d.enrollments.push({ id: nid(d, "e"), studentId, sectionId, from: DEMO_TODAY, to: null });
      log(d, me.id, "ENROLLED", `user ${studentId}`, sectionLabel(d, sectionId));
      return good(undefined, `${st.name} enrolled.`);
    });
  },
  transfer(studentId: string, toSectionId: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const to = byId(d.sections, toSectionId);
      const st = byId(d.users, studentId);
      const open = d.enrollments.find((e) => e.studentId === studentId && e.to === null);
      if (!to || !st || !open) return fail("NOT_FOUND", "Student or section not found.");
      if (open.sectionId === toSectionId) return fail("CONFLICT", "The student is already in that section.");
      if (st.programId !== to.programId) return fail("VALIDATION_FAILED", "The student and section belong to different programs.");
      if (sectionSeatsUsed(d, toSectionId) >= to.capacity) return fail("SECTION_FULL", "The target section has no free seats.");
      if (open.from >= DEMO_TODAY) return fail("CONFLICT", "The current enrollment started today; end it instead.");
      // History is kept: the old row gets an end date and a new row starts the same day.
      open.to = DEMO_TODAY;
      d.enrollments.push({ id: nid(d, "e"), studentId, sectionId: toSectionId, from: DEMO_TODAY, to: null });
      log(d, me.id, "TRANSFERRED", `user ${studentId}`, `${sectionLabel(d, open.sectionId)} → ${sectionLabel(d, toSectionId)}`);
      return good(undefined, `${st.name} moved. Past attendance stays with the old section.`);
    });
  },
  assignCoordinator(sectionId: string, teacherId: string) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const sec = byId(d.sections, sectionId);
      const t = byId(d.users, teacherId);
      if (!sec || !t) return fail("NOT_FOUND", "Section or teacher not found.");
      if (!["teacher", "hod"].includes(t.role) || t.status !== "ACTIVE") return fail("VALIDATION_FAILED", "Choose an active teacher.");
      if (t.deptId !== byId(d.programs, sec.programId)?.deptId) return fail("VALIDATION_FAILED", "A coordinator must teach in the section's department.");
      const active = d.coordinators.find((c) => c.sectionId === sectionId && c.to === null);
      if (active?.teacherId === teacherId) return fail("CONFLICT", "That teacher is already the coordinator.");
      if (active) active.to = DEMO_TODAY; // exactly one active coordinator per section
      d.coordinators.push({ id: nid(d, "cc"), sectionId, teacherId, from: DEMO_TODAY, to: null });
      notify(d, teacherId, "You are now a class coordinator", sectionLabel(d, sectionId), "/teacher/coordinator");
      log(d, me.id, "COORDINATOR_ASSIGNED", `section ${sectionId}`, t.name);
      return good(undefined, `${t.name} is now the coordinator.`);
    });
  },
  updateSettings(patch: Partial<Settings>) {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      const next: Settings = { ...d.settings, ...patch, weights: { ...d.settings.weights, ...patch.weights } };
      const sum = next.weights.attendance + next.weights.academics + next.weights.assignments;
      if (sum !== 100) return fail("VALIDATION_FAILED", `Playground weights must add up to 100 (currently ${sum}).`);
      if (!(next.lockWindowHours >= 1 && next.lockWindowHours <= 168)) return fail("VALIDATION_FAILED", "The lock window must be between 1 and 168 hours.");
      if (!(next.maxDevices >= 1 && next.maxDevices <= 5)) return fail("VALIDATION_FAILED", "Devices per student must be between 1 and 5.");
      if (!(next.minSessions >= 1 && next.minEnrolledDays >= 0)) return fail("VALIDATION_FAILED", "Check the Playground eligibility numbers.");
      d.settings = next;
      log(d, me.id, "SETTINGS_CHANGED", "settings", Object.keys(patch).join(", "));
      return good(undefined, "Settings saved.");
    });
  },
  publishLeaderboard() {
    return tx((d, me) => {
      const denied = need(me, "admin");
      if (denied) return denied;
      // The snapshot is built completely first, then swapped in as one value: readers never see half of it.
      const next: Record<string, number> = {};
      for (const u of d.users.filter((x) => x.role === "student")) {
        const row = leaderboard(d, u.id).find((r) => r.studentId === u.id);
        if (row?.rank) next[u.id] = row.rank;
      }
      d.previousRanks = next;
      log(d, me.id, "LEADERBOARD_PUBLISHED", "playground", `${Object.keys(next).length} ranked`);
      return good(undefined, "Leaderboard snapshot published. Rank movement now compares against it.");
    });
  },
  setOptOut(optOut: boolean) {
    return tx((d, me) => {
      const u = byId(d.users, me.id)!;
      u.optOutLeaderboard = optOut;
      return good(undefined, optOut ? "You are hidden from the leaderboard." : "You are on the leaderboard.");
    });
  },
};

/* ───────────── timetable ───────────── */
export const slotsApi = {
  create(input: { sectionId: string; subjectId: string; teacherId: string; roomId: string; day: 0 | 1 | 2 | 3 | 4; start: string; end: string; kind: "Lecture" | "Lab" }) {
    return tx((d, me) => {
      const denied = need(me, "hod", "admin");
      if (denied) return denied;
      const sec = byId(d.sections, input.sectionId);
      if (!sec) return fail("NOT_FOUND", "Section not found.");
      const dept = byId(d.programs, sec.programId)?.deptId;
      if (me.role === "hod" && dept !== me.deptId) return fail("NOT_FOUND", "Section not found.");
      if (input.end <= input.start) return fail("VALIDATION_FAILED", "The end time must be after the start time.");
      const teacher = byId(d.users, input.teacherId);
      if (!teacher || teacher.deptId !== dept) return fail("VALIDATION_FAILED", "Choose a teacher from this department.");
      const conflicts = slotConflicts(d, input);
      if (conflicts.length) return fail("CONFLICT", conflicts.map((c) => c.message).join(" "));
      const id = nid(d, "sl");
      d.slots.push({ id, ...input });
      // Only future classes are generated; historical ones are never rewritten.
      let n = 0;
      for (let date = DEMO_TODAY; date <= "2026-12-18"; date = addDays(date, 1)) {
        const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
        if (wd !== input.day) continue;
        d.sessions.push({ id: `s-${date}-${id}`, slotId: id, sectionId: input.sectionId, subjectId: input.subjectId, roomId: input.roomId, date, start: input.start, end: input.end, scheduledTeacherId: input.teacherId, actualTeacherId: input.teacherId, type: "REGULAR", status: "SCHEDULED" });
        n++;
      }
      log(d, me.id, "SLOT_CREATED", `slot ${id}`, `${n} classes generated`);
      return good(id, `Added. ${n} upcoming classes were generated; past classes are unchanged.`);
    });
  },
};

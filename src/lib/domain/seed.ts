import type { AttendanceRecord, ClassSession, DemoState, Slot, SessionStatus, Assessment, Assignment, Enrollment, User } from "./types";
import { addDays, DEMO_NOW, DEMO_TODAY, weekday } from "./dates";

export const DEMO_PASSWORD = "Demo@2026pass";

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "");

const STUDENTS_A = [
  ["CSE22001", "Ishaan Verma"], ["CSE22002", "Diya Sharma"], ["CSE22003", "Kabir Singh"], ["CSE22004", "Ananya Gupta"],
  ["CSE22005", "Rohan Patil"], ["CSE22006", "Sneha Reddy"], ["CSE22007", "Arjun Nambiar"], ["CSE22008", "Tanvi Joshi"],
  ["CSE22009", "Yash Chauhan"], ["CSE22010", "Nisha Menon"], ["CSE22011", "Vihaan Kapoor"], ["CSE22012", "Pooja Bhatt"],
  ["CSE22013", "Dev Malhotra"], ["CSE22014", "Aarav Mehta"], ["CSE22015", "Riya Das"], ["CSE22016", "Samar Ali"],
] as const;
const STUDENTS_B = [
  ["CSE22101", "Meghna Rao"], ["CSE22102", "Harsh Vardhan"], ["CSE22103", "Isha Banerjee"], ["CSE22104", "Neel Shah"],
  ["CSE22105", "Kavya Pillai"], ["CSE22106", "Aditya Kulkarni"], ["CSE22107", "Zoya Khan"], ["CSE22108", "Tarun Bose"],
] as const;
const STUDENTS_ECE = [["ECE22031", "Kunal Arora"], ["ECE22032", "Lavanya Iyer"], ["ECE22033", "Omkar Jadhav"]] as const;

const TEACHERS: [string, string, string, string][] = [
  ["t-meera", "Dr. Meera Iyer", "EMP-1042", "d-cse"],
  ["t-sanjay", "Prof. Sanjay Kulkarni", "EMP-0988", "d-cse"],
  ["t-farah", "Dr. Farah Khan", "EMP-1103", "d-cse"],
  ["t-vikram", "Prof. Vikram Desai", "EMP-0764", "d-cse"],
  ["t-priya", "Dr. Priya Menon", "EMP-0912", "d-cse"],
  ["t-ece1", "Dr. Suresh Naik", "EMP-0655", "d-ece"],
];

export function buildSeed(): DemoState {
  const users: User[] = [
    { id: "a-ananya", name: "Ananya Rao", email: "ananya.rao@gunivan.example", role: "admin", status: "ACTIVE" },
    { id: "h-rajiv", name: "Prof. Rajiv Nair", email: "rajiv.nair@gunivan.example", role: "hod", status: "ACTIVE", deptId: "d-cse" },
    { id: "h-anil", name: "Prof. Anil Deshmukh", email: "anil.deshmukh@gunivan.example", role: "hod", status: "ACTIVE", deptId: "d-ece" },
    ...TEACHERS.map(([id, name, , deptId]) => ({ id, name, email: `${slug(name.replace(/^(Dr|Prof)\./, ""))}@gunivan.example`, role: "teacher" as const, status: "ACTIVE" as const, deptId })),
    ...STUDENTS_A.map(([roll, name]) => ({ id: `st-${roll}`, name, email: `${slug(name)}@gunivan.example`, role: "student" as const, status: "ACTIVE" as const, roll, programId: "p-cse" })),
    ...STUDENTS_B.map(([roll, name]) => ({ id: `st-${roll}`, name, email: `${slug(name)}@gunivan.example`, role: "student" as const, status: "ACTIVE" as const, roll, programId: "p-cse" })),
    ...STUDENTS_ECE.map(([roll, name]) => ({ id: `st-${roll}`, name, email: `${slug(name)}@gunivan.example`, role: "student" as const, status: "ACTIVE" as const, roll, programId: "p-ece" })),
  ];
  users.find((u) => u.id === "st-CSE22006")!.status = "SUSPENDED";

  const enrollments: Enrollment[] = [
    ...STUDENTS_A.map(([roll]) => ({ id: `e-${roll}`, studentId: `st-${roll}`, sectionId: "sec-a", from: roll === "CSE22016" ? "2026-11-16" : "2026-07-20", to: null })),
    ...STUDENTS_B.map(([roll]) => ({ id: `e-${roll}`, studentId: `st-${roll}`, sectionId: "sec-b", from: "2026-07-20", to: null })),
    ...STUDENTS_ECE.map(([roll]) => ({ id: `e-${roll}`, studentId: `st-${roll}`, sectionId: "sec-e", from: "2026-07-20", to: null })),
  ];
  // Samar transferred in from section B: his earlier enrollment is history, not deleted.
  enrollments.push({ id: "e-CSE22016-old", studentId: "st-CSE22016", sectionId: "sec-b", from: "2026-07-20", to: "2026-11-16" });

  const slots: Slot[] = [];
  const add = (sec: string, day: 0 | 1 | 2 | 3 | 4, start: string, end: string, subj: string, teacher: string, room: string, kind: "Lecture" | "Lab" = "Lecture") =>
    slots.push({ id: `sl-${slots.length + 1}`, sectionId: sec, subjectId: subj, teacherId: teacher, roomId: room, day, start, end, kind });
  add("sec-a", 0, "09:00", "10:00", "sub-ds", "t-meera", "r-b204");
  add("sec-a", 0, "10:00", "11:00", "sub-dbms", "t-sanjay", "r-b204");
  add("sec-a", 0, "11:30", "13:30", "sub-dbms", "t-sanjay", "r-lab3", "Lab");
  add("sec-a", 1, "09:00", "10:00", "sub-os", "t-farah", "r-b204");
  add("sec-a", 1, "10:00", "11:00", "sub-dm", "t-priya", "r-b204");
  add("sec-a", 1, "11:30", "12:30", "sub-cn", "t-vikram", "r-b204");
  add("sec-a", 2, "09:00", "10:00", "sub-se", "t-meera", "r-b204");
  add("sec-a", 2, "10:00", "12:00", "sub-ds", "t-meera", "r-lab1", "Lab");
  add("sec-a", 2, "14:00", "15:00", "sub-dm", "t-priya", "r-b204");
  add("sec-a", 3, "09:00", "10:00", "sub-ds", "t-meera", "r-b204");
  add("sec-a", 3, "10:00", "11:00", "sub-os", "t-farah", "r-b204");
  add("sec-a", 3, "11:30", "12:30", "sub-cn", "t-vikram", "r-b204");
  add("sec-a", 3, "14:00", "16:00", "sub-os", "t-farah", "r-lab2", "Lab");
  add("sec-a", 4, "09:00", "10:00", "sub-dbms", "t-sanjay", "r-b204");
  add("sec-a", 4, "10:00", "11:00", "sub-se", "t-meera", "r-b204");
  add("sec-a", 4, "11:30", "12:30", "sub-dm", "t-priya", "r-b204");
  add("sec-b", 0, "10:00", "11:00", "sub-se", "t-meera", "r-b205");
  add("sec-b", 1, "09:00", "10:00", "sub-cn", "t-vikram", "r-b205");
  add("sec-b", 2, "10:00", "11:00", "sub-dbms", "t-sanjay", "r-b205");
  add("sec-b", 3, "09:00", "10:00", "sub-dm", "t-priya", "r-b205");
  add("sec-b", 4, "09:00", "10:00", "sub-os", "t-farah", "r-b205");

  // ── Sessions: every weekday from 2 Nov to 18 Dec; past ones are submitted/locked, today onward are scheduled.
  const sessions: ClassSession[] = [];
  const HOLIDAYS = new Set(["2026-11-11"]);
  const R = rng("sessions");
  for (let date = "2026-11-02"; date <= "2026-12-18"; date = addDays(date, 1)) {
    const wd = weekday(date);
    if (wd > 4 || HOLIDAYS.has(date)) continue;
    for (const sl of slots.filter((s) => s.day === wd)) {
      let status: SessionStatus = "SCHEDULED";
      let submittedAt: string | undefined;
      let cancelReason: string | undefined;
      if (date < DEMO_TODAY) {
        const roll = R();
        if (roll < 0.03) { status = "CANCELLED"; cancelReason = "Teacher unavailable — class cancelled."; }
        else if (roll < 0.05) status = "MISSED";
        else { status = date <= "2026-11-30" ? "LOCKED" : "SUBMITTED"; submittedAt = `${date}T${sl.end}:00+05:30`; }
      }
      sessions.push({
        id: `s-${date}-${sl.id}`, slotId: sl.id, sectionId: sl.sectionId, subjectId: sl.subjectId, roomId: sl.roomId, date,
        start: sl.start, end: sl.end, scheduledTeacherId: sl.teacherId, actualTeacherId: sl.teacherId, type: "REGULAR", status, submittedAt, cancelReason,
      });
    }
  }

  // ── Attendance for submitted/locked sessions, from enrollment history (never from today's enrollment alone).
  const attendance: AttendanceRecord[] = [];
  const propensity = new Map<string, number>();
  users.filter((u) => u.role === "student").forEach((u, i) => propensity.set(u.id, u.id === "st-CSE22014" ? 0.9 : 0.74 + ((i * 37) % 22) / 100));
  const FORCED: Record<string, "ABSENT" | "EXCUSED"> = {
    "st-CSE22014|s-2026-12-01-sl-4": "ABSENT",
    "st-CSE22014|s-2026-11-19-sl-10": "EXCUSED",
    "st-CSE22002|s-2026-11-30-sl-1": "ABSENT",
    "st-CSE22005|s-2026-11-26-sl-12": "ABSENT",
    "st-CSE22007|s-2026-11-19-sl-10": "ABSENT",
  };
  for (const s of sessions) {
    if (s.status !== "SUBMITTED" && s.status !== "LOCKED") continue;
    for (const e of enrollments) {
      if (e.sectionId !== s.sectionId || e.from > s.date || (e.to !== null && e.to <= s.date)) continue;
      const rr = rng(`${s.id}|${e.studentId}`)();
      const key = `${e.studentId}|${s.id}`;
      const p = propensity.get(e.studentId) ?? 0.8;
      const status = FORCED[key] ?? (rr < p ? "PRESENT" : rr < p + 0.03 ? "EXCUSED" : "ABSENT");
      attendance.push({ sessionId: s.id, studentId: e.studentId, status, source: status === "ABSENT" ? "AUTO_ABSENT" : "SEED", by: s.scheduledTeacherId, at: s.submittedAt ?? DEMO_NOW });
    }
  }

  // ── Assessments (published) and an unpublished one for the marks demo.
  const assessments: Assessment[] = [];
  const subjectIds = ["sub-ds", "sub-dbms", "sub-os", "sub-cn", "sub-se", "sub-dm"];
  const aarav = [86, 91, 74, 85, 92, 68];
  for (const sec of ["sec-a", "sec-b"]) {
    subjectIds.forEach((sub, i) => {
      const scores: Record<string, number | null> = {};
      for (const e of enrollments.filter((x) => x.sectionId === sec && x.to === null)) {
        scores[e.studentId] = e.studentId === "st-CSE22014" ? aarav[i]! : Math.round(48 + rng(`${sub}${e.studentId}`)() * 47);
      }
      assessments.push({ id: `as-${sec}-${sub}-mid`, subjectId: sub, sectionId: sec, title: "Mid-semester exam", max: 100, weight: 1, published: true, version: 1, scores });
    });
  }
  const ut: Record<string, number | null> = {};
  STUDENTS_A.forEach(([roll], i) => (ut[`st-${roll}`] = i < 6 ? Math.round(10 + rng(roll)() * 9) : null));
  assessments.push({ id: "as-sec-a-sub-ds-ut2", subjectId: "sub-ds", sectionId: "sec-a", title: "Unit test 2", max: 20, weight: 0.5, published: false, version: 1, scores: ut });

  // ── Assignments (physical submission; the teacher verifies).
  const assignments: Assignment[] = [];
  const mk = (id: string, sec: string, sub: string, title: string, details: string, due: string, by: string, states: Record<string, "VIEWED" | "VERIFIED">, studentIds: string[]) => {
    const completions: Assignment["completions"] = {};
    for (const sid of studentIds) {
      const st = states[sid];
      completions[sid] = st === "VERIFIED" ? { state: "VERIFIED", verifiedAt: "2026-11-28T16:00:00+05:30", verifiedBy: by } : st === "VIEWED" ? { state: "VIEWED" } : { state: "NOT_VIEWED" };
    }
    assignments.push({ id, subjectId: sub, sectionId: sec, title, details, due, createdBy: by, completions });
  };
  const idsA = STUDENTS_A.map(([r]) => `st-${r}`);
  const verifiedSome = (n: number) => Object.fromEntries(idsA.slice(0, n).map((id) => [id, "VERIFIED" as const]));
  mk("asg-1", "sec-a", "sub-ds", "Linked list problem set", "Solve problems 1–8 from the handout. Submit the written solutions in class.", "2026-11-27", "t-meera", { ...verifiedSome(13), "st-CSE22014": "VERIFIED" }, idsA);
  mk("asg-2", "sec-a", "sub-dbms", "ER diagram for a library", "Draw an ER diagram and convert it to relational schema. Hand in the notebook.", "2026-12-05", "t-sanjay", { "st-CSE22014": "VIEWED", "st-CSE22001": "VERIFIED" }, idsA);
  mk("asg-3", "sec-a", "sub-os", "Scheduling algorithms worksheet", "FCFS, SJF and Round Robin worked examples.", "2026-12-08", "t-farah", {}, idsA);
  mk("asg-4", "sec-a", "sub-se", "SRS for the mini project", "Submit a printed SRS (max 10 pages) to your project guide.", "2026-12-12", "t-meera", { "st-CSE22014": "VIEWED" }, idsA);
  mk("asg-5", "sec-b", "sub-cn", "Subnetting exercises", "Complete the 10 subnetting problems.", "2026-12-06", "t-vikram", {}, STUDENTS_B.map(([r]) => `st-${r}`));

  return {
    now: DEMO_NOW,
    users,
    departments: [
      { id: "d-cse", code: "CSE", name: "Computer Science & Engineering", hodId: "h-rajiv", active: true },
      { id: "d-ece", code: "ECE", name: "Electronics & Communication", hodId: "h-anil", active: true },
    ],
    programs: [
      { id: "p-cse", deptId: "d-cse", code: "BTECH-CSE", name: "B.Tech Computer Science", semesters: 8, active: true },
      { id: "p-ece", deptId: "d-ece", code: "BTECH-ECE", name: "B.Tech Electronics", semesters: 8, active: true },
    ],
    years: [
      { id: "y-2526", label: "2025-26", start: "2025-07-14", end: "2026-05-31", current: false },
      { id: "y-2627", label: "2026-27", start: "2026-07-15", end: "2027-05-31", current: true },
    ],
    sections: [
      { id: "sec-a", programId: "p-cse", yearId: "y-2627", semester: 5, label: "A", capacity: 60, active: true },
      { id: "sec-b", programId: "p-cse", yearId: "y-2627", semester: 5, label: "B", capacity: 12, active: true },
      { id: "sec-e", programId: "p-ece", yearId: "y-2627", semester: 5, label: "A", capacity: 60, active: true },
    ],
    subjects: [
      { id: "sub-ds", programId: "p-cse", semester: 5, code: "CS301", name: "Data Structures", credits: 4, active: true },
      { id: "sub-dbms", programId: "p-cse", semester: 5, code: "CS302", name: "Database Management", credits: 4, active: true },
      { id: "sub-os", programId: "p-cse", semester: 5, code: "CS303", name: "Operating Systems", credits: 4, active: true },
      { id: "sub-cn", programId: "p-cse", semester: 5, code: "CS304", name: "Computer Networks", credits: 3, active: true },
      { id: "sub-se", programId: "p-cse", semester: 5, code: "CS305", name: "Software Engineering", credits: 3, active: true },
      { id: "sub-dm", programId: "p-cse", semester: 5, code: "MA301", name: "Discrete Mathematics", credits: 3, active: true },
    ],
    rooms: [
      { id: "r-b204", code: "B-204", name: "Classroom B-204", capacity: 60 },
      { id: "r-b205", code: "B-205", name: "Classroom B-205", capacity: 60 },
      { id: "r-lab1", code: "LAB-1", name: "Programming Lab 1", capacity: 40 },
      { id: "r-lab2", code: "LAB-2", name: "Systems Lab", capacity: 40 },
      { id: "r-lab3", code: "LAB-3", name: "Database Lab", capacity: 40 },
    ],
    enrollments,
    coordinators: [
      { id: "cc-1", sectionId: "sec-a", teacherId: "t-meera", from: "2026-07-20", to: null },
      { id: "cc-2", sectionId: "sec-b", teacherId: "t-sanjay", from: "2026-07-20", to: null },
    ],
    slots,
    sessions,
    attendance,
    devices: [
      { id: "dev-aarav-1", studentId: "st-CSE22014", label: "Pixel 7 · Chrome", registeredAt: "2026-08-01T10:00:00+05:30" },
      ...STUDENTS_A.filter(([r]) => r !== "CSE22014").map(([r], i) => ({ id: `dev-${r}`, studentId: `st-${r}`, label: i % 2 ? "iPhone · Safari" : "Android · Chrome", registeredAt: "2026-08-02T10:00:00+05:30" })),
    ],
    challenges: [],
    authSessions: [],
    leaves: [
      { id: "lv-1", applicantId: "t-farah", kind: "Casual leave", from: "2026-12-09", to: "2026-12-10", reason: "Family function out of station.", routedTo: "h-rajiv", routedRole: "HOD", status: "PENDING" },
      { id: "lv-2", applicantId: "t-vikram", kind: "Conference", from: "2026-12-15", to: "2026-12-15", reason: "Presenting a paper at a regional conference.", routedTo: "h-rajiv", routedRole: "HOD", status: "PENDING" },
      { id: "lv-3", applicantId: "t-priya", kind: "Medical leave", from: "2026-12-11", to: "2026-12-11", reason: "Scheduled medical appointment.", routedTo: "h-rajiv", routedRole: "HOD", status: "APPROVED", decidedBy: "h-rajiv", decidedAt: "2026-12-02T15:00:00+05:30" },
      { id: "lv-4", applicantId: "st-CSE22002", kind: "Medical", from: "2026-12-07", to: "2026-12-08", reason: "Fever; doctor advised rest.", routedTo: "t-meera", routedRole: "CLASS_COORDINATOR", status: "PENDING" },
      { id: "lv-5", applicantId: "st-CSE22008", kind: "Personal", from: "2026-12-04", to: "2026-12-04", reason: "Sister's wedding.", routedTo: "t-meera", routedRole: "CLASS_COORDINATOR", status: "APPROVED", decidedBy: "t-meera", decidedAt: "2026-12-02T12:00:00+05:30" },
    ],
    proxies: [],
    disputes: [
      {
        id: "dp-1", studentId: "st-CSE22002", sessionId: "s-2026-11-30-sl-1", fromStatus: "ABSENT", reason: "I was present but my QR did not scan; the teacher saw me in the front row.",
        stage: "CLASS_COORDINATOR", status: "OPEN",
        history: [
          { stage: "STUDENT", actorId: "st-CSE22002", action: "RAISED", note: "I was present but my QR did not scan.", at: "2026-12-01T10:00:00+05:30" },
          { stage: "TEACHER", actorId: "t-meera", action: "ESCALATED", note: "Cannot recall; sending to the coordinator to decide.", at: "2026-12-01T17:00:00+05:30" },
        ],
      },
      {
        id: "dp-2", studentId: "st-CSE22005", sessionId: "s-2026-11-26-sl-12", fromStatus: "ABSENT", reason: "I was at the placement cell with permission.",
        stage: "CLASS_COORDINATOR", status: "OPEN",
        history: [
          { stage: "STUDENT", actorId: "st-CSE22005", action: "RAISED", note: "I was at the placement cell with permission.", at: "2026-11-27T09:30:00+05:30" },
          { stage: "TEACHER", actorId: "t-vikram", action: "ESCALATED", note: "Needs coordinator verification.", at: "2026-11-27T14:00:00+05:30" },
        ],
      },
    ],
    corrections: [
      { id: "cr-1", sessionId: "s-2026-11-19-sl-10", studentId: "st-CSE22007", toStatus: "PRESENT", reason: "Marked absent by mistake — QR scan was confirmed but the session closed early.", requestedBy: "t-meera", source: "TEACHER", status: "PENDING" },
    ],
    assessments,
    assignments,
    announcements: [
      { id: "an-1", title: "End-semester exam schedule published", body: "End-semester examinations begin on 14 December 2026. The detailed schedule is available outside the examination cell and in the student portal.", authorId: "a-ananya", createdAt: "2026-12-02T09:00:00+05:30", audience: { scope: "INSTITUTION", roles: ["student", "teacher", "hod"] } },
      { id: "an-2", title: "CSE project submission deadline", body: "Mini-project reports are due on 18 December 2026, 5 pm, to your project guide.", authorId: "h-rajiv", createdAt: "2026-12-01T15:00:00+05:30", audience: { scope: "DEPARTMENT", deptId: "d-cse", roles: ["student", "teacher"] } },
      { id: "an-3", title: "Data Structures lab shifts to Friday", body: "Next week's DS lab moves to Friday 2 pm in LAB-1. Bring your record books.", authorId: "t-meera", createdAt: "2026-12-02T18:00:00+05:30", audience: { scope: "SECTION", sectionId: "sec-a", roles: ["student"] } },
      { id: "an-4", title: "Annual tech fest — registrations open", body: "Register teams for hackathon, robotics and paper presentation before 10 December.", authorId: "a-ananya", createdAt: "2026-11-28T11:00:00+05:30", audience: { scope: "INSTITUTION", roles: ["student", "teacher", "hod"] } },
    ],
    notifications: [
      { id: "nt-1", userId: "st-CSE22014", title: "Attendance marked absent", body: "You were marked absent for Operating Systems on 1 Dec. You can raise a dispute.", createdAt: "2026-12-01T11:10:00+05:30", read: false, href: "/student/attendance" },
      { id: "nt-2", userId: "st-CSE22014", title: "Assignment due soon", body: "ER diagram for a library is due on 5 Dec.", createdAt: "2026-12-02T08:00:00+05:30", read: false, href: "/student/assignments" },
      { id: "nt-3", userId: "t-meera", title: "Leave request to review", body: "Diya Sharma requested medical leave (7–8 Dec).", createdAt: "2026-12-02T20:00:00+05:30", read: false, href: "/teacher/coordinator" },
      { id: "nt-4", userId: "t-meera", title: "Dispute escalated to you", body: "Attendance dispute from Diya Sharma needs a decision.", createdAt: "2026-12-01T17:00:00+05:30", read: false, href: "/teacher/disputes" },
      { id: "nt-5", userId: "h-rajiv", title: "2 teacher leave requests pending", body: "Dr. Farah Khan and Prof. Vikram Desai are waiting for a decision.", createdAt: "2026-12-02T21:00:00+05:30", read: false, href: "/hod/leave" },
      { id: "nt-6", userId: "a-ananya", title: "Device reset requested", body: "A student asked to reset registered devices.", createdAt: "2026-12-02T13:00:00+05:30", read: false, href: "/admin/people" },
    ],
    settings: { institution: "Ganpat University", lockWindowHours: 48, missedPolicy: "EXCLUDE", weights: { attendance: 40, academics: 40, assignments: 20 }, minSessions: 5, minEnrolledDays: 14, maxDevices: 3 },
    audit: [
      { id: "au-1", at: "2026-12-02T09:00:00+05:30", actorId: "a-ananya", action: "ANNOUNCEMENT_PUBLISHED", entity: "announcement an-1", detail: "Audience: institution" },
      { id: "au-2", at: "2026-12-02T12:00:00+05:30", actorId: "t-meera", action: "LEAVE_APPROVED", entity: "leave lv-5", detail: "Tanvi Joshi · 4 Dec" },
      { id: "au-3", at: "2026-12-02T15:00:00+05:30", actorId: "h-rajiv", action: "LEAVE_APPROVED", entity: "leave lv-3", detail: "Dr. Priya Menon · 11 Dec" },
    ],
    previousRanks: {},
    currentUserId: null,
    failedLogins: {},
    passwords: {},
    seq: 100,
  };
}

export type Role = "student" | "teacher" | "hod" | "admin";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED";

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  /** Teachers and HODs belong to a department. */
  deptId?: string;
  /** Students only. */
  roll?: string;
  programId?: string;
  optOutLeaderboard?: boolean;
};

export type Department = { id: string; code: string; name: string; hodId: string | null; active: boolean };
export type Program = { id: string; deptId: string; code: string; name: string; semesters: number; active: boolean };
export type AcademicYear = { id: string; label: string; start: string; end: string; current: boolean };
export type Section = { id: string; programId: string; yearId: string; semester: number; label: string; capacity: number; active: boolean };
export type Subject = { id: string; programId: string; semester: number; code: string; name: string; credits: number; active: boolean };
export type Room = { id: string; code: string; name: string; capacity: number };
export type CoordinatorTerm = { id: string; sectionId: string; teacherId: string; from: string; to: string | null };
/** Half-open range [from, to). `to === null` means still enrolled. */
export type Enrollment = { id: string; studentId: string; sectionId: string; from: string; to: string | null };

export type Slot = { id: string; sectionId: string; subjectId: string; teacherId: string; roomId: string; day: 0 | 1 | 2 | 3 | 4; start: string; end: string; kind: "Lecture" | "Lab" };

export type SessionStatus = "SCHEDULED" | "ACTIVE" | "SUBMITTED" | "LOCKED" | "CANCELLED" | "MISSED";
export type ClassSession = {
  id: string;
  slotId: string;
  sectionId: string;
  subjectId: string;
  roomId: string;
  date: string;
  start: string;
  end: string;
  scheduledTeacherId: string;
  actualTeacherId: string;
  type: "REGULAR" | "PROXY";
  status: SessionStatus;
  startedAt?: string;
  submittedAt?: string;
  cancelReason?: string;
};

export type AttendanceStatus = "PRESENT" | "ABSENT" | "EXCUSED";
export type AttendanceSource = "QR" | "MANUAL" | "AUTO_ABSENT" | "CORRECTION" | "SEED";
/** Why a teacher marked someone present by hand instead of by QR. */
export const MANUAL_REASONS = ["Phone not available", "Network or app problem", "QR code not working", "Other"] as const;
export type ManualReason = (typeof MANUAL_REASONS)[number];
export type AttendanceRecord = { sessionId: string; studentId: string; status: AttendanceStatus; source: AttendanceSource; by: string; at: string; note?: string; reason?: ManualReason };

export type Device = { id: string; studentId: string; label: string; publicJwk?: JsonWebKey; registeredAt: string; /** Matches the key held in this browser's IndexedDB. */ thisBrowser?: boolean };
export type Challenge = { id: string; studentId: string; sessionId: string; deviceId: string; nonce: string; expiresAt: number; verified: boolean; verifiedAt?: number; consumed: boolean; signature: string };

export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type Leave = {
  id: string;
  applicantId: string;
  kind: string;
  from: string;
  to: string;
  reason: string;
  /** Student leave → Class Coordinator. Teacher leave → HOD. Decided at creation time. */
  routedTo: string;
  routedRole: "CLASS_COORDINATOR" | "HOD";
  status: LeaveStatus;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
};

export type DisputeStage = "TEACHER" | "CLASS_COORDINATOR";
export type Dispute = {
  id: string;
  studentId: string;
  sessionId: string;
  fromStatus: "ABSENT" | "EXCUSED";
  reason: string;
  stage: DisputeStage;
  status: "OPEN" | "ACCEPTED" | "REJECTED";
  history: { stage: DisputeStage | "STUDENT"; actorId: string; action: string; note: string; at: string }[];
};
export type Correction = {
  id: string;
  sessionId: string;
  studentId: string;
  toStatus: AttendanceStatus;
  reason: string;
  requestedBy: string;
  source: "DISPUTE" | "TEACHER";
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy?: string;
  decidedAt?: string;
};
export type ProxyRecord = { id: string; sessionId: string; fromTeacherId: string; toTeacherId: string; reason: string; assignedBy: string; at: string };

export type Assessment = { id: string; subjectId: string; sectionId: string; title: string; max: number; weight: number; published: boolean; version: number; scores: Record<string, number | null> };
export type CompletionState = "NOT_VIEWED" | "VIEWED" | "VERIFIED";
export type Assignment = { id: string; subjectId: string; sectionId: string; title: string; details: string; due: string; createdBy: string; completions: Record<string, { state: CompletionState; verifiedAt?: string; verifiedBy?: string }> };

export type AudienceScope = "INSTITUTION" | "DEPARTMENT" | "PROGRAM" | "ACADEMIC_YEAR" | "SEMESTER" | "SECTION";
export type Audience = { scope: AudienceScope; deptId?: string; programId?: string; yearId?: string; semester?: number; sectionId?: string; roles: Role[] };
export type Announcement = { id: string; title: string; body: string; authorId: string; createdAt: string; audience: Audience };
export type Notification = { id: string; userId: string; title: string; body: string; createdAt: string; read: boolean; href?: string };

export type AuthSession = { id: string; userId: string; device: string; lastActive: string; ip: string };
export type Settings = {
  institution: string;
  lockWindowHours: number;
  missedPolicy: "EXCLUDE" | "ABSENT";
  weights: { attendance: number; academics: number; assignments: number };
  minSessions: number;
  minEnrolledDays: number;
  maxDevices: number;
};
export type AuditEntry = { id: string; at: string; actorId: string; action: string; entity: string; detail: string };

export type DemoState = {
  now: string;
  users: User[];
  departments: Department[];
  programs: Program[];
  years: AcademicYear[];
  sections: Section[];
  subjects: Subject[];
  rooms: Room[];
  enrollments: Enrollment[];
  coordinators: CoordinatorTerm[];
  slots: Slot[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  devices: Device[];
  challenges: Challenge[];
  authSessions: AuthSession[];
  leaves: Leave[];
  proxies: ProxyRecord[];
  disputes: Dispute[];
  corrections: Correction[];
  assessments: Assessment[];
  assignments: Assignment[];
  announcements: Announcement[];
  notifications: Notification[];
  settings: Settings;
  audit: AuditEntry[];
  /** Rank snapshot from the previous publish, used for "rank movement". */
  previousRanks: Record<string, number>;
  currentUserId: string | null;
  failedLogins: Record<string, number>;
  /** Demo only. A real build stores Argon2id hashes server-side. */
  passwords: Record<string, string>;
  seq: number;
};

"use client";

import { ArrowRight, Building2, Download, GraduationCap, Plus, ScrollText, ShieldCheck, Upload, UsersRound } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { Badge, Card, CardHeader, Hero, PageHeader, StatCard } from "@/components/ui/card";
import { Btn, Callout, DataTable, Empty, Field, Input, Modal, Select, Td, done } from "@/components/ui/kit";
import { correctionApprover, devices, disputes } from "@/lib/domain/actions-attendance";
import { admin } from "@/lib/domain/actions-academic";
import { fmtDateTime } from "@/lib/domain/dates";
import { byId, coordinatorOf, currentSectionOf, nameOf, sectionLabel, sectionSeatsUsed, tally } from "@/lib/domain/rules";
import type { Role, UserStatus } from "@/lib/domain/types";
import { downloadCsv, pctTone } from "./parts";
import { AnnouncementsView, NotificationsView, ProfileView, titleCase, useCtx } from "./shared";

/* ───────────── dashboard ───────────── */
export function AdminDashboard() {
  const { d } = useCtx();
  const count = (r: Role) => d.users.filter((u) => u.role === r).length;
  const full = d.sections.filter((s) => s.active && sectionSeatsUsed(d, s.id) >= s.capacity);
  const noCc = d.sections.filter((s) => s.active && !coordinatorOf(d, s.id));
  const corrections = d.corrections.filter((c) => c.status === "PENDING" && correctionApprover(d, byId(d.sessions, c.sessionId)!.sectionId, c.requestedBy).role === "admin");
  return (
    <>
      <Hero eyebrow={`${d.years.find((y) => y.current)?.label} academic year`} title={d.settings.institution}>
        <p>{count("student")} students and {count("teacher") + count("hod")} staff across {d.departments.filter((x) => x.active).length} departments. {corrections.length ? `${corrections.length} attendance ${corrections.length === 1 ? "correction needs" : "corrections need"} you.` : "Nothing is waiting on you."}</p>
        <Link href="/admin/people" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-on-primary transition-[background-color,transform] hover:bg-primary-strong active:scale-[0.97]">Manage people <ArrowRight aria-hidden className="size-4" /></Link>
      </Hero>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard i={1} href="/admin/people" icon={GraduationCap} label="Students" value={count("student")} note={`${d.users.filter((u) => u.role === "student" && u.status !== "ACTIVE").length} not active`} tone="blue" />
        <StatCard i={2} href="/admin/people" icon={UsersRound} label="Teachers & HODs" value={count("teacher") + count("hod")} tone="violet" />
        <StatCard i={3} href="/admin/structure" icon={Building2} label="Departments" value={d.departments.filter((x) => x.active).length} note={`${d.sections.filter((s) => s.active).length} sections`} tone="green" />
        <StatCard i={4} href="/admin/audit" icon={ScrollText} label="Audit entries" value={d.audit.length} note="Every change is recorded" tone="amber" />
      </div>
      {full.length ? <Callout tone="warn" title="Sections at capacity">{full.map((s) => sectionLabel(d, s.id)).join(", ")}</Callout> : null}
      {noCc.length ? <Callout tone="info" title="Sections without a class coordinator">{noCc.map((s) => sectionLabel(d, s.id)).join(", ")}. Student leave falls back to the HOD.</Callout> : null}
      {corrections.length ? (
        <Card>
          <CardHeader title={`Attendance corrections for you to decide (${corrections.length})`} />
          <p className="mb-3 text-muted">These have no other class coordinator to approve them, so they come to an administrator.</p>
          <ul className="divide-y divide-line">
            {corrections.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold">{nameOf(d, c.studentId)} → {titleCase(c.toStatus)}</p><p className="text-muted">Requested by {nameOf(d, c.requestedBy)} · “{c.reason}”</p></div>
                <div className="flex gap-2"><Btn size="sm" onClick={() => done(disputes.decideCorrection(c.id, true))}>Approve</Btn><Btn size="sm" variant="secondary" onClick={() => done(disputes.decideCorrection(c.id, false))}>Decline</Btn></div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader title="Recent activity" href="/admin/audit" />
        <ul className="divide-y divide-line">{d.audit.slice(0, 6).map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span><strong>{titleCase(a.action)}</strong> · {a.detail}</span><span className="text-xs text-muted">{nameOf(d, a.actorId)} · {fmtDateTime(a.at)}</span></li>)}</ul>
      </Card>
    </>
  );
}

/* ───────────── structure ───────────── */
type Form = "dept" | "program" | "year" | "section" | "subject" | "room" | null;
export function AdminStructure() {
  const { d } = useCtx();
  const [form, setForm] = useState<Form>(null);
  const [v, setV] = useState<Record<string, string>>({});
  const set = (k: string, val: string) => setV((x) => ({ ...x, [k]: val }));
  const open = (f: Form) => { setV({}); setForm(f); };
  const prog = v.programId || d.programs[0]?.id || "";
  const submit = () => {
    const n = (k: string, dflt = 0) => Number(v[k] ?? dflt);
    const r =
      form === "dept" ? admin.createDepartment(v.code ?? "", v.name ?? "")
      : form === "program" ? admin.createProgram({ deptId: v.deptId || d.departments[0]!.id, code: v.code ?? "", name: v.name ?? "", semesters: n("semesters", 8) || 8 })
      : form === "year" ? admin.createYear({ label: v.label ?? "", start: v.start ?? "", end: v.end ?? "" })
      : form === "section" ? admin.createSection({ programId: prog, yearId: v.yearId || d.years.find((y) => y.current)!.id, semester: n("semester", 1) || 1, label: v.label ?? "", capacity: n("capacity", 60) || 60 })
      : form === "subject" ? admin.createSubject({ programId: prog, semester: n("semester", 1) || 1, code: v.code ?? "", name: v.name ?? "", credits: n("credits", 4) || 4 })
      : admin.createRoom({ code: v.code ?? "", name: v.name ?? "", capacity: n("capacity", 60) || 60 });
    if (done(r)) setForm(null);
  };
  const TITLE = { dept: "department", program: "program", year: "academic year", section: "section", subject: "subject", room: "room" } as const;
  const Tog = ({ ent, id, active }: { ent: "departments" | "programs" | "subjects" | "sections"; id: string; active: boolean }) => <Btn size="sm" variant="ghost" onClick={() => done(admin.setActive(ent, id, !active))}>{active ? "Deactivate" : "Activate"}</Btn>;
  return (
    <>
      <PageHeader title="Academic structure" subtitle="Nothing here is ever deleted, so history stays intact. Deactivate instead." />
      <Card>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Departments</h2><Btn size="sm" onClick={() => open("dept")}><Plus aria-hidden className="size-4" />Add</Btn></div>
        <DataTable label="Departments" head={["Code", "Name", "Head of department", "Status", ""]}>
          {d.departments.map((x) => (
            <tr key={x.id}><Td className="font-semibold">{x.code}</Td><Td>{x.name}</Td>
              <Td><Select aria-label={`HOD of ${x.name}`} value={x.hodId ?? ""} onChange={(e) => done(admin.setHod(x.id, e.target.value || null))} className="!min-h-9 !w-auto"><option value="">Not assigned</option>{d.users.filter((u) => u.role === "hod" && u.deptId === x.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Td>
              <Td><Badge tone={x.active ? "green" : "gray"}>{x.active ? "Active" : "Inactive"}</Badge></Td><Td><Tog ent="departments" id={x.id} active={x.active} /></Td></tr>
          ))}
        </DataTable>
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Programs</h2><Btn size="sm" onClick={() => open("program")}><Plus aria-hidden className="size-4" />Add</Btn></div>
        <DataTable label="Programs" head={["Code", "Name", "Department", "Semesters", "Status", ""]}>
          {d.programs.map((x) => <tr key={x.id}><Td className="font-semibold">{x.code}</Td><Td>{x.name}</Td><Td>{byId(d.departments, x.deptId)?.code}</Td><Td>{x.semesters}</Td><Td><Badge tone={x.active ? "green" : "gray"}>{x.active ? "Active" : "Inactive"}</Badge></Td><Td><Tog ent="programs" id={x.id} active={x.active} /></Td></tr>)}
        </DataTable>
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Academic years</h2><Btn size="sm" onClick={() => open("year")}><Plus aria-hidden className="size-4" />Add</Btn></div>
        <DataTable label="Academic years" head={["Year", "Starts", "Ends", "Status", ""]}>
          {d.years.map((y) => <tr key={y.id}><Td className="font-semibold">{y.label}</Td><Td>{y.start}</Td><Td>{y.end}</Td><Td>{y.current ? <Badge tone="green">Current</Badge> : <Badge tone="gray">Other</Badge>}</Td><Td>{!y.current ? <Btn size="sm" variant="ghost" onClick={() => done(admin.setCurrentYear(y.id))}>Make current</Btn> : null}</Td></tr>)}
        </DataTable>
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Sections</h2><Btn size="sm" onClick={() => open("section")}><Plus aria-hidden className="size-4" />Add</Btn></div>
        <DataTable label="Sections" head={["Section", "Year", "Seats", "Capacity", "Status", ""]}>
          {d.sections.map((s) => <SectionRow key={s.id} id={s.id} />)}
        </DataTable>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Subjects</h2><Btn size="sm" onClick={() => open("subject")}><Plus aria-hidden className="size-4" />Add</Btn></div>
          <DataTable label="Subjects" head={["Code", "Name", "Sem", ""]}>
            {d.subjects.map((s) => <tr key={s.id}><Td className="font-semibold">{s.code}</Td><Td>{s.name}{s.active ? "" : " (inactive)"}</Td><Td>{s.semester}</Td><Td><Tog ent="subjects" id={s.id} active={s.active} /></Td></tr>)}
          </DataTable>
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Rooms</h2><Btn size="sm" onClick={() => open("room")}><Plus aria-hidden className="size-4" />Add</Btn></div>
          <DataTable label="Rooms" head={["Code", "Name", "Capacity"]}>
            {d.rooms.map((r) => <tr key={r.id}><Td className="font-semibold">{r.code}</Td><Td>{r.name}</Td><Td>{r.capacity}</Td></tr>)}
          </DataTable>
        </Card>
      </div>
      <Modal open={!!form} onClose={() => setForm(null)} title={form ? `Add ${TITLE[form]}` : ""}>
        <div className="space-y-4">
          {form === "dept" || form === "program" || form === "subject" || form === "room" ? <Field label="Code"><Input value={v.code ?? ""} onChange={(e) => set("code", e.target.value)} /></Field> : null}
          {form === "dept" || form === "program" || form === "subject" || form === "room" ? <Field label="Name"><Input value={v.name ?? ""} onChange={(e) => set("name", e.target.value)} /></Field> : null}
          {form === "program" ? <><Field label="Department"><Select value={v.deptId ?? d.departments[0]?.id} onChange={(e) => set("deptId", e.target.value)}>{d.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field><Field label="Semesters"><Input type="number" value={v.semesters ?? "8"} onChange={(e) => set("semesters", e.target.value)} /></Field></> : null}
          {form === "year" ? <><Field label="Label" hint="e.g. 2027-28"><Input value={v.label ?? ""} onChange={(e) => set("label", e.target.value)} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Starts"><Input type="date" value={v.start ?? ""} onChange={(e) => set("start", e.target.value)} /></Field><Field label="Ends"><Input type="date" value={v.end ?? ""} onChange={(e) => set("end", e.target.value)} /></Field></div></> : null}
          {form === "section" || form === "subject" ? <Field label="Program"><Select value={prog} onChange={(e) => set("programId", e.target.value)}>{d.programs.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select></Field> : null}
          {form === "section" ? <><Field label="Academic year"><Select value={v.yearId ?? d.years.find((y) => y.current)?.id} onChange={(e) => set("yearId", e.target.value)}>{d.years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</Select></Field><div className="grid grid-cols-3 gap-3"><Field label="Semester"><Input type="number" value={v.semester ?? "1"} onChange={(e) => set("semester", e.target.value)} /></Field><Field label="Label"><Input value={v.label ?? ""} onChange={(e) => set("label", e.target.value)} /></Field><Field label="Capacity"><Input type="number" value={v.capacity ?? "60"} onChange={(e) => set("capacity", e.target.value)} /></Field></div></> : null}
          {form === "subject" ? <div className="grid grid-cols-2 gap-3"><Field label="Semester"><Input type="number" value={v.semester ?? "1"} onChange={(e) => set("semester", e.target.value)} /></Field><Field label="Credits"><Input type="number" value={v.credits ?? "4"} onChange={(e) => set("credits", e.target.value)} /></Field></div> : null}
          {form === "room" ? <Field label="Capacity"><Input type="number" value={v.capacity ?? "60"} onChange={(e) => set("capacity", e.target.value)} /></Field> : null}
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setForm(null)}>Cancel</Btn><Btn onClick={submit}>Add</Btn></div>
        </div>
      </Modal>
    </>
  );
}
function SectionRow({ id }: { id: string }) {
  const { d } = useCtx();
  const s = byId(d.sections, id)!;
  const [cap, setCap] = useState(String(s.capacity));
  const used = sectionSeatsUsed(d, id);
  return (
    <tr>
      <Td className="font-semibold">{sectionLabel(d, id)}</Td><Td>{byId(d.years, s.yearId)?.label}</Td><Td className="tabular-nums">{used}</Td>
      <Td><div className="flex items-center gap-2"><input aria-label={`Capacity of ${sectionLabel(d, id)}`} type="number" value={cap} onChange={(e) => setCap(e.target.value)} className="min-h-9 w-20 rounded-lg border border-line px-2 tabular-nums" /><Btn size="sm" variant="secondary" disabled={Number(cap) === s.capacity} onClick={() => { if (!done(admin.setCapacity(id, Number(cap)))) setCap(String(s.capacity)); }}>Save</Btn></div></Td>
      <Td><Badge tone={s.active ? "green" : "gray"}>{s.active ? "Active" : "Inactive"}</Badge></Td>
      <Td><Btn size="sm" variant="ghost" onClick={() => done(admin.setActive("sections", id, !s.active))}>{s.active ? "Deactivate" : "Activate"}</Btn></Td>
    </tr>
  );
}

/* ───────────── people ───────────── */
export function AdminPeople() {
  const { d, me } = useCtx();
  const [role, setRole] = useState<Role | "all">("all");
  const [q, setQ] = useState("");
  const [create, setCreate] = useState(false);
  const [imp, setImp] = useState(false);
  const [csv, setCsv] = useState("name,email,roll,program\nNeha Kulkarni,neha.kulkarni@gunivan.example,CSE22090,BTECH-CSE");
  const [report, setReport] = useState<{ row: number; message: string }[] | null>(null);
  const [f, setF] = useState({ role: "student" as "student" | "teacher" | "hod", name: "", email: "", roll: "", programId: "", deptId: "" });
  const list = d.users.filter((u) => (role === "all" || u.role === role) && (u.name + u.email + (u.roll ?? "")).toLowerCase().includes(q.trim().toLowerCase()));
  const rows = () => csv.trim().split("\n").slice(1).filter(Boolean).map((l) => { const [name, email, roll, programCode] = l.split(",").map((x) => x.trim()); return { name: name ?? "", email: email ?? "", roll: roll ?? "", programCode: programCode ?? "" }; });
  function runImport(dry: boolean) {
    const r = admin.importStudents(rows(), dry);
    if (!r.ok) return done(r);
    setReport(r.data.errors);
    if (r.data.errors.length === 0 && !dry) { done(r); setImp(false); }
    else if (r.data.errors.length === 0) done({ ok: true, data: undefined, message: "File is valid. Nothing was imported yet." });
    else done({ ok: false, code: "IMPORT", message: `${r.data.errors.length} row${r.data.errors.length === 1 ? " has" : "s have"} problems. Nothing was imported.` });
  }
  return (
    <>
      <PageHeader title="People" subtitle="Create accounts, import students and manage access.">
        <div className="flex gap-2"><Btn variant="secondary" onClick={() => { setReport(null); setImp(true); }}><Upload aria-hidden className="size-4" />Import students</Btn><Btn onClick={() => setCreate(true)}><Plus aria-hidden className="size-4" />New user</Btn></div>
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Role" className="min-w-40"><Select value={role} onChange={(e) => setRole(e.target.value as Role | "all")}><option value="all">Everyone</option><option value="student">Students</option><option value="teacher">Teachers</option><option value="hod">HODs</option><option value="admin">Admins</option></Select></Field>
        <Field label="Search" className="min-w-52 max-w-sm flex-1"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or roll" /></Field>
      </div>
      <Card>
        {list.length === 0 ? <Empty icon={UsersRound} title="No one matches" /> : (
          <DataTable label="People" head={["Name", "Role", "Email", "Status", "Actions"]}>
            {list.map((u) => (
              <tr key={u.id}>
                <Td><span className="font-medium">{u.name}</span>{u.roll ? <span className="block text-xs text-muted">{u.roll}</span> : null}</Td>
                <Td>{titleCase(u.role)}</Td><Td className="text-muted">{u.email}</Td>
                <Td><Badge tone={u.status === "ACTIVE" ? "green" : "red"}>{titleCase(u.status)}</Badge></Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {u.status === "ACTIVE" ? <Btn size="sm" variant="secondary" disabled={u.id === me.id} onClick={() => done(admin.setStatus(u.id, "SUSPENDED"))}>Suspend</Btn> : <Btn size="sm" variant="secondary" onClick={() => done(admin.setStatus(u.id, "ACTIVE" as UserStatus))}>Reactivate</Btn>}
                    {u.role === "student" ? <Btn size="sm" variant="ghost" onClick={() => done(devices.adminReset(u.id))}>Reset devices</Btn> : null}
                  </div>
                </Td>
              </tr>
            ))}
          </DataTable>
        )}
      </Card>
      <Modal open={create} onClose={() => setCreate(false)} title="New user">
        <div className="space-y-4">
          <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as typeof f.role })}><option value="student">Student</option><option value="teacher">Teacher</option><option value="hod">HOD</option></Select></Field>
          <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          {f.role === "student" ? <><Field label="Roll number"><Input value={f.roll} onChange={(e) => setF({ ...f, roll: e.target.value })} /></Field><Field label="Program"><Select value={f.programId || d.programs[0]?.id} onChange={(e) => setF({ ...f, programId: e.target.value })}>{d.programs.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select></Field></> : <Field label="Department"><Select value={f.deptId || d.departments[0]?.id} onChange={(e) => setF({ ...f, deptId: e.target.value })}>{d.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>}
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setCreate(false)}>Cancel</Btn><Btn onClick={() => { if (done(admin.createUser({ ...f, programId: f.programId || d.programs[0]?.id, deptId: f.deptId || d.departments[0]?.id }))) setCreate(false); }}>Create account</Btn></div>
        </div>
      </Modal>
      <Modal open={imp} onClose={() => setImp(false)} title="Import students" wide>
        <div className="space-y-4">
          <p className="text-muted">One student per line: name, email, roll number, program code. The import is all-or-nothing: one bad row blocks the whole file.</p>
          <Field label="CSV"><textarea rows={7} value={csv} onChange={(e) => { setCsv(e.target.value); setReport(null); }} className="w-full rounded-xl border border-line p-3 font-mono text-[13px]" /></Field>
          {report && report.length ? <Callout tone="bad" title="Fix these rows first"><ul className="list-disc pl-4">{report.map((r) => <li key={r.row}>Row {r.row}: {r.message}</li>)}</ul></Callout> : null}
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => runImport(true)}>Check file</Btn><Btn onClick={() => runImport(false)}>Import</Btn></div>
        </div>
      </Modal>
    </>
  );
}

/* ───────────── enrollment & coordinators ───────────── */
export function AdminEnrollment() {
  const { d } = useCtx();
  const sections = d.sections.filter((s) => s.active);
  const students = d.users.filter((u) => u.role === "student" && u.status === "ACTIVE");
  const [pick, setPick] = useState({ student: "", section: "", cc: "", ccSection: "" });
  const stu = pick.student || students[0]?.id || "";
  const cur = currentSectionOf(d, stu);
  const progOf = byId(d.users, stu)?.programId;
  const options = sections.filter((s) => s.programId === progOf);
  const target = pick.section && options.some((s) => s.id === pick.section) ? pick.section : options.find((s) => s.id !== cur)?.id ?? "";
  const ccSec = pick.ccSection || sections[0]?.id || "";
  const ccDept = byId(d.programs, byId(d.sections, ccSec)?.programId)?.deptId;
  const teachers = d.users.filter((u) => (u.role === "teacher" || u.role === "hod") && u.status === "ACTIVE" && u.deptId === ccDept);
  return (
    <>
      <PageHeader title="Enrollment" subtitle="Place students in sections. Moving a student keeps their past attendance with the old section." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <CardHeader title="Enroll or transfer a student" />
          <Field label="Student"><Select value={stu} onChange={(e) => setPick({ ...pick, student: e.target.value, section: "" })}>{students.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.roll}</option>)}</Select></Field>
          <p className="text-muted">Currently in: <strong className="text-ink">{cur ? sectionLabel(d, cur) : "no section"}</strong></p>
          <Field label="Section" hint="Only sections of the student's program are offered.">
            <Select value={target} onChange={(e) => setPick({ ...pick, section: e.target.value })}>
              {options.map((s) => <option key={s.id} value={s.id}>{sectionLabel(d, s.id)} · {sectionSeatsUsed(d, s.id)}/{s.capacity} seats{s.id === cur ? " (current)" : ""}</option>)}
            </Select>
          </Field>
          <Btn disabled={!target || target === cur} onClick={() => done(cur ? admin.transfer(stu, target) : admin.enroll(stu, target))}>{cur ? "Transfer student" : "Enroll student"}</Btn>
        </Card>
        <Card className="space-y-4">
          <CardHeader title="Class coordinators" />
          <ul className="divide-y divide-line">
            {sections.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{sectionLabel(d, s.id)}</span><span className={coordinatorOf(d, s.id) ? "font-medium" : "text-warn"}>{coordinatorOf(d, s.id) ? nameOf(d, coordinatorOf(d, s.id)) : "Not assigned"}</span></li>)}
          </ul>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Section"><Select value={ccSec} onChange={(e) => setPick({ ...pick, ccSection: e.target.value, cc: "" })}>{sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel(d, s.id)}</option>)}</Select></Field>
            <Field label="Teacher"><Select value={pick.cc || teachers[0]?.id || ""} onChange={(e) => setPick({ ...pick, cc: e.target.value })}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          </div>
          <Btn onClick={() => done(admin.assignCoordinator(ccSec, pick.cc || teachers[0]?.id || ""))} disabled={!teachers.length}>Assign coordinator</Btn>
        </Card>
      </div>
    </>
  );
}

/* ───────────── reports, settings, audit, permissions ───────────── */
export function AdminReports() {
  const { d } = useCtx();
  const students = d.users.filter((u) => u.role === "student");
  return (
    <>
      <PageHeader title="Reports" subtitle="Institution-wide attendance and enrollment.">
        <Btn variant="secondary" onClick={() => downloadCsv("institution-attendance.csv", [["Student", "Roll", "Section", "Percent"], ...students.map((s) => [s.name, s.roll ?? "", sectionLabel(d, currentSectionOf(d, s.id) ?? ""), tally(d, s.id).pct ?? ""])])}><Download aria-hidden className="size-4" />Export attendance CSV</Btn>
      </PageHeader>
      <Card>
        <CardHeader title="Sections" />
        <DataTable label="Section report" head={["Section", "Students", "Seats", "Average attendance", "Coordinator"]}>
          {d.sections.filter((s) => s.active).map((s) => {
            const ids = students.filter((u) => currentSectionOf(d, u.id) === s.id).map((u) => tally(d, u.id).pct).filter((x): x is number => x !== null);
            const avg = ids.length ? Math.round(ids.reduce((a, b) => a + b, 0) / ids.length) : null;
            return <tr key={s.id}><Td className="font-medium">{sectionLabel(d, s.id)}</Td><Td>{sectionSeatsUsed(d, s.id)}</Td><Td>{s.capacity}</Td><Td>{avg === null ? "—" : <Badge tone={pctTone(avg)}>{avg}%</Badge>}</Td><Td>{nameOf(d, coordinatorOf(d, s.id))}</Td></tr>;
          })}
        </DataTable>
      </Card>
    </>
  );
}

export function AdminSettings() {
  const { d } = useCtx();
  const s = d.settings;
  const [f, setF] = useState({ lock: String(s.lockWindowHours), missed: s.missedPolicy, a: String(s.weights.attendance), b: String(s.weights.academics), c: String(s.weights.assignments), dev: String(s.maxDevices), minS: String(s.minSessions), minD: String(s.minEnrolledDays) });
  const sum = Number(f.a) + Number(f.b) + Number(f.c);
  return (
    <>
      <PageHeader title="Settings" subtitle="Policies that apply across the institution." />
      <form className="grid gap-6 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); done(admin.updateSettings({ lockWindowHours: Number(f.lock), missedPolicy: f.missed, maxDevices: Number(f.dev), minSessions: Number(f.minS), minEnrolledDays: Number(f.minD), weights: { attendance: Number(f.a), academics: Number(f.b), assignments: Number(f.c) } })); }}>
        <Card className="space-y-4">
          <CardHeader title="Attendance" />
          <Field label="Lock window (hours)" hint="After this long, a submitted register is locked and changes need HOD approval."><Input type="number" value={f.lock} onChange={(e) => setF({ ...f, lock: e.target.value })} /></Field>
          <Field label="Missed classes count as" hint="A class nobody started within 30 minutes."><Select value={f.missed} onChange={(e) => setF({ ...f, missed: e.target.value as "EXCLUDE" | "ABSENT" })}><option value="EXCLUDE">Not counted</option><option value="ABSENT">Absent for everyone</option></Select></Field>
          <Field label="Devices per student"><Input type="number" min={1} max={5} value={f.dev} onChange={(e) => setF({ ...f, dev: e.target.value })} /></Field>
        </Card>
        <Card className="space-y-4">
          <CardHeader title="Playground score" />
          <div className="grid grid-cols-3 gap-3">
            <Field label="Attendance %"><Input type="number" value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} /></Field>
            <Field label="Marks %"><Input type="number" value={f.b} onChange={(e) => setF({ ...f, b: e.target.value })} /></Field>
            <Field label="Assignments %"><Input type="number" value={f.c} onChange={(e) => setF({ ...f, c: e.target.value })} /></Field>
          </div>
          <p className={sum === 100 ? "text-good" : "font-medium text-bad"} role="status">Total {sum} {sum === 100 ? "✓" : "— must be 100"}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minimum classes to rank"><Input type="number" value={f.minS} onChange={(e) => setF({ ...f, minS: e.target.value })} /></Field>
            <Field label="Minimum days enrolled"><Input type="number" value={f.minD} onChange={(e) => setF({ ...f, minD: e.target.value })} /></Field>
          </div>
          <Btn variant="secondary" onClick={() => done(admin.publishLeaderboard())}>Publish leaderboard snapshot</Btn>
        </Card>
        <div className="lg:col-span-2"><Btn type="submit" disabled={sum !== 100}>Save settings</Btn></div>
      </form>
    </>
  );
}

export function AdminAudit() {
  const { d } = useCtx();
  const [q, setQ] = useState("");
  const list = d.audit.filter((a) => (a.action + a.detail + a.entity + nameOf(d, a.actorId)).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100);
  return (
    <>
      <PageHeader title="Audit log" subtitle="A permanent record of who changed what. It cannot be edited." />
      <Field label="Filter" className="max-w-sm"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Action, person or detail" /></Field>
      <Card>
        {list.length === 0 ? <Empty icon={ScrollText} title="No entries match" /> : (
          <DataTable label="Audit log" head={["When", "Who", "Action", "Detail"]}>
            {list.map((a) => <tr key={a.id}><Td className="whitespace-nowrap tabular-nums text-muted">{fmtDateTime(a.at)}</Td><Td>{a.actorId === "system" ? "System" : nameOf(d, a.actorId)}</Td><Td><Badge tone="gray">{titleCase(a.action)}</Badge></Td><Td className="text-muted">{a.detail}</Td></tr>)}
          </DataTable>
        )}
      </Card>
    </>
  );
}

const MATRIX: [string, boolean, boolean, boolean, boolean][] = [
  ["View own attendance, marks, timetable", true, true, true, true],
  ["Show QR code and register devices", true, false, false, false],
  ["Start class, take and submit attendance", false, true, true, false],
  ["Confirm QR check-in", false, true, true, false],
  ["Raise an attendance dispute", true, false, false, false],
  ["Review disputes (teacher, then class coordinator)", false, true, false, false],
  ["Approve corrections to submitted attendance", false, true, false, true],
  ["Apply for leave", true, true, false, false],
  ["Approve student leave (class coordinator)", false, true, false, false],
  ["Approve teacher leave and assign proxies", false, false, true, false],
  ["Manage timetable slots", false, false, true, true],
  ["Enter and publish marks", false, true, false, false],
  ["Publish announcements", false, true, true, true],
  ["Manage structure, people and enrollment", false, false, false, true],
  ["Change settings and view the audit log", false, false, false, true],
];
export function AdminPermissions() {
  const Y = <span className="font-semibold text-good">Yes<span className="sr-only"> allowed</span></span>;
  const N = <span className="text-muted">—<span className="sr-only"> not allowed</span></span>;
  return (
    <>
      <PageHeader title="Roles & permissions" subtitle="What each role can do. Every check is enforced on the action itself, not just hidden in the menu." />
      <Card>
        <DataTable label="Permission matrix" head={["Capability", "Student", "Teacher", "HOD", "Admin"]}>
          {MATRIX.map(([cap, ...r]) => <tr key={cap}><Td className="font-medium">{cap}</Td>{r.map((x, i) => <Td key={i}>{x ? Y : N}</Td>)}</tr>)}
        </DataTable>
      </Card>
      <Callout tone="info"><ShieldCheck aria-hidden className="mr-1.5 inline size-4" />HODs manage leave, proxies and the timetable inside their own department, and stay out of attendance. A class coordinator is a teacher with extra rights for one section.</Callout>
    </>
  );
}

export function AdminViews({ slug }: { slug: string }) {
  switch (slug) {
    case "": return <AdminDashboard />;
    case "structure": return <AdminStructure />;
    case "people": return <AdminPeople />;
    case "enrollment": return <AdminEnrollment />;
    case "announcements": return <AnnouncementsView role="admin" />;
    case "reports": return <AdminReports />;
    case "settings": return <AdminSettings />;
    case "audit": return <AdminAudit />;
    case "permissions": return <AdminPermissions />;
    case "notifications": return <NotificationsView role="admin" />;
    default: return <ProfileView role="admin" />;
  }
}

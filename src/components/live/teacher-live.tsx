"use client";

import { CheckCircle2, QrCode, RotateCcw, ScanLine, XCircle } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Badge } from "@/components/ui/card";
import { Btn, Callout, Field, Modal, Select, Skeleton } from "@/components/ui/kit";
import { MANUAL_REASONS, SECTION, SUBJECTS, type RosterRow, type TeacherState } from "@/lib/live/shared";
import { LiveLogin, LiveShell, TEACHER_ACCOUNTS, api, clock, useCountdown, usePoll } from "./live-ui";
import { Scanner } from "./scanner";

type ScanResult = { ok: boolean; text: string; at: number };

export function TeacherLive() {
  const [state, setState] = useState<TeacherState | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const r = await api<TeacherState>("teacher/state");
    if (r.ok) { setState(r.data); setSignedOut(false); setError(""); }
    else if (r.status === 401) setSignedOut(true);
    else setError(r.error);
  }, []);
  usePoll(load, 2000);

  async function act(path: string, body: unknown) {
    const r = await api<TeacherState>(path, body);
    if (r.ok) { setState(r.data); setError(""); } else setError(r.error);
    return r.ok;
  }
  async function signOut() {
    await api("logout", { role: "teacher" });
    setState(null);
    setSignedOut(true);
  }

  if (signedOut) return <LiveShell role="teacher"><LiveLogin role="teacher" accounts={TEACHER_ACCOUNTS} onDone={load} /></LiveShell>;
  if (!state) return <LiveShell role="teacher">{error ? <Callout tone="bad">{error}</Callout> : <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-72" /></div>}</LiveShell>;

  const open = state.session && !state.session.closed ? state.session : null;
  return (
    <LiveShell role="teacher" who={state.me.name} onSignOut={signOut}>
      {error ? <Callout tone="bad">{error}</Callout> : null}
      {open ? <OpenClass state={state} act={act} onScanned={load} /> : <StartClass state={state} act={act} />}
    </LiveShell>
  );
}

function StartClass({ state, act }: { state: TeacherState; act: (p: string, b: unknown) => Promise<boolean> }) {
  const [subjectId, setSubjectId] = useState<string>(SUBJECTS[0].id);
  const [minutes, setMinutes] = useState("10");
  const [busy, setBusy] = useState(false);
  const last = state.session;
  const present = state.roster.filter((r) => r.status).length;
  return (
    <>
      <header>
        <h1 className="text-[24px] font-semibold tracking-tight">Start attendance</h1>
        <p className="text-muted">{SECTION} · {state.roster.length} students · {state.roster.filter((r) => r.hasDevice).length} with a registered phone</p>
      </header>
      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Field label="Subject">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>{SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.room}</option>)}</Select>
          </Field>
          <Field label="Open for">
            <Select value={minutes} onChange={(e) => setMinutes(e.target.value)}>{["5", "10", "15", "30"].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select>
          </Field>
        </div>
        <Btn className="mt-4 w-full sm:w-auto" disabled={busy} onClick={async () => { setBusy(true); await act("teacher/start", { subjectId, minutes: Number(minutes) }); setBusy(false); }}>
          <QrCode aria-hidden className="size-4" />{busy ? "Opening…" : "Start attendance"}
        </Btn>
      </section>
      {last ? (
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Last class: {last.subject}</h2>
            <p className="text-[13px] text-muted">{clock(last.openedAt)} · {present} of {state.roster.length} present</p>
          </div>
          <Roster rows={state.roster} />
          <Btn variant="secondary" size="sm" className="mt-4" onClick={() => act("teacher/reset", {})}><RotateCcw aria-hidden className="size-4" />Clear all classes for a fresh demo</Btn>
        </section>
      ) : null}
    </>
  );
}

function OpenClass({ state, act, onScanned }: { state: TeacherState; act: (p: string, b: unknown) => Promise<boolean>; onScanned: () => Promise<void> }) {
  const s = state.session!;
  const left = useCountdown(s.closesAt);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<RosterRow | null>(null);
  const seen = useRef(new Map<string, number>());
  const present = state.roster.filter((r) => r.status).length;

  async function onCode(text: string) {
    const now = Date.now();
    if ((seen.current.get(text) ?? 0) > now - 4000) return;
    seen.current.set(text, now);
    setBusy(true);
    const r = await api<{ name: string; already: boolean }>("teacher/scan", { code: text });
    setBusy(false);
    setResult(r.ok ? { ok: true, text: r.data.already ? `${r.data.name} was already marked present` : `${r.data.name} marked present`, at: now } : { ok: false, text: r.error, at: now });
    if (r.ok && navigator.vibrate) navigator.vibrate(60);
    await onScanned();
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-[24px] font-semibold tracking-tight">{s.subject}</h1>
          <p className="text-muted">{s.room} · {SECTION} · closes in <span className="font-medium tabular-nums text-ink">{left}</span></p>
        </div>
        <p className="text-[28px] font-semibold leading-none tabular-nums">{present}<span className="text-[15px] font-normal text-muted"> of {state.roster.length} present</span></p>
      </header>

      <section className="rounded-xl border border-line bg-surface p-5">
        {scanning ? (
          <>
            <Scanner onCode={onCode} paused={busy} />
            <div aria-live="polite" className="mt-3 min-h-6">
              {result ? (
                <p className={result.ok ? "flex items-center gap-2 font-medium text-good" : "flex items-center gap-2 font-medium text-bad"}>
                  {result.ok ? <CheckCircle2 aria-hidden className="size-5 shrink-0" /> : <XCircle aria-hidden className="size-5 shrink-0" />}{result.text}
                </p>
              ) : <p className="text-muted">Point the camera at a student&apos;s QR code. It keeps scanning, one student after another.</p>}
            </div>
            <Btn variant="secondary" className="mt-3" onClick={() => setScanning(false)}>Stop scanning</Btn>
          </>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row">
            <Btn className="flex-1" onClick={() => { setResult(null); setScanning(true); }}><ScanLine aria-hidden className="size-4" />Scan student QR codes</Btn>
            <Btn variant="secondary" onClick={() => act("teacher/close", {})}>Close attendance</Btn>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="font-semibold">Students</h2>
        <Roster rows={state.roster} onManual={setManual} onUndo={(r) => act("teacher/mark", { studentId: r.id, undo: true })} />
      </section>
      <ManualModal row={manual} onClose={() => setManual(null)} act={act} />
    </>
  );
}

function Roster({ rows, onManual, onUndo }: { rows: RosterRow[]; onManual?: (r: RosterRow) => void; onUndo?: (r: RosterRow) => void }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{r.name}</p>
            <p className="text-xs text-muted">{r.roll}{r.hasDevice ? "" : " · no phone registered"}</p>
          </div>
          {r.status ? (
            <>
              <Badge tone="green">{r.method === "QR" ? "Present, QR" : `Present, by hand: ${r.reason}`} {r.at ? clock(r.at) : ""}</Badge>
              {onUndo && r.method === "MANUAL" ? <Btn variant="ghost" size="sm" onClick={() => onUndo(r)}>Undo</Btn> : null}
            </>
          ) : (
            <>
              <Badge tone="gray">Not yet</Badge>
              {onManual ? <Btn variant="secondary" size="sm" onClick={() => onManual(r)}>Mark present</Btn> : null}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function ManualModal({ row, onClose, act }: { row: RosterRow | null; onClose: () => void; act: (p: string, b: unknown) => Promise<boolean> }) {
  const [reason, setReason] = useState("");
  return (
    <Modal open={!!row} onClose={() => { setReason(""); onClose(); }} title={`Mark ${row?.name ?? ""} present`}>
      <div className="space-y-4">
        <p className="text-muted">Use this only when the student is in the room but cannot show a QR code. The reason is saved with the mark.</p>
        <Field label="Reason">
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {MANUAL_REASONS.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-2">
          <Btn variant="secondary" onClick={() => { setReason(""); onClose(); }}>Cancel</Btn>
          <Btn disabled={!reason} onClick={async () => { if (row && (await act("teacher/mark", { studentId: row.id, reason }))) { setReason(""); onClose(); } }}>Mark present</Btn>
        </div>
      </div>
    </Modal>
  );
}

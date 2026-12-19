"use client";
/* eslint-disable @next/next/no-img-element -- the QR code is a data: URL, so next/image cannot optimise it */

import { CheckCircle2, Clock, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { Btn, Callout, Field, Input, Skeleton } from "@/components/ui/kit";
import { createDeviceKey, deviceKeySupported, hasDeviceKey, signWithDeviceKey } from "@/lib/domain/device-key";
import { QR_REFRESH_SECONDS, encodeQr, signedText, type StudentState } from "@/lib/live/shared";
import { LiveLogin, LiveShell, STUDENT_ACCOUNTS, api, clock, useCountdown, usePoll } from "./live-ui";

const keyId = (userId: string) => `live:${userId}`;
const localDevice = (userId: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(`gv-live-device:${userId}`));

function guessName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Phone";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "Browser";
  return `${os}, ${br}`;
}

export function StudentLive() {
  const [state, setState] = useState<StudentState | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [keyReady, setKeyReady] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    const r = await api<StudentState>("student/state");
    if (r.ok) {
      setState(r.data);
      setSignedOut(false);
      setError("");
      const local = localDevice(r.data.me.id);
      setKeyReady(!!r.data.device && local === r.data.device.id && (await hasDeviceKey(keyId(r.data.me.id))));
    } else if (r.status === 401) setSignedOut(true);
    else setError(r.error);
  }, []);
  usePoll(load, 2000);

  async function signOut() {
    await api("logout", { role: "student" });
    setState(null);
    setSignedOut(true);
  }

  if (signedOut) return <LiveShell role="student"><LiveLogin role="student" accounts={STUDENT_ACCOUNTS} onDone={load} /></LiveShell>;
  if (!state) return <LiveShell role="student">{error ? <Callout tone="bad">{error}</Callout> : <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-72" /></div>}</LiveShell>;

  return (
    <LiveShell role="student" who={state.me.name} onSignOut={signOut}>
      {error ? <Callout tone="bad">{error}</Callout> : null}
      <header>
        <h1 className="text-[24px] font-semibold tracking-tight">Hello, {state.me.name.split(" ")[0]}</h1>
        <p className="text-muted">{state.me.roll} · CSE, Sem 5, A</p>
      </header>
      {keyReady === false ? <RegisterPhone state={state} onDone={load} /> : null}
      {keyReady ? <ClassCard state={state} /> : null}
    </LiveShell>
  );
}

function RegisterPhone({ state, onDone }: { state: StudentState; onDone: () => Promise<void> }) {
  const [name, setName] = useState(() => (typeof navigator === "undefined" ? "Phone" : guessName()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const supported = typeof window === "undefined" || deviceKeySupported();
  async function register() {
    setBusy(true);
    setError("");
    try {
      const jwk = await createDeviceKey(keyId(state.me.id));
      const r = await api<{ id: string }>("student/device", { name, jwk });
      if (!r.ok) throw new Error(r.error);
      localStorage.setItem(`gv-live-device:${state.me.id}`, r.data.id);
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "This phone could not be registered.");
    }
    setBusy(false);
  }
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <Smartphone aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <h2 className="font-semibold">Register this phone</h2>
          <p className="mt-1 text-muted">Your attendance QR can only come from one registered phone. This phone makes a private key that never leaves it.{state.device ? ` It replaces ${state.device.name}.` : ""}</p>
        </div>
      </div>
      {!supported ? <div className="mt-4"><Callout tone="bad">This browser cannot keep a private key. Open the page in Chrome or Safari.</Callout></div> : (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Phone name" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
          <Btn onClick={register} disabled={busy || !name.trim()}>{busy ? "Registering…" : "Register this phone"}</Btn>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-[13px] text-bad">{error}</p> : null}
    </section>
  );
}

function ClassCard({ state }: { state: StudentState }) {
  const left = useCountdown(state.session?.closesAt);
  if (!state.session) {
    return (
      <section className="rounded-xl border border-line bg-surface p-8 text-center">
        <Clock aria-hidden className="mx-auto size-6 text-muted" />
        <h2 className="mt-3 font-semibold">No class is taking attendance</h2>
        <p className="mx-auto mt-1 max-w-sm text-muted">Keep this page open. Your QR code appears here as soon as your teacher starts attendance.</p>
        <p className="mt-3 text-xs text-muted">Registered phone: {state.device?.name}</p>
      </section>
    );
  }
  if (state.record) {
    return (
      <section aria-live="polite" className="rounded-xl border border-good/30 bg-surface p-8 text-center">
        <CheckCircle2 aria-hidden className="mx-auto size-10 text-good" />
        <h2 className="mt-3 text-[20px] font-semibold">You are marked present</h2>
        <p className="mt-1 text-muted">{state.session.subject}, {state.session.room} · {clock(state.record.at)}</p>
        <p className="mt-1 text-[13px] text-muted">{state.record.method === "QR" ? `Scanned by ${state.session.teacher}` : `Marked by hand: ${state.record.reason}`}</p>
      </section>
    );
  }
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[18px] font-semibold">{state.session.subject}</h2>
          <p className="text-muted">{state.session.room} · {state.session.teacher}</p>
        </div>
        <p className="text-[13px] text-muted">Closes in <span className="font-medium tabular-nums text-ink">{left}</span></p>
      </div>
      <LiveQr state={state} />
    </section>
  );
}

function LiveQr({ state }: { state: StudentState }) {
  const [src, setSrc] = useState("");
  const [err, setErr] = useState("");
  const [madeAt, setMadeAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const sessionId = state.session!.id;
  const userId = state.me.id;
  const deviceId = state.device!.id;

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function make() {
      const r = await api<{ nonce: string }>("student/challenge", { sessionId });
      if (!alive) return;
      if (!r.ok) { setErr(r.error); timer = setTimeout(make, 3000); return; }
      try {
        const body = { s: sessionId, u: userId, d: deviceId, n: r.data.nonce, t: Date.now() };
        const sig = await signWithDeviceKey(keyId(userId), signedText(body));
        const url = await QRCode.toDataURL(encodeQr({ ...body, sig }), { margin: 1, width: 320, errorCorrectionLevel: "L", color: { dark: "#0f1b33", light: "#ffffff" } });
        if (!alive) return;
        setSrc(url);
        setErr("");
        setMadeAt(Date.now());
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not make the code.");
      }
      timer = setTimeout(make, QR_REFRESH_SECONDS * 1000);
    }
    make();
    return () => { alive = false; clearTimeout(timer); };
  }, [sessionId, userId, deviceId]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const frac = madeAt ? Math.max(0, 1 - (now - madeAt) / (QR_REFRESH_SECONDS * 1000)) : 0;

  return (
    <div className="mt-4 flex flex-col items-center">
      <div className="relative grid aspect-square w-full max-w-[320px] place-items-center rounded-xl border border-line bg-white p-2">
        {src ? <img src={src} alt="Your attendance QR code. Show it to your teacher." className="size-full" /> : <Skeleton className="size-full" />}
      </div>
      <div className="mt-3 h-1 w-full max-w-[320px] overflow-hidden rounded-full bg-raised" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-linear" style={{ width: `${frac * 100}%` }} />
      </div>
      <p className="mt-2 text-center text-[13px] text-muted">Show this to your teacher. A new code is made every {QR_REFRESH_SECONDS} seconds; old ones stop working.</p>
      {err ? <p role="alert" className="mt-2 text-[13px] text-bad">{err}</p> : null}
    </div>
  );
}

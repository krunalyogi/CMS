"use client";

import { CameraOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/**
 * Reads QR codes from the back camera. Uses the browser's built-in detector where there is one
 * (Chrome on Android) and a small JavaScript decoder everywhere else (Safari on iPhone).
 */
export function Scanner({ onCode, paused }: { onCode: (text: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const cb = useRef(onCode);
  const hold = useRef(paused);
  useEffect(() => { cb.current = onCode; hold.current = paused; });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let alive = true;
    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setError("The camera needs a secure (https) page. Open the live site address, not a local IP."); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      } catch (e) {
        setError(e instanceof DOMException && e.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this site in the browser settings, then try again." : "No camera could be opened on this device.");
        return;
      }
      if (!alive || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = Native ? new Native({ formats: ["qr_code"] }) : null;
      const jsQR = native ? null : (await import("jsqr")).default;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let last = 0;
      const tick = async (t: number) => {
        if (!alive) return;
        const v = video.current;
        if (v && !hold.current && t - last > 140 && v.readyState >= 2) {
          last = t;
          try {
            let text: string | undefined;
            if (native) text = (await native.detect(v))[0]?.rawValue;
            else if (ctx && jsQR) {
              const w = 640;
              const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
              canvas.width = w;
              canvas.height = h;
              ctx.drawImage(v, 0, 0, w, h);
              text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data;
            }
            if (text) cb.current(text);
          } catch {
            /* a bad frame; try the next one */
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();
    return () => { alive = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  if (error) {
    return (
      <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border border-line bg-raised p-6 text-center">
        <div><CameraOff aria-hidden className="mx-auto size-6 text-muted" /><p role="alert" className="mt-2 max-w-xs text-[13px] text-muted">{error}</p></div>
      </div>
    );
  }
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-ink">
      <video ref={video} muted playsInline aria-label="Camera view for scanning student QR codes" className="size-full object-cover" />
      <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="size-[58%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.25)]" />
      </div>
    </div>
  );
}

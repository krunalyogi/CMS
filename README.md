# Gunivan — college management (frontend demo)

A frontend-only, fully interactive demo of the Gunivan college management system. There is no backend: all data lives in the browser (`localStorage`, shared across tabs; who is signed in is per tab). Business rules run in `src/lib/domain` exactly where a server would enforce them.

## Run

```
npm install
npm run dev          # http://localhost:3000
npm run build && npm start -p 3300
BASE_URL=http://localhost:3300 npm run test:e2e
```

## Demo accounts (password `Demo@2026pass`)

| Role | Email |
| --- | --- |
| Student | aarav.mehta@gunivan.example |
| Teacher (class coordinator, Section A) | meera.iyer@gunivan.example |
| HOD | rajiv.nair@gunivan.example |
| Admin | ananya.rao@gunivan.example |

The demo clock (top bar, "Demo") starts at Thu 3 Dec 2026, 09:10. Use it to open classes, miss classes and lock registers. "Reset demo data" restores the starting state.

## Try the QR flow with two tabs
1. Tab A: sign in as the student, open **QR check-in**, register this device.
2. Tab B: sign in as Dr. Meera Iyer, **Classes → Start**, open the register.
3. Tab A: **Show my QR code**, then **Copy code text**. Tab B: paste, **Verify code**, then **Confirm present**.

The code is signed by a non-extractable WebCrypto key in IndexedDB, lasts 30 s, works once, and attendance is only created after the teacher confirms.

## What is real and what is simulated
Real in the demo: the rules (state machine, conflict checks, routing, escalation, locking, rank maths, capacity, atomic submit). Simulated: persistence (browser storage instead of a database), email, and the scheduled job that marks classes missed (it runs when the demo clock moves).

Everything institution-specific is in `src/config.ts`.

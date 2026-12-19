import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";
import sharp from "sharp";

const PASS = "Demo@2026pass";

async function signIn(page: Page, role: "teacher" | "student", email: string) {
  await page.goto(`/live/${role}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASS);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function readQr(page: Page) {
  const img = page.getByRole("img", { name: /attendance QR code/ });
  await expect(img).toBeVisible();
  const src = (await img.getAttribute("src"))!;
  const { data, info } = await sharp(Buffer.from(src.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)!.data;
}

test("two phones: the student shows a signed QR, the teacher scans it, both update", async ({ browser }, info) => {
  // One shared live database: run this once, not in parallel per device project.
  test.skip(info.project.name !== "desktop", "runs once against the shared live database");
  test.setTimeout(90_000);
  const teacher = await (await browser.newContext()).newPage();
  const student = await (await browser.newContext()).newPage();

  await signIn(teacher, "teacher", "meera.iyer@gunivan.example");
  await expect(teacher.getByRole("heading", { name: /Start attendance|Data Structures/ }).first()).toBeVisible();
  const reset = teacher.getByRole("button", { name: /Clear all classes/ });
  if (await reset.isVisible()) await reset.click();
  const close = teacher.getByRole("button", { name: "Close attendance" });
  if (await close.isVisible()) { await close.click(); await teacher.getByRole("button", { name: /Clear all classes/ }).click(); }

  await signIn(student, "student", "tanvi.joshi@gunivan.example");
  await student.getByRole("button", { name: "Register this phone" }).click();
  await expect(student.getByRole("heading", { name: "No class is taking attendance" })).toBeVisible();

  await teacher.getByRole("button", { name: "Start attendance" }).click();
  await expect(teacher.getByRole("heading", { name: "Data Structures" })).toBeVisible();

  const code = await readQr(student);
  expect(code.startsWith("GV1.")).toBe(true);

  const scan = (c: string) => teacher.evaluate(async (c) => { const r = await fetch("/api/live/teacher/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) }); return { status: r.status, body: await r.json() }; }, c);

  // A forged code (same content, signature changed) is refused.
  const forged = JSON.parse(Buffer.from(code.slice(4), "base64url").toString());
  forged.sig = forged.sig.slice(0, -4) + (forged.sig.endsWith("AAAA") ? "BBBB" : "AAAA");
  const bad = await scan("GV1." + Buffer.from(JSON.stringify(forged)).toString("base64url"));
  expect(bad.status).toBe(422);

  const good = await scan(code);
  expect(good.body).toMatchObject({ ok: true, already: false, name: "Tanvi Joshi" });

  await expect(student.getByRole("heading", { name: "You are marked present" })).toBeVisible({ timeout: 6000 });
  await expect(teacher.getByText(/^1/).first()).toBeVisible();
  await expect(teacher.getByText(/Present, QR/)).toBeVisible({ timeout: 6000 });

  // The same code cannot mark anyone a second time.
  const again = await scan(code);
  expect(again.body).toMatchObject({ already: true });

  // Hand marking needs a reason.
  await teacher.getByRole("listitem").filter({ hasText: "Aarav Mehta" }).getByRole("button", { name: "Mark present" }).click();
  const dialog = teacher.getByRole("dialog");
  await dialog.getByLabel("Reason").selectOption("Phone not available");
  await dialog.getByRole("button", { name: "Mark present" }).click();
  await expect(teacher.getByText("Present, by hand: Phone not available")).toBeVisible();

  await teacher.getByRole("button", { name: "Close attendance" }).click();
  await expect(teacher.getByRole("heading", { name: /Last class/ })).toBeVisible();
});

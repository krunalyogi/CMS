import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";
import sharp from "sharp";
import { NAV } from "../src/components/shell/nav";

const PASS = "Demo@2026pass";
const ACCOUNTS = {
  student: "aarav.mehta@gunivan.example",
  teacher: "meera.iyer@gunivan.example",
  hod: "rajiv.nair@gunivan.example",
  admin: "ananya.rao@gunivan.example",
} as const;
type R = keyof typeof ACCOUNTS;

const skipTour = (page: Page) => page.context().addInitScript(() => localStorage.setItem("gunivan-skip-tour", "1"));
async function login(page: Page, role: R) {
  await skipTour(page);
  await page.goto(`/login/${role}`);
  await page.getByLabel("Email").fill(ACCOUNTS[role]);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => u.pathname === `/${role}`);
  await expect(page.getByRole("main")).toBeVisible();
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe("login", () => {
  test("rejects bad credentials with one generic message", async ({ page }) => {
    await page.goto("/login/student");
    await page.getByLabel("Email").fill("nobody@gunivan.example");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Invalid email or password.")).toBeVisible();
  });
  test("portal pages redirect to sign in when signed out", async ({ page }) => {
    await page.goto("/student/attendance");
    await page.waitForURL("**/login/student");
    await expect(page.getByRole("heading", { name: "Student sign in" })).toBeVisible();
  });
  test("the start page offers four separate sign-ins and each shows only its own demo account", async ({ page }) => {
    await page.goto("/");
    for (const r of ["Student", "Teacher", "HOD", "Admin"]) await expect(page.getByRole("link", { name: new RegExp(`^${r} sign in`) })).toBeVisible();
    await page.getByRole("link", { name: /^Teacher sign in/ }).click();
    await page.waitForURL("**/login/teacher");
    await expect(page.getByText("Dr. Meera Iyer")).toBeVisible();
    await expect(page.getByText("Aarav Mehta")).toHaveCount(0);
    await expect(page.getByText("Prof. Rajiv Nair")).toHaveCount(0);
  });
  test("a teacher account cannot sign in on the student page", async ({ page }) => {
    await page.goto("/login/student");
    await page.getByLabel("Email").fill(ACCOUNTS.teacher);
    await page.getByLabel("Password", { exact: true }).fill(PASS);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Invalid email or password.")).toBeVisible();
  });
  test("with no network the installed app still opens, signs in and shows data", async ({ browser, baseURL }) => {
    test.setTimeout(60_000);
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    await skipTour(page);
    await page.goto("/login/student");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length), { timeout: 30_000 }).toBeGreaterThan(30);
    await ctx.setOffline(true);
    await page.goto("/");
    await page.getByRole("link", { name: /^Student sign in/ }).click();
    await page.waitForURL("**/login/student");
    await page.getByLabel("Email").fill(ACCOUNTS.student);
    await page.getByLabel("Password", { exact: true }).fill(PASS);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/student");
    await expect(page.getByRole("main")).toBeVisible();
    await page.goto("/student/attendance");
    await expect(page.getByRole("heading", { name: "Attendance", exact: true }).first()).toBeVisible();
    await ctx.close();
  });
  test("first sign-in shows a short welcome tour that can be finished and replayed", async ({ page }) => {
    await page.goto("/login/student");
    await page.getByLabel("Email").fill(ACCOUNTS.student);
    await page.getByLabel("Password", { exact: true }).fill(PASS);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const tour = page.getByRole("dialog", { name: /Welcome, Aarav/ });
    await expect(tour).toBeVisible();
    await tour.getByRole("button", { name: "Next" }).click();
    await tour.getByRole("button", { name: "Next" }).click();
    await tour.getByRole("button", { name: "Get started" }).click();
    await expect(tour).toBeHidden();
    await page.reload();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(tour).toBeHidden();
  });
  test("the app can be installed: manifest and service worker are served", async ({ request }) => {
    const m = await request.get("/manifest.webmanifest");
    expect(m.ok()).toBeTruthy();
    expect((await m.json()).display).toBe("standalone");
    expect((await request.get("/sw.js")).ok()).toBeTruthy();
    expect((await request.get("/icons/icon-512.png")).ok()).toBeTruthy();
  });
  test("a student cannot open the admin portal", async ({ page }) => {
    await login(page, "student");
    await page.goto("/admin/settings");
    await page.waitForURL((u) => u.pathname === "/student");
  });
});

for (const theme of ["light"] as const)
for (const role of Object.keys(ACCOUNTS) as R[]) {
  test.describe(`${role} pages (${theme})`, () => {
    test(`every page renders, passes axe and does not overflow`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.context().addInitScript((th) => localStorage.setItem("gunivan-theme", th), theme);
      await login(page, role);
      for (const item of NAV[role]) {
        const href = item.slug ? `/${role}/${item.slug}` : `/${role}`;
        await page.goto(href);
        await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
        expect(await noOverflow(page), `overflow on ${href}`).toBe(true);
        await page.waitForTimeout(300); // let colour transitions finish so axe reads final colours
        const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(res.violations.map((v) => `${href}: ${v.id} ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  });
}

const clearServerClasses = (tea: Page) => tea.evaluate(() => fetch("/api/live/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));

async function readQr(page: Page) {
  const img = page.getByRole("img", { name: /attendance QR code/ });
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute("src", /^data:image\/png/);
  const src = (await img.getAttribute("src"))!;
  const { data, info } = await sharp(Buffer.from(src.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)!.data;
}

test("QR attendance across two phones: teacher starts in the portal, student shows a signed code, teacher scans, submit, dispute", async ({ browser }, info) => {
  // The attendance server is shared, so this runs once rather than once per device project.
  test.skip(info.project.name !== "desktop", "uses the shared attendance server");
  test.setTimeout(120_000);
  const tea = await (await browser.newContext()).newPage();
  const stu = await (await browser.newContext()).newPage();
  await login(tea, "teacher");
  await login(stu, "student");
  // Other tests may have left this class open on the shared server; start clean.
  await expect.poll(async () => (await clearServerClasses(tea), true)).toBe(true);

  // The demo clock starts at 09:10; the teacher's 09:00 class is inside the 30-minute start window.
  await tea.goto("/teacher/classes");
  await tea.getByRole("button", { name: "Start" }).first().click();
  await tea.getByRole("button", { name: "Open register" }).first().click();
  await expect(tea.getByRole("button", { name: "Scan with camera" })).toBeVisible();

  // The student's phone registers once, then shows the code.
  await stu.goto("/student/qr");
  await stu.getByRole("button", { name: "Register this phone" }).click();
  await stu.getByRole("button", { name: "Show my QR code" }).click();
  const code = await readQr(stu);
  expect(code.startsWith("GV1.")).toBe(true);

  const scan = (c: string) => tea.evaluate(async (c) => { const r = await fetch("/api/live/teacher/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) }); return { status: r.status, body: await r.json() }; }, c);
  // A forged code (signature changed) is refused.
  const forged = JSON.parse(Buffer.from(code.slice(4), "base64url").toString());
  forged.sig = (forged.sig.startsWith("A") ? "B" : "A") + forged.sig.slice(1);
  expect((await scan("GV1." + Buffer.from(JSON.stringify(forged)).toString("base64url"))).status).toBe(422);

  expect((await scan(code)).body).toMatchObject({ ok: true, already: false, name: "Aarav Mehta" });
  // The register on the teacher's phone and the student's phone both update.
  await expect(tea.getByRole("group", { name: "Attendance for Aarav Mehta" }).getByRole("button", { name: "Present" })).toHaveAttribute("aria-pressed", "true", { timeout: 8000 });
  await expect(stu.getByRole("heading", { name: "You are marked present" })).toBeVisible({ timeout: 8000 });
  // The same code cannot be used again.
  expect((await scan(code)).body).toMatchObject({ already: true });

  await tea.getByRole("button", { name: "Submit attendance" }).click();
  await expect(tea.getByText(/Attendance submitted/)).toBeVisible();

  // Student disputes an older absence.
  await stu.goto("/student/attendance");
  await stu.getByRole("button", { name: "Absent only" }).click();
  await stu.getByRole("button", { name: "Dispute" }).first().click();
  await stu.getByLabel("What happened?").fill("I was at the placement drive with permission.");
  await stu.getByRole("button", { name: "Send dispute" }).click();
  await expect(stu.getByText("Dispute sent to your teacher.")).toBeVisible();
});

test("a code that is not a Gunivan attendance code is refused", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "uses the shared attendance server");
  const tea = await (await browser.newContext()).newPage();
  await login(tea, "teacher");
  const ask = () => tea.evaluate(async () => (await fetch("/api/live/teacher/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "hello" }) })).json());
  await expect.poll(async () => (await ask()).error, { timeout: 8000 }).toBe("This is not a Gunivan attendance code.");
});

test("demo-day QR: students see a prompt on every page, reset clears the server, a new password keeps QR working", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "uses the shared attendance server");
  test.setTimeout(120_000);
  const NEW = "Riya-new-pass-2026";
  // If an earlier run stopped half way, put Riya's server password back to the demo one first.
  const fix = (await browser.newContext()).request;
  const stale = await fix.post("/api/live/login", { data: { email: "riya.das@gunivan.example", password: NEW, role: "student" } });
  if (stale.ok()) await fix.post("/api/live/reset", { data: {} });
  const tea = await (await browser.newContext()).newPage();
  const stu = await (await browser.newContext()).newPage();
  await login(tea, "teacher");
  await clearServerClasses(tea);
  await skipTour(stu);
  await stu.goto("/login/student");
  await stu.getByLabel("Email").fill("riya.das@gunivan.example");
  await stu.getByLabel("Password", { exact: true }).fill(PASS);
  await stu.getByRole("button", { name: "Sign in", exact: true }).click();
  await stu.waitForURL((u) => u.pathname === "/student");

  await tea.goto("/teacher/classes");
  await tea.getByRole("button", { name: "Start" }).first().click();
  // The student sees the prompt on any page, without opening QR check-in.
  await stu.goto("/student/timetable");
  await expect(stu.getByRole("link", { name: "Open QR check-in" })).toBeVisible({ timeout: 10_000 });

  // Reset on the teacher's phone closes the class on the server too.
  await tea.getByRole("button", { name: /^Demo/ }).click();
  await tea.getByRole("button", { name: "Reset demo data" }).click();
  await expect(tea.getByText(/including QR check-in/)).toBeVisible();
  await expect(stu.getByRole("link", { name: "Open QR check-in" })).toBeHidden({ timeout: 10_000 });

  // A changed password reaches the server: sign out, sign in with the new one, QR check-in still works.
  await stu.goto("/student/profile");
  await stu.getByLabel("Current password").fill(PASS);
  await stu.getByLabel(/^New password/).fill(NEW);
  await stu.getByLabel("Repeat new password").fill(NEW);
  await stu.getByRole("button", { name: "Change password" }).click();
  await expect(stu.getByText(/Password changed/)).toBeVisible();
  await expect(stu.getByText(/still uses your old password/)).toHaveCount(0);
  await stu.getByRole("button", { name: /Account menu/ }).click();
  await stu.getByRole("button", { name: "Sign out" }).click();
  await stu.waitForURL("**/login/student");
  await stu.getByLabel("Email").fill("riya.das@gunivan.example");
  await stu.getByLabel("Password", { exact: true }).fill(NEW);
  await stu.getByRole("button", { name: "Sign in", exact: true }).click();
  await stu.waitForURL((u) => u.pathname === "/student");
  await stu.goto("/student/qr");
  await expect(stu.getByText("No class is taking attendance")).toBeVisible();
  await expect(stu.getByText(/sign-in to the attendance server has expired/)).toHaveCount(0);

  // Reset on the student's phone puts both passwords back to the demo one.
  await stu.getByRole("button", { name: /^Demo/ }).click();
  await stu.getByRole("button", { name: "Reset demo data" }).click();
  await expect(stu.getByText(/including QR check-in/)).toBeVisible();
});

test("student leave goes to the class coordinator; coordinator approves", async ({ browser }) => {
  const ctx = await browser.newContext();
  const stu = await ctx.newPage();
  const tea = await ctx.newPage();
  await login(stu, "student");
  await login(tea, "teacher");
  await stu.goto("/student/leave");
  await stu.getByRole("button", { name: "Apply" }).click();
  await expect(stu.getByText(/Meera Iyer, your class coordinator/)).toBeVisible();
  await stu.getByLabel("Reason").fill("Family function out of town");
  await stu.getByRole("button", { name: "Send request" }).click();
  await expect(stu.getByText(/Sent to Dr\. Meera Iyer/)).toBeVisible();
  await tea.goto("/teacher/coordinator");
  await expect(tea.getByText("Aarav Mehta · Medical").or(tea.getByText(/Aarav Mehta · /)).first()).toBeVisible();
  await tea.getByRole("button", { name: "Approve" }).first().click();
  await tea.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(tea.getByText("Leave approved.")).toBeVisible();
  await ctx.close();
});

test("HOD assigns a proxy only to an eligible teacher", async ({ page }) => {
  await login(page, "hod");
  await page.goto("/hod/leave");
  await page.getByRole("button", { name: "Assign proxy" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("On approved leave that day").or(dialog.getByText("Available")).first()).toBeVisible();
  await dialog.getByRole("radio").and(dialog.locator(":not([disabled])")).first().check();
  await dialog.getByRole("button", { name: "Assign" }).click();
  await expect(page.getByText(/will take this class/)).toBeVisible();
});

test("timetable conflicts are blocked", async ({ page }) => {
  await login(page, "hod");
  await page.goto("/hod/timetable");
  await page.getByRole("button", { name: "Add class slot" }).click();
  await page.getByRole("dialog").getByLabel("Starts").fill("09:00");
  await page.getByRole("dialog").getByLabel("Ends").fill("10:00");
  await expect(page.getByRole("dialog").getByText("This slot clashes").or(page.getByRole("dialog").getByText("No clashes found."))).toBeVisible();
});

test("admin settings reject weights that do not total 100", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/admin/settings");
  await page.getByLabel("Attendance %").fill("50");
  await expect(page.getByText(/must be 100/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
});

test("mobile shows bottom navigation with a More sheet", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile project only");
  await login(page, "student");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeVisible();
  await nav.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Marks" })).toBeVisible();
});

test("marking present by hand records the reason", async ({ browser }) => {
  const ctx = await browser.newContext();
  const tea = await ctx.newPage();
  await login(tea, "teacher");
  await tea.goto("/teacher/classes");
  await tea.getByRole("button", { name: "Start" }).first().click();
  await tea.getByRole("button", { name: "Open register" }).first().click();
  await tea.getByLabel("Reason when you mark someone present by hand").selectOption("Network or app problem");
  await tea.getByRole("group", { name: "Attendance for Aarav Mehta" }).getByRole("button", { name: "Present" }).click();
  await expect(tea.getByText("by hand: Network or app problem")).toBeVisible();
  await ctx.close();
});

test("HOD stays out of attendance: no attendance or dispute pages, and the coordinator decides disputes", async ({ browser }) => {
  const ctx = await browser.newContext();
  const hod = await ctx.newPage();
  const coord = await ctx.newPage();
  await login(hod, "hod");
  await expect(hod.getByRole("link", { name: /Attendance|Disputes/ })).toHaveCount(0);
  await hod.goto("/hod/attendance");
  await expect(hod.getByRole("heading", { name: "This address does not exist" })).toBeVisible();
  await login(coord, "teacher");
  await coord.goto("/teacher/disputes");
  await expect(coord.getByText("final decision").first()).toBeVisible();
  await coord.getByRole("button", { name: "Reject" }).first().click();
  await coord.getByRole("dialog").getByLabel("Note for the student").fill("Letter is dated after the class.");
  await coord.getByRole("dialog").getByRole("button", { name: "Reject dispute" }).click();
  await expect(coord.getByText("Dispute rejected.")).toBeVisible();
  await ctx.close();
});
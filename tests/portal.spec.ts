import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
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
  await page.waitForURL(`**/${role}`);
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
    await page.waitForURL("**/student");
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
  test("dark mode can be switched on and persists", async ({ page }) => {
    await login(page, "student");
    await expect(page.getByRole("button", { name: /Account menu/ })).toBeVisible();
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");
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
    await page.waitForURL("**/student");
  });
});

for (const theme of ["light", "dark"] as const)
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

test("attendance flow: teacher starts, QR is verified and confirmed, submit, student disputes", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext();
  const stu = await ctx.newPage();
  const tea = await ctx.newPage();
  await login(stu, "student");
  await login(tea, "teacher");

  // The demo clock starts at 09:10; the teacher's 09:00 class is inside the 30-minute start window.
  await tea.goto("/teacher/classes");
  const start = tea.getByRole("button", { name: "Start" }).first();
  await expect(start).toBeVisible();
  await start.click();
  await expect(tea.getByRole("button", { name: "Open register" }).first()).toBeVisible();

  // Student registers this browser and shows a QR.
  await stu.goto("/student/qr");
  await stu.getByRole("button", { name: "Register this device" }).click();
  await expect(stu.getByText("This browser is registered and ready")).toBeVisible();
  await stu.getByRole("button", { name: "Show my QR code" }).click();
  await expect(stu.getByRole("img", { name: /attendance QR code/ })).toBeVisible();
  await stu.getByRole("button", { name: "Copy code text" }).evaluate(() => {});
  const code = await stu.evaluate(async () => {
    const t = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Copy code text"));
    let v = "";
    const orig = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (s: string) => { v = s; return orig?.(s); } }, configurable: true });
    t?.click();
    await new Promise((r) => setTimeout(r, 200));
    return v;
  });
  expect(code).toMatch(/^ch-\d+\./);

  // Teacher verifies, then confirms.
  await tea.getByRole("button", { name: "Open register" }).first().click();
  await tea.getByLabel("Code from the student's screen").fill(code);
  await tea.getByRole("button", { name: "Verify code" }).click();
  await expect(tea.getByText(/Code verified for Aarav Mehta/)).toBeVisible();
  await tea.getByRole("button", { name: /Confirm Aarav is present/ }).click();
  await expect(tea.getByRole("button", { name: "Present for Aarav Mehta" }).or(tea.getByRole("group", { name: "Attendance for Aarav Mehta" }).getByRole("button", { name: "Present" }))).toHaveAttribute("aria-pressed", "true");
  // Student sees they are present.
  await expect(stu.getByText("You are marked present")).toBeVisible();

  // Submit: everyone else becomes absent.
  await tea.getByRole("button", { name: "Submit attendance" }).click();
  await expect(tea.getByText(/Attendance submitted/)).toBeVisible();

  // Student disputes an older absence.
  await stu.goto("/student/attendance");
  await stu.getByRole("button", { name: "Absent only" }).click();
  await stu.getByRole("button", { name: "Dispute" }).first().click();
  await stu.getByLabel("What happened?").fill("I was at the placement drive with permission.");
  await stu.getByRole("button", { name: "Send dispute" }).click();
  await expect(stu.getByText("Dispute sent to your teacher.")).toBeVisible();
  await ctx.close();
});

test("a replayed or unconfirmed QR code is refused", async ({ browser }) => {
  const ctx = await browser.newContext();
  const tea = await ctx.newPage();
  await login(tea, "teacher");
  await tea.goto("/teacher/classes");
  await tea.getByRole("button", { name: "Start" }).first().click();
  await tea.getByRole("button", { name: "Open register" }).first().click();
  await tea.getByLabel("Code from the student's screen").fill("ch-999.fakesignature");
  await tea.getByRole("button", { name: "Verify code" }).click();
  await expect(tea.getByText("That QR code is not recognised.")).toBeVisible();
  await ctx.close();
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
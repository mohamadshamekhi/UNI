import type { Locator, Page } from "@playwright/test";
import { BACKOFFICE, TENANT, WEB } from "./support";

/**
 * Helpers for the "watch it" journeys (demo and training runs).
 * E2E_HUMAN=1   types letter by letter, pauses between steps and narrates each step in a caption box.
 * E2E_PACE=1.5  stretches every pause and keystroke (default 1); only with E2E_HUMAN=1.
 * Without E2E_HUMAN the helpers run at full speed and the captions are skipped.
 */
export const HUMAN = process.env.E2E_HUMAN === "1";
const PACE = HUMAN ? Math.max(0.5, Number(process.env.E2E_PACE ?? 1) || 1) : 0;
const TYPE_MS = 120 * PACE;
const PAUSE_MS = 1_600 * PACE;
export const JOURNEY_TIMEOUT = HUMAN ? 900_000 * Math.max(1, PACE) : 120_000;

/**
 * Shows a caption: a short heading and, optionally, what is happening and why.
 * Waits long enough to read it (about 55 ms a character, at least the step pause).
 */
export async function say(page: Page, title: string, detail?: string) {
  if (!HUMAN) return;
  await page.evaluate(
    ([t, d]) => {
      let el = document.getElementById("e2e-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "e2e-caption";
        el.setAttribute("aria-hidden", "true");
        el.style.cssText =
          "position:fixed;inset-inline-start:16px;bottom:16px;max-width:min(560px,92vw);z-index:2147483647;padding:14px 18px;border-radius:16px;background:#0f172aeb;color:#fff;direction:rtl;text-align:right;box-shadow:0 12px 32px #0006;pointer-events:none;font-family:Vazirmatn,Tahoma,sans-serif;border-inline-start:4px solid #fbbf24";
        document.body.appendChild(el);
      }
      el.innerHTML = "";
      const h = document.createElement("div");
      h.style.cssText = "font-weight:800;font-size:16px;line-height:1.7";
      h.textContent = t;
      el.appendChild(h);
      if (d) {
        const p = document.createElement("div");
        p.style.cssText = "margin-top:4px;font-weight:500;font-size:14px;line-height:1.9;color:#e2e8f0";
        p.textContent = d;
        el.appendChild(p);
      }
    },
    [title, detail ?? ""] as const,
  );
  await page.waitForTimeout(Math.max(PAUSE_MS, 55 * PACE * (title.length + (detail?.length ?? 0))));
}

export async function type(field: Locator, text: string) {
  if (!HUMAN) return field.fill(text);
  await field.click();
  // select what is there and type over it (a cleared number field may snap back to its minimum)
  await field.selectText();
  await field.pressSequentially(text, { delay: TYPE_MS });
}

export const pause = (page: Page, ms = PAUSE_MS) => (ms ? page.waitForTimeout(ms) : Promise.resolve());

export async function signIn(page: Page, app: "web" | "panel", mobile: string, password: string, who: string) {
  await page.goto(app === "web" ? `${WEB}/${TENANT}/login` : `${BACKOFFICE}/login`);
  await say(page, `ورود ${who}`);
  await type(page.getByRole("textbox", { name: "شماره موبایل یا ایمیل", exact: true }), mobile);
  await type(page.getByRole("textbox", { name: "رمز عبور", exact: true }), password);
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
}

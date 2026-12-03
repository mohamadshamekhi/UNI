"use client";

import { CircleHelp, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { toFaDigits } from "../format";
import { Button } from "./button";

/**
 * Guide engine shared by the portal and the panel: a non-blocking highlight plus a step card. The
 * page stays usable underneath, so a guide can walk someone through filling a real form. Guides
 * are data (each app keeps its own list); steps point at elements marked `data-guide="<target>"`
 * and may span pages. The step in progress survives navigation (sessionStorage); "already seen" is
 * remembered per user in this browser (localStorage).
 */

export interface GuideStep {
  /** Page this step lives on, matched against the path after the app's base (e.g. /t/<slug>). */
  page: RegExp;
  /** Where "next"/"continue" can navigate to reach this step; omit for pages with ids. */
  href?: string;
  /** `data-guide` value to highlight; without it the step is shown on its own. */
  target?: string;
  title: string;
  body: string;
  /** A side link, opened in a new tab so a half-filled form stays as it is. */
  link?: { href: string; label: string };
  /** The user moves on by doing this (e.g. saving); replaces the "next" button. */
  action?: string;
  /**
   * `data-guide` of the control the action needs (comma-separated for alternatives). When none is
   * on the page the action cannot be done — e.g. the visitor may not submit to this call — so the
   * step shows `actionUnavailable` and the guide ends there instead of waiting forever.
   */
  actionTarget?: string;
  actionUnavailable?: string;
  /** Skip the step when its target is not on the page (e.g. a section that depends on settings). */
  optional?: boolean;
  /** With `optional`: a missing target ends the guide (nothing after it applies), e.g. no call for papers. */
  finishIfMissing?: boolean;
}

export interface Guide {
  id: string;
  title: string;
  summary: string;
  /** Permission needed to see the guide (the app filters its list with it). */
  requires?: string;
  /** First-time visitors of this page are offered the guide. */
  offerOn?: RegExp;
  /** Offer on every visit of `offerOn`, not just the first ("no thanks" only hides it for that visit). */
  alwaysOffer?: boolean;
  /** Wording of that first-time offer; defaults to the title and summary. */
  offer?: { title: string; body: string; accept: string; decline: string };
  steps: GuideStep[];
}

interface Active {
  id: string;
  step: number;
}
type Seen = Record<string, "done" | "dismissed">;

const ACTIVE_KEY = "uni.guide.active";
const seenKey = (userId: string) => `uni.guide.seen.${userId}`;

type Kind = "local" | "session";
const NO_SEEN: Seen = {};
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: unknown }>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function readRaw(kind: Kind, key: string) {
  try {
    return (kind === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null; // private mode or blocked storage: the guide still works for this page view
  }
}

/** A JSON value in browser storage as React state; empty on the server and on first paint. */
function useStored<T>(kind: Kind, key: string | null, fallback: T): [T, (value: T | null) => void] {
  const snapshot = () => {
    if (!key) return fallback;
    const raw = readRaw(kind, key);
    const hit = cache.get(kind + key);
    if (hit && hit.raw === raw) return hit.value as T;
    let value = fallback;
    try {
      value = raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      // a corrupted entry reads as empty
    }
    cache.set(kind + key, { raw, value });
    return value;
  };
  const value = useSyncExternalStore(subscribe, snapshot, () => fallback);
  const set = useCallback(
    (next: T | null) => {
      if (!key) return;
      try {
        const s = kind === "local" ? window.localStorage : window.sessionStorage;
        if (next === null) s.removeItem(key);
        else s.setItem(key, JSON.stringify(next));
      } catch {
        // see readRaw
      }
      listeners.forEach((l) => l());
    },
    [kind, key],
  );
  return [value, set];
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface GuideApi {
  guides: Guide[];
  start: (id: string) => void;
}
const GuideContext = createContext<GuideApi>({ guides: [], start: () => {} });

/**
 * `base` is the path the guides' pages are relative to; `userKey` scopes "already seen" (pass a
 * stable guest key for signed-out visitors, or undefined to offer nothing yet).
 */
export function GuideProvider({ base, userKey, guides, children }: { base: string; userKey?: string; guides: Guide[]; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const page = pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;

  const [stored, setActive] = useStored<Active | null>("session", ACTIVE_KEY, null);
  const [seen, setSeen] = useStored<Seen>("local", userKey ? seenKey(userKey) : null, NO_SEEN);
  const mark = (id: string, how: Seen[string]) => setSeen({ ...seen, [id]: how });

  const guide = stored ? guides.find((g) => g.id === stored.id) : undefined;
  // follow the user across pages: the step is the one that belongs to the page they are on
  // (ahead of the saved one first, e.g. after "save" opens the new event), else the saved step
  const active = guide && stored ? { id: guide.id, step: resolveStep(guide, stored.step, page) } : null;
  const step = guide && active ? guide.steps[active.step] : undefined;

  const go = (g: Guide, i: number) => {
    const s = g.steps[i];
    if (!s) return;
    setActive({ id: g.id, step: i });
    if (!s.page.test(page) && s.href) router.push(base + s.href);
  };

  const start = (id: string) => {
    const g = guides.find((x) => x.id === id);
    // start where the visitor already is (e.g. halfway through the form), else at the beginning
    if (g) go(g, Math.max(0, g.steps.findIndex((s) => s.page.test(page))));
  };

  const end = (done = guide && active ? active.step >= guide.steps.length - 1 : false) => {
    if (guide) mark(guide.id, done ? "done" : "dismissed");
    setActive(null);
  };

  // "no thanks" on an always-offered guide hides it until the visitor opens another page
  const [declinedOn, setDeclinedOn] = useState<string | null>(null);
  const [visited, setVisited] = useState(page);
  if (visited !== page) {
    // a new page is a new visit: an always-offered guide may ask again
    setVisited(page);
    setDeclinedOn(null);
  }
  const offer =
    !active && userKey
      ? guides.find((g) => g.offerOn?.test(page) && (g.alwaysOffer ? declinedOn !== `${g.id}:${page}` : !seen[g.id]))
      : undefined;

  return (
    <GuideContext.Provider value={{ guides, start }}>
      {children}
      {guide && active && step && (
        step.page.test(page) ? (
          <StepCard
            key={`${guide.id}:${active.step}`}
            guide={guide}
            index={active.step}
            step={step}
            base={base}
            canBack={active.step > 0 && guide.steps[active.step - 1]!.page.test(page)}
            onBack={() => go(guide, active.step - 1)}
            onNext={() => (active.step >= guide.steps.length - 1 ? end(true) : go(guide, active.step + 1))}
            onSkip={() => (step.finishIfMissing || active.step >= guide.steps.length - 1 ? end(true) : go(guide, active.step + 1))}
            onFinish={() => end(true)}
            onClose={() => end()}
          />
        ) : (
          // a step on a page with an id (an event, a paper) waits quietly until the visitor is back
          // there, e.g. after signing in; a step with a fixed page offers to go back to it
          step.href && <Paused guide={guide} step={step} onResume={() => router.push(base + step.href)} onClose={() => end()} />
        )
      )}
      {offer && (
        <Offer
          guide={offer}
          onStart={() => start(offer.id)}
          onDismiss={() => (offer.alwaysOffer ? setDeclinedOn(`${offer.id}:${page}`) : mark(offer.id, "dismissed"))}
        />
      )}
    </GuideContext.Provider>
  );
}

function resolveStep(guide: Guide, saved: number, page: string) {
  if (guide.steps[saved]?.page.test(page)) return saved;
  const forward = guide.steps.findIndex((s, i) => i > saved && s.page.test(page));
  if (forward >= 0) return forward;
  const back = guide.steps.findLastIndex((s, i) => i < saved && s.page.test(page));
  return back >= 0 ? back : saved;
}

/** Header button listing the guides this person can use. */
export function GuideMenu({ className = "text-muted-foreground hover:bg-muted hover:text-foreground" }: { className?: string }) {
  const { guides, start } = useContext(GuideContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!guides.length) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm ${className}`}
      >
        <CircleHelp aria-hidden className="size-5" />
        <span className="hidden sm:inline">راهنما</span>
      </button>
      {open && (
        <div id={menuId} className="absolute end-0 top-12 z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-card p-2 shadow-xl">
          <p className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">راهنماهای پنل</p>
          <ul>
            {guides.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    start(g.id);
                  }}
                  className="w-full cursor-pointer rounded-xl px-3 py-2.5 text-start hover:bg-muted"
                >
                  <span className="block text-sm font-semibold">{g.title}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{g.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const CARD = "fixed z-[46] w-[min(22.5rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-card p-4 text-sm shadow-xl";
const GAP = 12;
const PAD = 6;

function StepCard({ guide, index, step, base, canBack, onBack, onNext, onSkip, onFinish, onClose }: {
  guide: Guide;
  index: number;
  step: GuideStep;
  base: string;
  canBack: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onFinish: () => void;
  onClose: () => void;
}) {
  const { rect, missing } = useTargetRect(step.target);
  const actionReady = useAnyPresent(step.actionTarget);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [height, setHeight] = useState(220);
  const last = index === guide.steps.length - 1;
  const shown = !!rect || missing;

  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown]);
  useEffect(() => {
    if (shown) heading.current?.focus({ preventScroll: true });
  }, [shown]);

  // an optional section that is not on this page is simply skipped
  useEffect(() => {
    if (missing && step.optional) onSkip();
  }, [missing, step.optional]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rect && !missing) return null; // still waiting for the page to render the target
  if (missing && step.optional) return null;

  const style = placement(rect, height);
  return (
    <>
      {rect && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[45] rounded-xl ring-2 ring-primary motion-safe:transition-all motion-safe:duration-200"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.35)" }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className={CARD}
        style={style}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold text-primary">
            راهنما · {guide.title}
            <span className="ms-2 font-normal text-muted-foreground tabular">
              {toFaDigits(String(index + 1))} از {toFaDigits(String(guide.steps.length))}
            </span>
          </p>
          <button type="button" aria-label="بستن راهنما" onClick={onClose} className="-m-1.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <h2 id={titleId} ref={heading} tabIndex={-1} className="mt-1 text-base font-bold outline-none">
          {step.title}
        </h2>
        <p id={bodyId} className="mt-1.5 leading-7 text-muted-foreground">
          {step.body}
        </p>
        {step.link && (
          <a href={base + step.link.href} target="_blank" rel="noopener" className="mt-2 inline-block font-medium text-primary underline">
            {step.link.label}
          </a>
        )}
        {step.action &&
          (actionReady ? (
            <p className="mt-3 rounded-lg bg-info-bg px-3 py-2 font-medium leading-6">{step.action}</p>
          ) : (
            <p className="mt-3 rounded-lg bg-warning-bg px-3 py-2 font-medium leading-6">{step.actionUnavailable ?? "این مرحله برای شما در دسترس نیست."}</p>
          ))}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            {last ? "بستن" : "رد کردن راهنما"}
          </button>
          <div className="flex gap-2">
            {canBack && (
              <Button variant="secondary" size="sm" onClick={onBack}>
                قبلی
              </Button>
            )}
            {step.action && !actionReady && (
              <Button size="sm" onClick={onFinish}>
                پایان
              </Button>
            )}
            {!step.action && (
              <Button size="sm" onClick={onNext}>
                {last ? "پایان" : "بعدی"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** Card position: under the target if it fits, else above it, else the bottom of the screen. */
function placement(rect: DOMRect | null, height: number): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!rect || vw < 640) return { insetInline: "0.75rem", bottom: "0.75rem", marginInline: "auto" };
  const minTop = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 8; // never under a sticky header
  const width = Math.min(360, vw - 24);
  const left = Math.min(Math.max(rect.right - width, 8), vw - width - 8); // RTL: line up with the target's start edge
  if (rect.bottom + PAD + GAP + height <= vh - 8) return { top: rect.bottom + PAD + GAP, left };
  if (rect.top - PAD - GAP - height >= minTop) return { top: rect.top - PAD - GAP - height, left };
  return { bottom: 12, left };
}

/** Whether any of the comma-separated `data-guide` targets is on the page (true when none is asked). */
function useAnyPresent(targets?: string) {
  const [present, setPresent] = useState(true);
  useEffect(() => {
    if (!targets) return;
    const selector = targets
      .split(",")
      .map((t) => `[data-guide="${t.trim()}"]`)
      .join(",");
    const check = () => setPresent(!!document.querySelector(selector));
    const first = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 300);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [targets]);
  return present;
}

/** Tracks the target's box (it can move as the page loads or scrolls); `missing` after a few seconds. */
function useTargetRect(target?: string) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [missing, setMissing] = useState(!target);
  // the card is re-mounted per step, so the target never changes within one hook instance
  useEffect(() => {
    if (!target) return;
    const selector = `[data-guide="${target}"]`;
    const since = Date.now();
    let scrolled = false;
    const tick = () => {
      const el = document.querySelector(selector);
      if (el) {
        if (!scrolled) {
          scrolled = true;
          // short targets are centred; tall sections start just under the sticky header
          const box = el.getBoundingClientRect();
          const header = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
          const top = box.height > window.innerHeight * 0.55 ? box.top - header - 16 : box.top - (window.innerHeight - box.height) / 2;
          window.scrollBy({ top, behavior: reducedMotion() ? "auto" : "smooth" });
        }
        const r = el.getBoundingClientRect();
        setRect((prev) => (prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height ? prev : r));
        setMissing(false);
      } else if (Date.now() - since > 4000) {
        setMissing(true);
      }
    };
    // a timer catches layout shifts as the page loads; scroll/resize keep the highlight glued on
    // (rAF would pause in background tabs and leave the guide blank when the visitor returns)
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 150);
    window.addEventListener("scroll", tick, { passive: true, capture: true });
    window.addEventListener("resize", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("scroll", tick, { capture: true });
      window.removeEventListener("resize", tick);
    };
  }, [target]);
  return { rect, missing };
}

function Paused({ guide, step, onResume, onClose }: { guide: Guide; step: GuideStep; onResume: () => void; onClose: () => void }) {
  return (
    <div role="status" className={CARD} style={{ insetInline: "0.75rem", bottom: "0.75rem", marginInline: "auto" }}>
      <p className="font-semibold">راهنمای «{guide.title}» منتظر شماست</p>
      <p className="mt-1 leading-6 text-muted-foreground">مرحله بعد: {step.title}</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose}>
          پایان راهنما
        </Button>
        <Button size="sm" onClick={onResume}>
          ادامه
        </Button>
      </div>
    </div>
  );
}

function Offer({ guide, onStart, onDismiss }: { guide: Guide; onStart: () => void; onDismiss: () => void }) {
  const titleId = useId();
  return (
    <div role="dialog" aria-modal="false" aria-labelledby={titleId} className={CARD} style={{ insetInlineStart: "1rem", bottom: "1rem" }}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-bg text-primary">
          <CircleHelp className="size-5" />
        </span>
        <div className="min-w-0">
          <p id={titleId} className="font-bold">
            {guide.offer?.title ?? `راهنمای «${guide.title}»`}
          </p>
          <p className="mt-1 leading-6 text-muted-foreground">{guide.offer?.body ?? `${guide.summary} هر وقت خواستید از دکمه‌ی «راهنما» در بالای صفحه هم در دسترس است.`}</p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onDismiss}>
          {guide.offer?.decline ?? "نه، ممنون"}
        </Button>
        <Button size="sm" onClick={onStart}>
          {guide.offer?.accept ?? "شروع راهنما"}
        </Button>
      </div>
    </div>
  );
}

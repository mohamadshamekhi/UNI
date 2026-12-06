"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BedDouble, Bus, Camera, CameraOff, Check, DoorOpen, GraduationCap, Package, Printer, ScanLine, Undo2, UserRound, Users, UtensilsCrossed, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtNum, toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Card } from "@uni/shared/ui/layout";
import { useToast } from "@uni/shared/ui/toast";
import type { AddonKind, BadgePerson, CheckinRow, ScanResult } from "@uni/shared/types";

/**
 * EVT-12 — the door. A badge is read by the camera, by a USB scanner (which just types the code
 * and presses Enter) or by hand; then the person is shown with everything they bought, and each
 * thing can be handed over with one press.
 */

const KIND: Record<AddonKind, { icon: LucideIcon; label: string }> = {
  meal: { icon: UtensilsCrossed, label: "غذا" },
  accommodation: { icon: BedDouble, label: "اسکان" },
  transfer: { icon: Bus, label: "ایاب و ذهاب" },
  tour: { icon: Package, label: "تور" },
  other: { icon: Package, label: "سایر" },
};

const time = (iso: string) => new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" }).format(new Date(iso));

export function Checkin({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const box = useRef<HTMLInputElement>(null);

  const log = useQuery({ queryKey: ["event-checkins", slug, eventId], queryFn: () => api<CheckinRow[]>(`/v1/admin/events/${eventId}/checkins?limit=30`, { tenant: slug }) });

  const scan = useMutation({
    mutationFn: (value: string) => api<ScanResult>(`/v1/admin/events/${eventId}/scan`, { method: "POST", tenant: slug, body: { code: value } }),
    onSuccess: (r) => {
      setResult(r);
      setCode("");
    },
    onError: (e) => {
      setResult(null);
      toast(errorMessage(e));
    },
  });

  const mark = useMutation({
    mutationFn: (body: { code: string; kind: "entry" | "workshop" | "addon"; refId?: string }) => api<{ title: string }>(`/v1/admin/events/${eventId}/checkin`, { method: "POST", tenant: slug, body }),
    onSuccess: async (r, body) => {
      toast(`${r.title} ثبت شد.`);
      await qc.invalidateQueries({ queryKey: ["event-checkins", slug, eventId] });
      scan.mutate(body.code);
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const undo = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/event-checkins/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("ثبت حذف شد.");
      await qc.invalidateQueries({ queryKey: ["event-checkins", slug, eventId] });
      if (result) scan.mutate(result.person.code);
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = code.trim();
    if (v.length >= 4) scan.mutate(v);
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid gap-5">
        <Card
          title="خواندن کارت"
          actions={
            <Link href={`/t/${slug}/events/${eventId}/badges`} target="_blank" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-muted">
              <Printer className="size-4" aria-hidden />
              چاپ کارت‌ها
            </Link>
          }
        >
          <div className="grid gap-4 p-5">
            <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
              <label className="grow">
                <span className="mb-1.5 block text-sm font-medium">کد کارت</span>
                <div className="relative">
                  <ScanLine className="pointer-events-none absolute top-1/2 start-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input
                    ref={box}
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="مثلاً 7K2M9QX"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-12 w-full rounded-xl border border-border bg-card ps-11 pe-3 font-mono text-lg tracking-[0.25em] outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              </label>
              <Button type="submit" size="lg" loading={scan.isPending} disabled={code.trim().length < 4}>
                جست‌وجو
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">
              بارکدخوان USB کد را خودش تایپ و Enter می‌زند؛ با دوربین هم می‌شود اسکن کرد.
            </p>
            <Scanner onCode={(v) => scan.mutate(v)} />
          </div>
        </Card>

        {result ? <Person r={result} onMark={(kind, refId) => mark.mutate({ code: result.person.code, kind, refId })} busy={mark.isPending} /> : null}
      </div>

      <Card title={`آخرین ورودها${log.data?.length ? ` (${fmtNum(log.data.length)})` : ""}`}>
        <ul className="divide-y divide-border">
          {(log.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${c.kind === "entry" ? "bg-emerald-500/10 text-emerald-600" : "bg-primary/10 text-primary"}`}>
                {c.kind === "entry" ? <DoorOpen className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
              </span>
              <span className="min-w-0 grow">
                <span className="block truncate text-sm font-medium">
                  {c.fullName}
                  {c.companion ? <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">همراه</span> : null}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {c.title} · {toFaDigits(time(c.at))}
                </span>
              </span>
              <button type="button" onClick={() => undo.mutate(c.id)} aria-label={`حذف ثبت ${c.title} برای ${c.fullName}`} className="shrink-0 cursor-pointer rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                <Undo2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
          {!log.isLoading && !(log.data ?? []).length ? <li className="px-4 py-8 text-center text-sm text-muted-foreground">هنوز کسی وارد نشده است.</li> : null}
        </ul>
      </Card>
    </div>
  );
}

/** The person behind the code: who they are, and every thing they may be handed. */
function Person({ r, onMark, busy }: { r: ScanResult; onMark: (kind: "entry" | "workshop" | "addon", refId?: string) => void; busy: boolean }) {
  const p: BadgePerson = r.person;
  return (
    <Card>
      <div className="grid gap-5 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${p.kind === "companion" ? "bg-amber-500/10 text-amber-600" : "bg-primary/10 text-primary"}`}>
            {p.kind === "companion" ? <Users className="size-7" aria-hidden /> : <UserRound className="size-7" aria-hidden />}
          </span>
          <div className="min-w-0 grow">
            <h3 className="text-xl font-extrabold">{p.fullName}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[p.subtitle, p.ticket].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="mt-1 font-mono text-xs tracking-widest text-muted-foreground">{p.code}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${r.active ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-destructive/10 text-destructive"}`}>
            {r.active ? (p.enteredToday ? "امروز وارد شده" : "مجاز به ورود") : "ثبت‌نام فعال نیست"}
          </span>
        </div>

        <div className="grid gap-2">
          <Button size="lg" variant={p.enteredToday ? "ghost" : "primary"} disabled={!r.active || p.enteredToday || busy} onClick={() => onMark("entry")} className="justify-center">
            <DoorOpen className="size-5" aria-hidden />
            {p.enteredToday ? "ورود امروز ثبت شده است" : "ثبت ورود"}
          </Button>
        </div>

        {p.workshops.length ? (
          <Section title="کارگاه‌ها">
            {p.workshops.map((w) => (
              <Entitlement key={w.id} icon={GraduationCap} title={w.title} note={[w.room, w.startsAt ? toFaDigits(time(w.startsAt)) : null].filter(Boolean).join(" · ")} qty={w.qty} used={w.used} disabled={!r.active || busy} onGive={() => onMark("workshop", w.id)} />
            ))}
          </Section>
        ) : null}

        {p.addons.length ? (
          <Section title="غذا، اسکان و سایر موارد">
            {p.addons.map((a) => (
              <Entitlement key={a.id} icon={KIND[a.kind].icon} title={a.title} note={KIND[a.kind].label} qty={a.qty} used={a.used} disabled={!r.active || busy} onGive={() => onMark("addon", a.id)} />
            ))}
          </Section>
        ) : null}

        {!p.workshops.length && !p.addons.length ? <p className="text-sm text-muted-foreground">جز ورود، مورد دیگری در ثبت‌نام این شخص نیست.</p> : null}
      </div>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <h4 className="text-sm font-bold text-muted-foreground">{title}</h4>
      <div className="grid gap-2 @3xl:grid-cols-2">{children}</div>
    </div>
  );
}

function Entitlement({ icon: Icon, title, note, qty, used, disabled, onGive }: { icon: LucideIcon; title: string; note?: string; qty: number; used: number; disabled: boolean; onGive: () => void }) {
  const left = qty - used;
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-3 ${left > 0 ? "border-border bg-card" : "border-transparent bg-muted/60"}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4.5" aria-hidden />
      </span>
      <span className="min-w-0 grow">
        <span className="block truncate text-sm font-semibold">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {note ? `${note} · ` : ""}
          {toFaDigits(`${used}/${qty}`)} تحویل‌شده
        </span>
      </span>
      <Button size="sm" variant={left > 0 ? "primary" : "ghost"} disabled={disabled || left <= 0} onClick={onGive}>
        {left > 0 ? "تحویل" : <Check className="size-4" aria-hidden />}
      </Button>
    </div>
  );
}

/** The camera, where the browser can read a QR itself; otherwise the box above is the way in. */
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!on) return;
    let stop = false;
    let stream: MediaStream | null = null;
    let last = "";
    const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    (async () => {
      try {
        if (!Detector) throw new Error("مرورگر شما خواندن QR را پشتیبانی نمی‌کند؛ کد را دستی وارد کنید.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop) return;
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        }
        const detector = new Detector({ formats: ["qr_code"] });
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const hits = await detector.detect(video.current);
            const value = hits[0]?.rawValue?.trim().toUpperCase();
            if (value && value !== last) {
              last = value;
              onCode(value.replace(/^UNI:/, ""));
            }
          } catch {
            /* a frame that could not be read is not an error */
          }
          if (!stop) setTimeout(() => void tick(), 400);
        };
        void tick();
      } catch (e) {
        setError(e instanceof Error ? e.message : "دوربین در دسترس نیست.");
        setOn(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on, onCode]);

  return (
    <div className="grid gap-2">
      <Button variant="secondary" onClick={() => setOn(!on)} className="w-fit">
        {on ? <CameraOff className="size-4" aria-hidden /> : <Camera className="size-4" aria-hidden />}
        {on ? "بستن دوربین" : "اسکن با دوربین"}
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {on ? (
        <div className="relative w-fit overflow-hidden rounded-2xl border border-border bg-black">
          <video ref={video} muted playsInline className="block size-72 object-cover" />
          <span aria-hidden className="pointer-events-none absolute inset-6 rounded-xl border-2 border-white/80" />
        </div>
      ) : null}
    </div>
  );
}

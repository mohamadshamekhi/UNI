"use client";

import { ArrowLeft, FileText } from "lucide-react";
import { fmtRial } from "@uni/shared/format";
import type { EventDetail, EventPageSection } from "@uni/shared/types";
import { About, Announcements, Banner, Cta, Downloads, Facts, FreeText, Framed, Hero, KeyDates, Links, People, Slider, Sponsors, Stats, fileUrl } from "@uni/shared/ui/conference";

/** blocks drawn in the shared section frame (same list as the site's event page) */
const SHELLED = new Set(["description", "dates", "people", "sponsors", "downloads", "announcements", "text", "stats", "cta", "links", "slider"]);

/**
 * A section as the site draws it, from the organiser's unsaved draft — the same components the
 * event page uses. Event-wide blocks (hero, details, description) need the event itself; until it
 * loads (or when it is not public yet) they show a short placeholder.
 */
export function SectionPreview({ s, e, slug, eventId, files, quiet = false }: { s: EventPageSection; e: EventDetail | undefined; slug: string; eventId: string; files: Record<string, { mimeType: string; sizeBytes: number }>; /** draw nothing for an empty section (the full-page preview) */ quiet?: boolean }) {
  const body = draw(s, e, slug, eventId, files);
  if (!body && quiet) return null;
  if (!body) return <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">هنوز محتوایی ندارد؛ با «ویرایش» پرش کنید.</p>;
  if (s.type === "header") return body;
  return (
    <Framed id={`pv-${s.id}`} s={s} shell={SHELLED.has(s.type)}>
      {body}
    </Framed>
  );
}

function draw(s: EventPageSection, e: EventDetail | undefined, slug: string, eventId: string, files: Record<string, { mimeType: string; sizeBytes: number }>) {
  switch (s.type) {
    case "header": {
      if (!e) return null;
      const image = s.fileId ? fileUrl(slug, eventId, s.fileId) : e.coverFileId ? `/api/proxy/v1/tenants/${slug}/events/${eventId}/cover` : null;
      const cta = (
        <>
          <span className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-[#0b1f52]">
            {s.primaryLabel?.trim() || (e.feeAmount ? "ثبت‌نام و پرداخت" : "ثبت‌نام در رویداد")}
            <ArrowLeft aria-hidden className="size-4" />
          </span>
          {e.callForPapers && (
            <span className="inline-flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white ring-1 ring-gold-bright/60">
              <FileText aria-hidden className="size-4 text-gold-bright" />
              {s.secondaryLabel?.trim() || "ارسال مقاله"}
            </span>
          )}
        </>
      );
      return <Hero e={e} slug={slug} image={image} title={s.title} subtitle={s.subtitle} countdown={s.countdown !== false} cta={cta} first={false} bleed={false} />;
    }
    case "cover":
      // eslint-disable-next-line @next/next/no-img-element
      return e?.coverFileId ? <img src={`/api/proxy/v1/tenants/${slug}/events/${eventId}/cover`} alt="" className="aspect-[16/9] w-full rounded-[1.75rem] object-cover" /> : null;
    case "details":
      return e ? <Facts e={e} /> : null;
    case "description":
      return e?.descriptionHtml ? <About html={e.descriptionHtml} /> : null;
    case "registration":
      return (
        <div className="hero-band relative overflow-hidden rounded-[1.75rem] p-6 text-white">
          <p className="text-sm text-white/70">ثبت‌نام</p>
          <p className="mt-1 text-2xl font-black">{e?.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}</p>
          <span className="mt-4 flex h-11 items-center justify-center rounded-xl bg-white text-sm font-bold text-[#0b1f52]">ثبت‌نام در رویداد</span>
          {e?.callForPapers && <p className="mt-4 border-t border-white/15 pt-3 text-sm text-white/80">فراخوان مقاله و دکمه‌ی ارسال مقاله</p>}
        </div>
      );
    case "banner":
      return s.fileId ? <Banner s={s} slug={slug} eventId={eventId} /> : null;
    case "dates":
      return <KeyDates s={s} />;
    case "people":
      return <People s={s} slug={slug} eventId={eventId} />;
    case "slider":
      return s.items.length ? <Slider s={s} slug={slug} eventId={eventId} /> : null;
    case "sponsors":
      return <Sponsors s={s} slug={slug} eventId={eventId} />;
    case "downloads":
      return <Downloads s={s} slug={slug} eventId={eventId} files={files} />;
    case "announcements":
      return <Announcements s={s} slug={slug} eventId={eventId} />;
    case "text":
      return <FreeText s={s} />;
    case "stats":
      return <Stats s={s} />;
    case "links":
      return <Links s={s} />;
    case "cta":
      return s.title.trim() ? <Cta s={s} href="#" /> : null;
  }
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@uni/shared/api";
import { fmtDate, toFaDigits } from "@uni/shared/format";
import { QueryView } from "@uni/shared/ui/states";
import type { EventDetail, EventPageSection } from "@uni/shared/types";
import { Downloads, Framed, KeyDates, Links, Slider, Sponsors } from "@uni/shared/ui/conference";
import { HeroBackdrop, HeroCurve } from "@uni/shared/ui/hero-band";
import { AnnouncementArchive } from "@/components/events/announcement-archive";
import { PeopleBoard } from "@/components/events/people-board";
import { useTenantSlug } from "@/lib/tenant";

/** Sections with enough in them to earn a page of their own, and what each one is called. */
const TITLE: Partial<Record<EventPageSection["type"], string>> = {
  announcements: "اطلاعیه‌ها",
  dates: "تاریخ‌های مهم",
  people: "چهره‌های همایش",
  sponsors: "حامیان و نمایه‌ها",
  downloads: "فایل‌ها",
  slider: "تصاویر",
  links: "پیوندها",
};
/** what the section's items are called, for the counter on the band */
const NOUN: Partial<Record<EventPageSection["type"], string>> = { announcements: "اطلاعیه", dates: "تاریخ", people: "نفر", sponsors: "حامی", downloads: "فایل", slider: "تصویر", links: "پیوند" };

const countOf = (sec: EventPageSection) => (sec.type === "dates" ? sec.rows.length : "items" in sec && Array.isArray(sec.items) ? sec.items.length : 0);

/**
 * One section of a conference page, in full (EVT-03): the event page shows the first few items of
 * a long list and links here with «نمایش همه», so an archive of dozens of announcements never
 * buries the rest of the page. The band at the top keeps the visitor inside the conference.
 */
export default function EventSectionPage() {
  const slug = useTenantSlug();
  const { id, sectionId } = useParams<{ id: string; sectionId: string }>();
  const q = useQuery({
    queryKey: ["event", slug, id, "anon"],
    queryFn: () => api<EventDetail>(`/v1/events/${id}`, { tenant: slug, public: true }),
  });

  return (
    <QueryView query={q}>
      {(e) => {
        const sec = (e.page?.sections ?? []).find((x) => x.id === sectionId && !x.hidden);
        const known = sec && TITLE[sec.type];
        const heading = (sec && "title" in sec && sec.title?.trim()) || known || "این بخش";
        const count = sec ? countOf(sec) : 0;
        // back to where the «نمایش همه» was, not to the top of a long page
        const back = `/${slug}/events/${e.id}${sec ? `#s-${sec.id}` : ""}`;
        return (
          <div className="flex w-full flex-col pb-16">
            {/* the conference's own band, so a section page never feels like a stray page */}
            <header className="hero-band relative isolate -mt-px overflow-hidden pb-14 text-white sm:pb-20">
              <HeroBackdrop />
              <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pt-9 sm:px-6 lg:px-8 lg:pt-12">
                <Link href={back} className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-sm text-white/85 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                  <ArrowRight aria-hidden className="size-4" />
                  بازگشت به صفحه‌ی همایش
                </Link>
                <div className="flex flex-col gap-2.5">
                  <p className="inline-flex items-center gap-2.5 text-sm font-bold text-gold-bright">
                    <span aria-hidden className="h-0.5 w-6 rounded-full bg-gold-bright" />
                    {e.title}
                  </p>
                  <h1 className="text-[2rem] leading-[1.4] font-black tracking-tight text-balance lg:text-[2.6rem] lg:leading-[1.35]">{heading}</h1>
                  {sec && count > 0 && (
                    <p className="text-white/70">
                      <span className="tabular font-bold text-white">{toFaDigits(String(count))}</span> {NOUN[sec.type] ?? "مورد"} در این بخش
                    </p>
                  )}
                </div>
                <dl className="flex flex-wrap items-center gap-2.5 text-sm">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-white/85 ring-1 ring-white/10">
                    <CalendarDays aria-hidden className="size-4 text-gold-bright" />
                    <dt className="sr-only">زمان برگزاری</dt>
                    <dd className="tabular">{fmtDate(e.startsAt)}</dd>
                  </div>
                  {e.location && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-white/85 ring-1 ring-white/10">
                      <MapPin aria-hidden className="size-4 text-gold-bright" />
                      <dt className="sr-only">مکان</dt>
                      <dd>{e.location}</dd>
                    </div>
                  )}
                </dl>
              </div>
              <HeroCurve />
            </header>
            <div className="@container mx-auto w-full max-w-5xl px-4 pt-6 sm:px-6 lg:px-8">
              {sec && known ? (
                sec.type === "announcements" ? (
                  <AnnouncementArchive s={sec} slug={slug} eventId={e.id} />
                ) : (
                  <Framed id={`s-${sec.id}`} s={sec} shell bare>
                    <Section sec={sec} slug={slug} e={e} />
                  </Framed>
                )
              ) : (
                <p className="rounded-[1.5rem] bg-muted/50 p-10 text-center text-muted-foreground">این بخش دیگر روی صفحه‌ی همایش نیست.</p>
              )}
            </div>
          </div>
        );
      }}
    </QueryView>
  );
}

function Section({ sec, slug, e }: { sec: EventPageSection; slug: string; e: EventDetail }) {
  switch (sec.type) {
    case "dates":
      return <KeyDates s={sec} />;
    case "people":
      // a page of its own gets equal cards, not the event page's row of small circles
      return <PeopleBoard s={sec} slug={slug} eventId={e.id} />;
    case "sponsors":
      return <Sponsors s={sec} slug={slug} eventId={e.id} />;
    case "downloads":
      return <Downloads s={sec} slug={slug} eventId={e.id} files={e.pageFiles ?? {}} columns={2} />;
    case "slider":
      return <Slider s={sec} slug={slug} eventId={e.id} />;
    case "links":
      return <Links s={sec} columns={2} />;
    default:
      return null;
  }
}

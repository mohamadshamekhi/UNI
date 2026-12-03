"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useState } from "react";
import { api } from "@uni/shared/api";
import type { BuiltinPageSection, EventDetail, EventPage, EventPageSection, RowLayout } from "@uni/shared/types";
import { Band, Hero, SectionNav, fileUrl } from "@uni/shared/ui/conference";
import { SectionPreview } from "@/components/events/page-preview";

/**
 * The conference page as the site draws it, from the editor's unsaved draft. The editor opens this
 * in a frame (so tablet and phone widths are real viewports) and posts the draft on every change.
 */
export default function EventPagePreview() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  );
}

const NAV: Record<string, string> = { details: "مشخصات", description: "درباره", registration: "ثبت‌نام", dates: "تاریخ‌های مهم", people: "سخنرانان", sponsors: "حامیان", downloads: "فایل‌ها", announcements: "اطلاعیه‌ها", text: "متن", stats: "در یک نگاه" };
const narrow = (layout: RowLayout, column: number) => (layout === "2-1" && column === 1) || (layout === "1-2" && column === 0);

function Preview() {
  const params = useSearchParams();
  const slug = params.get("slug") ?? "";
  const id = params.get("id") ?? "";
  const [draft, setDraft] = useState<EventPage | null>(null);
  const detail = useQuery({ queryKey: ["event-public", slug, id], queryFn: () => api<EventDetail>(`/v1/events/${id}`, { tenant: slug }), enabled: !!slug && !!id, retry: false });

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== "event-page-draft") return;
      setDraft(e.data.page as EventPage);
    };
    window.addEventListener("message", onMessage);
    // tell the editor we are listening, so it sends the current draft
    window.parent.postMessage({ type: "event-page-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const e = detail.data;
  const page = draft ?? e?.page;
  if (!e || !page) return <p className="grid min-h-screen place-items-center text-sm text-muted-foreground">در حال آماده‌سازی پیش‌نمایش…</p>;

  const visible = page.sections.filter((s) => !s.hidden);
  const byId = new Map(visible.map((s) => [s.id, s] as const));
  const header = visible.find((s) => s.type === "header") as BuiltinPageSection | undefined;
  const files = e.pageFiles ?? {};
  const rows = (page.rows ?? []).map((r) => ({ ...r, columns: r.columns.map((c) => c.map((x) => byId.get(x)).filter((s): s is EventPageSection => !!s)) })).filter((r) => r.columns.some((c) => c.length));
  const navItems = rows
    .flatMap((r) => r.columns.flat())
    .filter((s) => NAV[s.type])
    .map((s) => ({ id: `pv-${s.id}`, label: ("title" in s && s.title?.trim()) || NAV[s.type]! }));
  const heroFirst = rows[0]?.columns[0]?.[0]?.type === "header";
  const image = header?.fileId ? fileUrl(slug, id, header.fileId) : e.coverFileId ? `/api/proxy/v1/tenants/${slug}/events/${id}/cover` : null;
  const cta = (
    <span className="inline-flex h-13 items-center rounded-full bg-white px-7 font-bold text-[#0b1f52]">{header?.primaryLabel?.trim() || (e.feeAmount ? "ثبت‌نام و پرداخت" : "ثبت‌نام در رویداد")}</span>
  );

  return (
    // the site's frame: a header bar, then the page inside the site width; bands break out of it
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
      <header className="sticky top-0 z-40 flex h-16 items-center border-b border-border/70 bg-background/85 px-4 backdrop-blur-xl sm:px-8">
        <span className="font-black">{e.host?.nameFa ?? "سایت دانشگاه"}</span>
        <span className="ms-auto rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-on-primary">ثبت‌نام</span>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-12 pb-16">
        {!heroFirst && <SectionNav items={navItems} onHero={false} />}
        {rows.map((r, i) => {
          const only = r.columns.flat();
          if (only.length === 1 && only[0]!.type === "header")
            return (
              <Fragment key={r.id}>
                <Hero e={e} slug={slug} image={image} title={header?.title} subtitle={header?.subtitle} countdown={header?.countdown !== false} cta={cta} first={i === 0} next={rows[i + 1]?.background} />
                {i === 0 && <SectionNav items={navItems} />}
              </Fragment>
            );
          return (
            <Band key={r.id} layout={r.layout} background={r.background} width={r.width} flush={only.every((s) => s.type === "banner")}>
              {r.columns.map((col, c) => (
                <div key={c} className={`flex min-w-0 flex-col gap-8 ${narrow(r.layout, c) ? "lg:sticky lg:top-32 lg:self-start" : ""}`}>
                  {col.map((s) => (
                    <SectionPreview key={s.id} s={s} e={e} slug={slug} eventId={id} files={files} quiet />
                  ))}
                </div>
              ))}
            </Band>
          );
        })}
      </main>
    </div>
  );
}

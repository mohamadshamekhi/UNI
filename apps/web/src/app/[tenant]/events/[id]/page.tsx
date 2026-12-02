"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, CalendarDays, CheckCircle2, Download, Megaphone, Clock, FileText, MapPin, Users, Video, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Fragment, useId, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, errorMessage } from "@uni/shared/api";
import { fmtBytes, fmtDate, fmtDateTime, fmtNum, fmtRial } from "@uni/shared/format";
import { EVENT_STATUS, REGISTRATION_STATUS, REVIEW_MODE } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import { Button } from "@uni/shared/ui/button";
import { FormFields, type FormValues } from "@uni/shared/ui/form-fields";
import { QueryView } from "@uni/shared/ui/states";
import type { TextPageSection, AnnouncementsPageSection, BannerPageSection, DatesPageSection, DownloadsPageSection, EventDetail, EventPageSection, PageArea, PeoplePageSection, SponsorsPageSection } from "@uni/shared/types";
import { useSession, useTenantSlug } from "@/lib/tenant";

/** Event detail and registration (EVT-03/04/05/07). */
export default function EventPage() {
  const slug = useTenantSlug();
  const { id } = useParams<{ id: string }>();
  const session = useSession();
  const qc = useQueryClient();
  const router = useRouter();
  // eligibility and "mine" depend on who is signed in, so the cache is per user and waits for the session
  const viewer = session.data?.id ?? "anon";
  const q = useQuery({
    queryKey: ["event", slug, id, viewer],
    queryFn: () => api<EventDetail>(`/v1/events/${id}`, { tenant: slug, public: true }),
    enabled: !session.isPending,
  });
  const [values, setValues] = useState<FormValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const register = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await api<{ paymentId: string | null; status: string }>(`/v1/events/${id}/registrations`, { method: "POST", tenant: slug, body: { answers: values } });
      if (r.status === "awaiting_payment" && r.paymentId) {
        router.push(`/${slug}/payments/${r.paymentId}`);
        return;
      }
      await qc.invalidateQueries({ queryKey: ["event", slug, id] });
    } catch (err) {
      if (err instanceof ApiError && err.details?.fields && typeof err.details.fields === "object") setFieldErrors(err.details.fields as Record<string, string>);
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const cancel = async (regId: string) => {
    if (!window.confirm("ثبت‌نام شما لغو شود؟")) return;
    setPending(true);
    try {
      await api(`/v1/me/event-registrations/${regId}/cancel`, { method: "POST", tenant: slug });
      await qc.invalidateQueries({ queryKey: ["event", slug, id] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <QueryView query={q}>
      {(e) => {
        // the organiser's layout (panel → «صفحه همایش»); built-in blocks always exist
        const blocks: Record<string, (sec: EventPageSection) => ReactNode> = {
          cover: () =>
            e.coverFileId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/proxy/v1/tenants/${slug}/events/${e.id}/cover`} alt="" className="aspect-[16/9] w-full rounded-3xl object-cover" />
            ),
          header: () => (
            <header className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={EVENT_STATUS[e.status].tone}>{EVENT_STATUS[e.status].label}</Badge>
                {e.category && <span className="text-sm text-muted-foreground">{e.category}</span>}
                {e.host && <span className="text-sm text-muted-foreground">· میزبان: {e.host.nameFa}</span>}
              </div>
              <h1 className="text-2xl font-black leading-[1.6] sm:text-3xl">{e.title}</h1>
              {e.organizer && <p className="text-muted-foreground">برگزارکننده: {e.organizer}</p>}
            </header>
          ),
          details: () => (
            <dl data-guide="event-info" className="grid gap-3 rounded-3xl border border-border bg-card p-5 sm:grid-cols-2">
              <Info icon={CalendarDays} label="زمان">
                {fmtDateTime(e.startsAt)} تا {fmtDateTime(e.endsAt)}
              </Info>
              {e.location && <Info icon={MapPin} label="مکان">{e.location}</Info>}
              {e.onlineUrl && (
                <Info icon={Video} label="برخط">
                  {e.onlineUrl === "registered-only" ? "پیوند پس از ثبت‌نام نمایش داده می‌شود" : <a href={e.onlineUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-primary underline">{e.onlineUrl}</a>}
                </Info>
              )}
              {e.capacity && <Info icon={Users} label="ظرفیت">{fmtNum(e.taken)} از {fmtNum(e.capacity)} نفر</Info>}
              <Info icon={Wallet} label="هزینه">{e.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}</Info>
              {e.registrationDeadline && <Info icon={Clock} label="مهلت ثبت‌نام">{fmtDateTime(e.registrationDeadline)}</Info>}
            </dl>
          ),
          description: () =>
            e.descriptionHtml && <div className="rich" dangerouslySetInnerHTML={{ __html: e.descriptionHtml }} />,
          registration: () => (
            <aside aria-labelledby="reg" data-guide="event-register" className="h-fit rounded-3xl border border-border bg-card p-5">
            <h2 id="reg" className="text-lg font-bold">ثبت‌نام</h2>
            {e.mine && e.mine.status !== "cancelled" ? (
              <div className="mt-4 flex flex-col gap-3">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 aria-hidden className="size-5 text-success" />
                  <Badge tone={REGISTRATION_STATUS[e.mine.status].tone}>{REGISTRATION_STATUS[e.mine.status].label}</Badge>
                </p>
                <p className="text-sm text-muted-foreground">
                  کد ثبت‌نام: <span dir="ltr" className="font-mono font-bold text-foreground">{e.mine.code}</span>
                </p>
                {e.mine.status === "awaiting_payment" && e.mine.paymentId && (
                  <>
                    <p className="text-sm leading-7 text-muted-foreground">جای شما نگه داشته شده است؛ ثبت‌نام پس از پرداخت هزینه قطعی می‌شود.</p>
                    <Link href={`/${slug}/payments/${e.mine.paymentId}`} className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
                      پرداخت {fmtRial(e.feeAmount)}
                    </Link>
                  </>
                )}
                {e.mine.status === "waitlisted" && <p className="text-sm leading-7 text-muted-foreground">با آزاد شدن ظرفیت، ثبت‌نام شما خودکار قطعی می‌شود و پیام دریافت می‌کنید.</p>}
                {e.mine.status === "pending" && <p className="text-sm leading-7 text-muted-foreground">ثبت‌نام شما پس از تأیید برگزارکننده قطعی می‌شود.</p>}
                {e.allowCancel && e.status !== "held" && e.mine.status !== "rejected" && (
                  <Button variant="secondary" loading={pending} onClick={() => void cancel(e.mine!.id)}>
                    لغو ثبت‌نام
                  </Button>
                )}
              </div>
            ) : !e.registration.open ? (
              <p className="mt-3 text-sm leading-7 text-muted-foreground">{e.status === "cancelled" ? "این رویداد لغو شده است." : "ثبت‌نام این رویداد در حال حاضر باز نیست."}</p>
            ) : session.isPending ? (
              <div aria-hidden className="mt-3 h-11 animate-pulse rounded-full bg-muted" />
            ) : !session.data ? (
              <div className="mt-3 flex flex-col gap-3">
                <p className="text-sm leading-7 text-muted-foreground">برای ثبت‌نام وارد حساب خود شوید.</p>
                <Link href={`/${slug}/login?next=${encodeURIComponent(`/${slug}/events/${e.id}`)}`} className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
                  ورود و ثبت‌نام
                </Link>
              </div>
            ) : !e.registration.eligible ? (
              <p className="mt-3 text-sm leading-7 text-muted-foreground">ثبت‌نام این رویداد برای گروه مشخصی است و شما در آن قرار ندارید.</p>
            ) : (
              <form onSubmit={register} noValidate className="mt-4 flex flex-col gap-4">
                {e.registration.full && <p role="status" className="rounded-2xl bg-warning-bg p-3 text-sm leading-7">ظرفیت تکمیل است؛ {e.waitlist ? "در فهرست انتظار قرار می‌گیرید." : "امکان ثبت‌نام نیست."}</p>}
                {e.form.length > 0 && <FormFields fields={e.form} values={values} onChange={setValues} errors={fieldErrors} tenant={e.host?.slug ?? slug} showInternal={false} />}
                {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                <Button type="submit" loading={pending} disabled={e.registration.full && !e.waitlist}>
                  {e.registration.full ? "ورود به فهرست انتظار" : e.feeAmount ? `ثبت‌نام و پرداخت ${fmtRial(e.feeAmount)}` : "ثبت‌نام"}
                </Button>
              </form>
            )}
            {error && e.mine && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            {e.callForPapers && (
              <section aria-labelledby="cfp" data-guide="event-cfp" className="mt-5 border-t border-border pt-5">
                <h2 id="cfp" className="flex items-center gap-2 text-lg font-bold">
                  <FileText aria-hidden className="size-5 text-primary" />
                  فراخوان مقاله
                </h2>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">
                  داوری {e.callForPapers.reviewMode ? REVIEW_MODE[e.callForPapers.reviewMode].label : ""}
                  {e.callForPapers.deadline && <> · مهلت ارسال {fmtDateTime(e.callForPapers.deadline)}</>}
                </p>
                {e.callForPapers.flow && (
                  <ol aria-label="مراحل مقاله" className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    {[
                      ...(e.callForPapers.flow.screening ? ["بررسی اولیه"] : []),
                      "داوری",
                      ...(e.callForPapers.flow.presentation ? ["تعیین نوع ارائه"] : []),
                      ...(e.callForPapers.flow.finalVersion.enabled ? ["نسخه نهایی"] : []),
                      ...(e.callForPapers.flow.fee.enabled ? [`هزینه ${fmtRial(e.callForPapers.flow.fee.amount)}`] : []),
                      ...(e.callForPapers.flow.autoRegister ? ["ثبت‌نام خودکار در رویداد"] : []),
                    ].map((x) => (
                      <li key={x} className="rounded-full bg-muted px-2.5 py-1">{x}</li>
                    ))}
                  </ol>
                )}
                {!e.callForPapers.open ? (
                  <p className="mt-2 text-sm text-muted-foreground">مهلت ارسال مقاله گذشته است.</p>
                ) : session.isPending ? (
                  <div aria-hidden className="mt-3 h-11 animate-pulse rounded-full bg-muted" />
                ) : !session.data ? (
                  <>
                    <Link href={`/${slug}/login?next=${encodeURIComponent(`/${slug}/events/${e.id}`)}`} data-guide="event-submit-login" className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full border border-border text-sm font-semibold hover:bg-muted">
                      ورود برای ارسال مقاله
                    </Link>
                    {e.callForPapers.openToAll && (
                      <p className="mt-2 text-center text-sm text-muted-foreground">
                        عضو دانشگاه نیستید؟{" "}
                        <Link href={`/${slug}/signup?next=${encodeURIComponent(`/${slug}/events/${e.id}`)}`} className="font-medium text-primary underline">
                          ساخت حساب
                        </Link>
                      </p>
                    )}
                  </>
                ) : e.callForPapers.eligible ? (
                  <Link href={`/${slug}/papers/new?event=${e.id}`} data-guide="event-submit" className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full border border-primary text-sm font-semibold text-primary hover:bg-primary/5">
                    ارسال مقاله به همایش
                  </Link>
                ) : (
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {e.callForPapers.ownMembersOnly ? "ارسال مقاله فقط برای اعضای دانشگاه برگزارکننده است." : "ارسال مقاله به این همایش برای گروه مشخصی است و شما در آن قرار ندارید."}
                  </p>
                )}
              </section>
            )}
          </aside>
          ),
          banner: (sec) => (sec.type === "banner" ? <Banner s={sec} slug={slug} eventId={e.id} /> : null),
          dates: (sec) => (sec.type === "dates" ? <KeyDates s={sec} /> : null),
          people: (sec) => (sec.type === "people" ? <People s={sec} slug={slug} eventId={e.id} /> : null),
          sponsors: (sec) => (sec.type === "sponsors" ? <Sponsors s={sec} slug={slug} eventId={e.id} /> : null),
          text: (sec) => (sec.type === "text" ? <FreeText s={sec} /> : null),
          announcements: (sec) => (sec.type === "announcements" ? <Announcements s={sec} slug={slug} eventId={e.id} /> : null),
          downloads: (sec) => (sec.type === "downloads" ? <Downloads s={sec} slug={slug} eventId={e.id} files={e.pageFiles ?? {}} /> : null),
        };
        const visible = (e.page?.sections ?? []).filter((sec) => !sec.hidden);
        const area = (a: PageArea) => visible.filter((sec) => sec.area === a).map((sec) => <Fragment key={sec.id}>{blocks[sec.type]?.(sec)}</Fragment>);
        const side = area("side");
        return (
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
            <Link href={`/${slug}/events`} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowRight aria-hidden className="size-4" />
              همه رویدادها
            </Link>
            {area("top")}
            <div className={side.length ? "grid gap-6 lg:grid-cols-[1fr_22rem]" : "flex flex-col"}>
              <article className="flex min-w-0 flex-col gap-5">{area("main")}</article>
              {side.length > 0 && <div className="flex h-fit min-w-0 flex-col gap-5 lg:sticky lg:top-24">{side}</div>}
            </div>
          </div>
        );
      }}
    </QueryView>
  );
}

function Info({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon aria-hidden className="mt-1 size-5 shrink-0 text-muted-foreground" />
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 leading-7">{children}</dd>
      </div>
    </div>
  );
}

/** Organiser's banner: a wide image with an optional subtitle over it. */
function Banner({ s, slug, eventId }: { s: BannerPageSection; slug: string; eventId: string }) {
  const src = s.fileId ? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${s.fileId}` : null;
  if (!src && !s.subtitle) return null;
  return (
    <section className={`relative isolate overflow-hidden rounded-3xl bg-muted ${s.size === "short" ? "aspect-[4/1] min-h-28" : "aspect-[16/6] min-h-44"}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={s.subtitle ?? ""} className="absolute inset-0 -z-10 size-full object-cover" />
      )}
      {s.subtitle && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-5 pt-10 pb-5 sm:px-8 sm:pb-7">
          <p className="text-lg font-black leading-8 text-white sm:text-2xl sm:leading-10">{s.subtitle}</p>
        </div>
      )}
    </section>
  );
}

/** Organiser's key dates: past ones dimmed, the next one marked as upcoming. */
function KeyDates({ s }: { s: DatesPageSection }) {
  const headingId = useId();
  if (!s.rows.length) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const next = s.rows.findIndex((r) => r.date >= today);
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-border bg-card p-5">
      <h2 id={headingId} className="flex items-center gap-2 text-lg font-bold">
        <CalendarClock aria-hidden className="size-5 text-primary" />
        {s.title?.trim() || "تاریخ‌های مهم"}
      </h2>
      <ol className="mt-3 flex flex-col divide-y divide-border">
        {s.rows.map((r, i) => {
          const past = r.date < today;
          return (
            <li key={i} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 ${past ? "text-muted-foreground" : ""}`}>
              <span className="font-medium">{r.label}</span>
              <span className="flex flex-wrap items-center gap-2">
                <time dateTime={r.date} className={`tabular font-semibold ${past ? "" : "text-foreground"}`}>
                  {fmtDate(`${r.date}T12:00:00Z`)}
                </time>
                {r.note && <Badge tone="warning">{r.note}</Badge>}
                {i === next ? <Badge tone="info">پیش رو</Badge> : past ? <span className="text-xs">گذشته</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Speakers / secretaries: photo (or initials), name, role; the card links out when given a link. */
function People({ s, slug, eventId }: { s: PeoplePageSection; slug: string; eventId: string }) {
  const headingId = useId();
  if (!s.items.length) return null;
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-border bg-card p-5">
      <h2 id={headingId} className="flex items-center gap-2 text-lg font-bold">
        <Users aria-hidden className="size-5 text-primary" />
        {s.title?.trim() || "سخنرانان"}
      </h2>
      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
        {s.items.map((p, i) => {
          const initials = p.name.replace(/^(دکتر|مهندس|استاد|پروفسور)\s+/, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("\u200c");
          const body = (
            <>
              <span className="mx-auto grid size-24 place-items-center overflow-hidden rounded-full bg-muted text-xl font-black text-muted-foreground ring-4 ring-card">
                {p.fileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${p.fileId}`} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <span aria-hidden>{initials}</span>
                )}
              </span>
              <span className="mt-3 block font-bold leading-7">{p.name}</span>
              {p.role && <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">{p.role}</span>}
            </>
          );
          return (
            <li key={i} className="text-center">
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" className="block rounded-2xl p-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-primary">
                  {body}
                </a>
              ) : (
                <div className="p-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Sponsors and indexing services: a row of logos (the name when there is none), linking out when given. */
function Sponsors({ s, slug, eventId }: { s: SponsorsPageSection; slug: string; eventId: string }) {
  const headingId = useId();
  if (!s.items.length) return null;
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-border bg-card p-5">
      <h2 id={headingId} className="text-lg font-bold">
        {s.title?.trim() || "حامیان و نمایه‌ها"}
      </h2>
      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
        {s.items.map((p, i) => {
          const body = p.fileId ? (
            // logos sit on white so dark-mode pages keep their colours
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${p.fileId}`} alt={p.name} title={p.name} loading="lazy" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-center text-sm font-semibold leading-6 text-slate-700">{p.name}</span>
          );
          const box = "flex h-24 items-center justify-center rounded-2xl border border-border bg-white p-3";
          return (
            <li key={i}>
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" aria-label={p.name} className={`${box} transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary`}>
                  {body}
                </a>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const FILE_KIND: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "image/png": "تصویر",
  "image/jpeg": "تصویر",
};

/** Files to download (paper template, poster…): name, type and size, and a download button. */
function Downloads({ s, slug, eventId, files }: { s: DownloadsPageSection; slug: string; eventId: string; files: Record<string, { mimeType: string; sizeBytes: number }> }) {
  const headingId = useId();
  if (!s.items.length) return null;
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-border bg-card p-5">
      <h2 id={headingId} className="flex items-center gap-2 text-lg font-bold">
        <Download aria-hidden className="size-5 text-primary" />
        {s.title?.trim() || "فایل‌ها"}
      </h2>
      <ul className="mt-3 flex flex-col divide-y divide-border">
        {s.items.map((d, i) => {
          const m = files[d.fileId];
          return (
            <li key={i} className="flex flex-wrap items-center gap-3 py-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-info-bg text-primary">
                <FileText className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-7">{d.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {[m ? FILE_KIND[m.mimeType] ?? "فایل" : null, m ? fmtBytes(m.sizeBytes) : null, d.note].filter(Boolean).join(" · ")}
                </span>
              </span>
              <a
                href={`/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${d.fileId}?download=1`}
                download
                aria-label={`دانلود ${d.name}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
              >
                <Download aria-hidden className="size-4" />
                دانلود
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Organiser's announcements in their order (newest on top by default); recent ones marked new. */
function Announcements({ s, slug, eventId }: { s: AnnouncementsPageSection; slug: string; eventId: string }) {
  const headingId = useId();
  // "new" = within the last week, Tehran calendar; fixed for this visit
  const [weekAgo] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - 7 * 86_400_000)));
  if (!s.items.length) return null;
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-border bg-card p-5">
      <h2 id={headingId} className="flex items-center gap-2 text-lg font-bold">
        <Megaphone aria-hidden className="size-5 text-primary" />
        {s.title?.trim() || "اطلاعیه‌ها"}
      </h2>
      <ol className="mt-3 flex flex-col divide-y divide-border">
        {s.items.map((a, i) => {
          const poster = a.fileId ? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${a.fileId}` : null;
          return (
            <li key={i} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <time dateTime={a.date} className="tabular">
                    {fmtDate(`${a.date}T12:00:00Z`)}
                  </time>
                  {a.date >= weekAgo && <Badge tone="info">تازه</Badge>}
                </p>
                <h3 className="mt-1 font-bold leading-7">{a.title}</h3>
                {a.body && <p className="mt-1.5 text-sm leading-7 whitespace-pre-line text-muted-foreground">{a.body}</p>}
              </div>
              {poster && (
                <a href={poster} target="_blank" rel="noopener" className="shrink-0 sm:w-40" aria-label={`پوستر «${a.title}» در اندازه‌ی کامل`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={poster} alt="" loading="lazy" className="w-full rounded-2xl border border-border object-cover" />
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Organiser's free text (formatting cleaned by the API when saved). */
function FreeText({ s }: { s: TextPageSection }) {
  const headingId = useId();
  if (!s.html.trim() && !s.title?.trim()) return null;
  return (
    <section aria-labelledby={s.title?.trim() ? headingId : undefined} className="rounded-3xl border border-border bg-card p-5">
      {s.title?.trim() && (
        <h2 id={headingId} className="mb-3 text-lg font-bold">
          {s.title}
        </h2>
      )}
      <div className="rich" dangerouslySetInnerHTML={{ __html: s.html }} />
    </section>
  );
}

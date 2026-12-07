"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, Clock, FileText, Megaphone, MessagesSquare, QrCode } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Fragment, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, errorMessage } from "@uni/shared/api";
import { fmtDateTime, fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { REGISTRATION_STATUS, REVIEW_MODE } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import { Button } from "@uni/shared/ui/button";
import { FormFields, type FormValues } from "@uni/shared/ui/form-fields";
import { QueryView } from "@uni/shared/ui/states";
import type { BuiltinPageSection, EventBasket, EventDetail, EventPageSection, EventQuote, RowLayout } from "@uni/shared/types";
import { About, Announcements, Band, Banner, Cta, Downloads, Framed, Links, Stats, Facts, fileUrl, FreeText, Hero, JumpLink, KeyDates, People, SECTION_CAP as CAP, SectionNav, Slider, Sponsors } from "@uni/shared/ui/conference";
import { emptyBasket, fromPrice, RegistrationBasket } from "@/components/events/ticket-picker";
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
  // EVT-10/11: the basket (group, workshops, meals, companions) and the total the server worked out
  const [basket, setBasket] = useState<EventBasket>(emptyBasket);
  const [quote, setQuote] = useState<EventQuote | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const register = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await api<{ paymentId: string | null; status: string }>(`/v1/events/${id}/registrations`, {
        method: "POST",
        tenant: slug,
        body: { answers: values, basket: { ...basket, discountCode: quote?.code ?? undefined } },
      });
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
        const visible = (e.page?.sections ?? []).filter((sec) => !sec.hidden);
        // the title block is the page hero: its own picture (set in the panel) or else the event's cover
        const header = visible.find((sec) => sec.type === "header") as BuiltinPageSection | undefined;
        const coverInHero = !!header && !header.fileId && !!e.coverFileId;
        const heroImage = header?.fileId ? fileUrl(slug, e.id, header.fileId) : coverInHero ? `/api/proxy/v1/tenants/${slug}/events/${e.id}/cover` : null;
        // EVT-10: with groups, the stub shows the cheapest open one; without them, the single fee
        const price = e.tickets.length ? fromPrice(e.tickets) : e.feeAmount ? fmtRial(e.feeAmount) : null;
        // what the button will charge: the quote when a group is picked, else the event's own fee
        const payable = e.tickets.length || quote ? (quote?.total ?? null) : e.feeAmount;
        // long lists are cut here and continue on the section's own page («نمایش همه»)
        const sectionHref = (sectionId: string) => `/${slug}/events/${e.id}/sections/${sectionId}`;
        const blocks: Record<string, (sec: EventPageSection) => ReactNode> = {
          cover: () =>
            e.coverFileId && !coverInHero && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/proxy/v1/tenants/${slug}/events/${e.id}/cover`} alt="" className="aspect-[16/9] w-full rounded-[1.75rem] object-cover" />
            ),
          header: () => null,
          details: () => <Facts e={e} />,
          description: () => e.descriptionHtml && <About html={e.descriptionHtml} />,
          registration: () => (
            <aside id="register" aria-labelledby="reg" data-guide="event-register" className="relative h-fit scroll-mt-36 drop-shadow-[0_28px_36px_rgb(15_23_42/0.13)]">
            {/* a ticket: the price stub and the form, with round bites cut out where they tear apart */}
            <div style={NOTCH.bottom} className="hero-band relative isolate overflow-hidden rounded-t-[2rem] px-7 pt-6 pb-8 text-white">
              <span aria-hidden className="aurora aurora-2 -top-16 -end-10 size-48 opacity-60" />
              <h2 id="reg" className="flex items-center justify-between text-sm font-semibold text-white/70">
                بلیت ثبت‌نام
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/85">{e.registration.open ? "باز" : "بسته"}</span>
              </h2>
              <p className="mt-2 text-[2.6rem] leading-tight font-black tracking-tight tabular">{price ?? "رایگان"}</p>
              {!price && <p className="mt-1 text-sm text-white/65">شرکت در این رویداد هزینه‌ای ندارد</p>}
              {e.tickets.length > 1 && <p className="mt-1 text-sm text-white/65">{toFaDigits(String(e.tickets.length))} گروه ثبت‌نام؛ گروه خود را پایین انتخاب کنید</p>}
              {e.capacity && (
                <div className="mt-4">
                  <p className="flex justify-between text-xs text-white/75">
                    <span>ظرفیت</span>
                    <span className="tabular">
                      {fmtNum(e.taken)} از {fmtNum(e.capacity)}
                    </span>
                  </p>
                  <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15">
                    <span className="block h-full rounded-full bg-gold-bright" style={{ width: `${Math.min(100, Math.round((e.taken / e.capacity) * 100))}%` }} />
                  </span>
                </div>
              )}
              {e.registrationDeadline && (
                <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/10">
                  <Clock aria-hidden className="size-3.5 text-gold-bright" />
                  مهلت ثبت‌نام: <span className="tabular">{fmtDateTime(e.registrationDeadline)}</span>
                </p>
              )}
            </div>
            <div style={NOTCH.top} className="relative rounded-b-[2rem] border border-t-0 border-border/60 bg-card p-7 before:absolute before:inset-x-7 before:top-0 before:border-t-2 before:border-dashed before:border-border">
            {e.mine && e.mine.status !== "cancelled" ? (
              <div className="flex flex-col gap-3">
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
                      پرداخت هزینه ثبت‌نام
                    </Link>
                  </>
                )}
                {e.forum?.enabled && (
                  <Link href={`/${slug}/events/${e.id}/forum`} className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold hover:bg-muted">
                    <MessagesSquare aria-hidden className="size-4" />
                    تالار گفتگو
                  </Link>
                )}
                {["registered", "approved", "pending"].includes(e.mine.status) && (
                  <Link href={`/${slug}/events/${e.id}/badge`} className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold hover:bg-muted">
                    <QrCode aria-hidden className="size-4" />
                    کارت ورود من
                  </Link>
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
              <p className="text-sm leading-7 text-muted-foreground">{e.status === "cancelled" ? "این رویداد لغو شده است." : "ثبت‌نام این رویداد در حال حاضر باز نیست."}</p>
            ) : session.isPending ? (
              <div aria-hidden className="h-11 animate-pulse rounded-full bg-muted" />
            ) : !session.data ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm leading-7 text-muted-foreground">برای ثبت‌نام وارد حساب خود شوید.</p>
                <Link href={`/${slug}/login?next=${encodeURIComponent(`/${slug}/events/${e.id}`)}`} className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
                  ورود و ثبت‌نام
                </Link>
              </div>
            ) : !e.registration.eligible ? (
              <p className="text-sm leading-7 text-muted-foreground">ثبت‌نام این رویداد برای گروه مشخصی است و شما در آن قرار ندارید.</p>
            ) : (
              <form onSubmit={register} noValidate className="flex flex-col gap-4">
                {e.registration.full && <p role="status" className="rounded-2xl bg-warning-bg p-3 text-sm leading-7">ظرفیت تکمیل است؛ {e.waitlist ? "در فهرست انتظار قرار می‌گیرید." : "امکان ثبت‌نام نیست."}</p>}
                {(e.tickets.length > 0 || e.workshops.length > 0 || e.addons.length > 0 || e.companions.enabled) && (
                  <RegistrationBasket e={e} slug={slug} basket={basket} onBasket={setBasket} quote={quote} onQuote={setQuote} />
                )}
                {e.form.length > 0 && <FormFields fields={e.form} values={values} onChange={setValues} errors={fieldErrors} tenant={e.host?.slug ?? slug} showInternal={false} />}
                {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                <Button type="submit" loading={pending} disabled={(e.registration.full && !e.waitlist) || (e.tickets.length > 0 && !basket.ticketId) || basket.companions.some((c) => c.fullName.trim().length < 2)}>
                  {e.registration.full
                    ? "ورود به فهرست انتظار"
                    : e.tickets.length && !basket.ticketId
                      ? "گروه ثبت‌نام را انتخاب کنید"
                      : payable
                        ? `ثبت‌نام و پرداخت ${fmtRial(payable)}`
                        : "ثبت‌نام"}
                </Button>
              </form>
            )}
            {e.hasProgram && (
              <Link href={`/${slug}/events/${e.id}/program`} className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold hover:bg-muted">
                <CalendarClock aria-hidden className="size-4" />
                برنامه همایش
              </Link>
            )}
            {e.hasCalls && (
              <Link href={`/${slug}/events/${e.id}/calls`} className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold hover:bg-muted">
                <Megaphone aria-hidden className="size-4" />
                فراخوان‌های همایش
              </Link>
            )}
            {error && e.mine && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            {e.callForPapers && (
              <section id="call" aria-labelledby="cfp" data-guide="event-cfp" className="mt-7 scroll-mt-36 rounded-[1.5rem] bg-muted/50 p-5 ring-1 ring-border/60">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[#7b5cff] text-white shadow-[0_10px_20px_-10px] shadow-primary">
                    <FileText className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 id="cfp" className="leading-7 font-black">فراخوان مقاله</h2>
                    <p className="text-xs leading-6 text-muted-foreground tabular">
                      {e.callForPapers.deadline ? `مهلت ارسال: ${fmtDateTime(e.callForPapers.deadline)}` : "ارسال مقاله از طریق سامانه"}
                    </p>
                  </div>
                </div>
                {e.callForPapers.reviewMode && <p className="mt-3 text-sm text-muted-foreground">داوری {REVIEW_MODE[e.callForPapers.reviewMode].label}</p>}
                {e.callForPapers.flow && (
                  <ol aria-label="مراحل مقاله" className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-foreground/80 [&>li+li]:before:me-1.5 [&>li+li]:before:text-muted-foreground [&>li+li]:before:content-['←']">
                    {[
                      ...(e.callForPapers.flow.screening ? ["بررسی اولیه"] : []),
                      "داوری",
                      ...(e.callForPapers.flow.presentation ? ["تعیین نوع ارائه"] : []),
                      ...(e.callForPapers.flow.finalVersion.enabled ? ["نسخه نهایی"] : []),
                      ...(e.callForPapers.flow.fee.enabled ? [`هزینه ${fmtRial(e.callForPapers.flow.fee.amount)}`] : []),
                      ...(e.callForPapers.flow.autoRegister ? ["ثبت‌نام خودکار در رویداد"] : []),
                    ].map((x) => (
                      <li key={x} className="flex items-center">
                        <span className="rounded-full bg-card px-2.5 py-1 ring-1 ring-border/70">{x}</span>
                      </li>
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
            </div>
          </aside>
          ),
          banner: (sec) => (sec.type === "banner" ? <Banner s={sec} slug={slug} eventId={e.id} /> : null),
          dates: (sec) => (sec.type === "dates" ? <KeyDates s={sec} max={CAP.dates} moreHref={sectionHref(sec.id)} /> : null),
          people: (sec) => (sec.type === "people" ? <People s={sec} slug={slug} eventId={e.id} max={sec.style === "compact" ? CAP.peopleCompact : CAP.people} moreHref={sectionHref(sec.id)} /> : null),
          sponsors: (sec) => (sec.type === "sponsors" ? <Sponsors s={sec} slug={slug} eventId={e.id} max={CAP.sponsors} moreHref={sectionHref(sec.id)} /> : null),
          text: (sec) => (sec.type === "text" ? <FreeText s={sec} /> : null),
          stats: (sec) => (sec.type === "stats" ? <Stats s={sec} /> : null),
          links: (sec) => (sec.type === "links" ? <Links s={sec} max={CAP.links} moreHref={sectionHref(sec.id)} /> : null),
          slider: (sec) => (sec.type === "slider" ? <Slider s={sec} slug={slug} eventId={e.id} /> : null),
          cta: (sec) => {
            if (sec.type !== "cta") return null;
            // a button only where it leads somewhere now (registration open, call open)
            const href = sec.target === "link" ? (sec.link ?? null) : sec.target === "call" ? (e.callForPapers?.open ? "#call" : null) : e.registration.open && !(e.mine && e.mine.status !== "cancelled") ? "#register" : null;
            return <Cta s={sec} href={href} />;
          },
          announcements: (sec) =>
            sec.type === "announcements" ? <Announcements s={sec} slug={slug} eventId={e.id} max={sec.style === "feed" ? CAP.announcementsFeed : CAP.announcements} moreHref={sectionHref(sec.id)} /> : null,
          downloads: (sec) => (sec.type === "downloads" ? <Downloads s={sec} slug={slug} eventId={e.id} files={e.pageFiles ?? {}} max={CAP.downloads} moreHref={sectionHref(sec.id)} /> : null),
        };
        // the organiser's rows (panel → «صفحه همایش»): bands of columns holding sections
        const byId = new Map(visible.map((sec) => [sec.id, sec] as const));
        const rows = (e.page?.rows ?? [])
          .map((r) => ({ ...r, columns: r.columns.map((col) => col.map((id) => byId.get(id)).filter((sec): sec is EventPageSection => !!sec && (sec.type === "header" || !!blocks[sec.type]?.(sec)))) }))
          .filter((r) => r.columns.some((c) => c.length));
        const NAV: Record<string, string> = { details: "مشخصات", description: "درباره", registration: "ثبت‌نام", dates: "تاریخ‌های مهم", people: "سخنرانان", sponsors: "حامیان", downloads: "فایل‌ها", announcements: "اطلاعیه‌ها", text: "متن", stats: "در یک نگاه", slider: "تصاویر" };
        const navItems = rows
          .flatMap((r) => r.columns.flat())
          .filter((sec) => NAV[sec.type])
          .map((sec) => ({ id: `s-${sec.id}`, label: ("title" in sec && sec.title?.trim()) || NAV[sec.type]! }));
        const cfp = e.callForPapers;
        const cta = (
          <>
            {e.mine && e.mine.status !== "cancelled" ? (
              <span className="inline-flex h-12 items-center gap-2 rounded-full bg-emerald-400/20 px-5 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/40">
                <CheckCircle2 aria-hidden className="size-4" />
                {REGISTRATION_STATUS[e.mine.status].label}
              </span>
            ) : (
              e.registration.open && <JumpLink href="#register">{header?.primaryLabel || (price ? "ثبت‌نام و پرداخت" : "ثبت‌نام در رویداد")}</JumpLink>
            )}
            {cfp?.open && (
              <a href="#call" className="inline-flex h-13 items-center gap-2 rounded-full px-6 font-semibold text-white ring-1 ring-white/25 backdrop-blur transition-colors hover:bg-white/10 hover:ring-gold-bright/60">
                <FileText aria-hidden className="size-4 text-gold-bright" />
                {header?.secondaryLabel || "ارسال مقاله"}
              </a>
            )}
          </>
        );
        const heroFirst = rows[0]?.columns[0]?.[0]?.type === "header";
        // a full-width row of banners/sliders runs edge to edge; as the first row it stands in for
        // the hero, so the section menu rides on it instead of sitting above the page
        const edgeRow = (r: (typeof rows)[number]) => {
          const only = r.columns.flat();
          return r.width === "full" && only.length > 0 && only.every((sec) => sec.type === "banner" || sec.type === "slider");
        };
        const edgeFirst = !heroFirst && !!rows[0] && edgeRow(rows[0]);
        // phones: registration stays one tap away at the bottom of the screen
        const showBar = e.registration.open && !(e.mine && e.mine.status !== "cancelled") && rows.some((r) => r.columns.some((c) => c.some((sec) => sec.type === "registration")));
        return (
          // bands run full width (clipped by the site layout)
          <div className={`flex w-full flex-col ${showBar ? "pb-28 lg:pb-6" : "pb-6"}`}>
            {!heroFirst && !edgeFirst && (
              <Link href={`/${slug}/events`} className="mx-auto mb-6 inline-flex w-full max-w-6xl items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                <ArrowRight aria-hidden className="size-4" />
                همه رویدادها
              </Link>
            )}
            {!heroFirst && !edgeFirst && <SectionNav items={navItems} onHero={false} />}
            {rows.map((r, i) => {
              const only = r.columns.flat();
              if (only.length === 1 && only[0]!.type === "header") {
                return (
                  <Fragment key={r.id}>
                    <Hero e={e} slug={slug} image={heroImage} title={header?.title} subtitle={header?.subtitle} countdown={header?.countdown !== false} cta={cta} first={i === 0} next={rows[i + 1]?.background} />
                    {i === 0 && <SectionNav items={navItems} />}
                  </Fragment>
                );
              }
              const edge = edgeRow(r);
              return (
                <Fragment key={r.id}>
                  <Band layout={r.layout} background={r.background} width={r.width} flush={only.every((sec) => sec.type === "banner" || sec.type === "slider")}>
                    {r.columns.map((col, c) => (
                      <div key={c} className={`flex min-w-0 flex-col gap-8 ${narrow(r.layout, c) ? "lg:sticky lg:top-32 lg:self-start" : ""}`}>
                        {col.map((sec) => (
                          <Framed key={sec.id} id={`s-${sec.id}`} s={sec} shell={SHELLED.has(sec.type)} flush={edge}>
                            {blocks[sec.type]!(sec)}
                          </Framed>
                        ))}
                      </div>
                    ))}
                  </Band>
                  {i === 0 && edgeFirst && <SectionNav items={navItems} />}
                </Fragment>
              );
            })}
            {showBar && (
              <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-border/70 bg-background/90 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">بلیت ثبت‌نام</p>
                  <p className="font-black tabular">{price ?? "رایگان"}</p>
                </div>
                <a href="#register" className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-on-primary">
                  {header?.primaryLabel || "ثبت‌نام"}
                  <ArrowLeft aria-hidden className="size-4" />
                </a>
              </div>
            )}
          </div>
        );
      }}
    </QueryView>
  );
}

/** the narrow column of a two-thirds / one-third row stays in view while the wide one scrolls */
const narrow = (layout: RowLayout, column: number) => (layout === "2-1" && column === 1) || (layout === "1-2" && column === 0);
/** blocks drawn in the shared section frame (they take the heading, eyebrow and intro themselves) */
const SHELLED = new Set(["description", "dates", "people", "sponsors", "downloads", "announcements", "text", "stats", "cta", "links", "slider"]);

/** ticket notches: each half of a piece masks one round bite out of a corner (top or bottom edge) */
const notchMask = (edge: "0" | "100%") => `radial-gradient(circle at 0 ${edge}, transparent 14px, #000 14.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% ${edge}, transparent 14px, #000 14.5px) right / 51% 100% no-repeat`;
const NOTCH = {
  top: { mask: notchMask("0"), WebkitMask: notchMask("0") },
  bottom: { mask: notchMask("100%"), WebkitMask: notchMask("100%") },
} as const;

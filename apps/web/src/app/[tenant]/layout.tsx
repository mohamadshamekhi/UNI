"use client";

import { setUnauthorizedHandler } from "@uni/shared/api";
import { Logo } from "@uni/shared/ui/logo";
import { ErrorState, Loading } from "@uni/shared/ui/states";
import { NotificationBell } from "@uni/shared/ui/notifications";
import { GuideMenu, GuideProvider } from "@uni/shared/ui/guide";
import { ThemeToggle } from "@uni/shared/ui/theme";
import { CalendarDays, ChevronLeft, LogIn, LogOut, Menu, Newspaper, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { GUIDES } from "@/components/guide/guides";
import { CONTAINER, TenantMark } from "@/components/site/tenant-mark";
import { AccountMenu, logout, PANEL_LINKS } from "@/components/site/user-panel";
import { usePublicTenant, useSession, useTenantSlug, type PublicTenant } from "@/lib/tenant";

const HEX = /^#[0-9a-f]{6}$/i;

/** Applicant links open in the portal; staff (panel) links are not followed here. */
const portalLink = (link: string | null) => (link && !link.startsWith("/t/") ? link : null);

export default function TenantLayout({ children }: { children: ReactNode }) {
  const slug = useTenantSlug();
  const pathname = usePathname();
  const tenant = usePublicTenant(slug);
  const session = useSession();

  useEffect(() => {
    // a full page load on purpose: the expired session's cached queries must not survive
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    setUnauthorizedHandler(() => window.location.assign(`/${slug}/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`));
  }, [slug]);

  if (tenant.isPending) {
    return (
      <main id="main" className={`${CONTAINER} py-24`}>
        <Loading />
      </main>
    );
  }
  if (tenant.error) {
    return (
      <main id="main" className={`${CONTAINER} max-w-xl py-24`}>
        <ErrorState error={tenant.error} />
        <Link href="/" className="mt-4 inline-block text-primary underline">انتخاب دانشگاه دیگر</Link>
      </main>
    );
  }

  // UX-10: tenant brand colour without code changes
  const color = tenant.data.branding.primaryColor;
  const style = color && HEX.test(color) ? ({ "--primary": color, "--primary-hover": color, "--ring": color } as CSSProperties) : undefined;
  const landing = pathname === `/${slug}`;

  return (
    // signed-out visitors get the guide too (they sign in half-way); "seen" is kept per account
    <GuideProvider base={`/${slug}`} userKey={session.isPending ? undefined : (session.data?.id ?? "guest")} guides={GUIDES}>
    <div style={style} className="flex min-h-screen flex-col overflow-x-clip">
      {/* overflow-x-clip: full-bleed bands (event hero) may be a scrollbar wider than the page */}
      <TenantHeader slug={slug} tenant={tenant.data} overHero={landing} />
      {/* the landing page draws its own full-bleed hero; inner pages share the site container */}
      <main id="main" className={landing ? "flex-1" : `${CONTAINER} flex-1 pt-28 pb-16`}>
        {children}
      </main>
      <footer className="border-t border-border bg-card">
        <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-4 py-8 text-sm`}>
          <div className="flex items-center gap-2.5">
            <TenantMark slug={slug} tenant={tenant.data} size="sm" />
            <span className="font-semibold">{tenant.data.branding.displayName || tenant.data.nameFa}</span>
          </div>
          <div className="flex items-center gap-5 text-muted-foreground">
            <Link href="/terms" className="hover:text-foreground">شرایط و حریم خصوصی</Link>
            <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
              همه دانشگاه‌ها
              <ChevronLeft aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </footer>
    </div>
    </GuideProvider>
  );
}

/** Mirrors the platform site header: transparent over the hero, frosted once scrolled. */
function TenantHeader({ slug, tenant, overHero }: { slug: string; tenant: PublicTenant; overHero: boolean }) {
  const session = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const solid = !overHero || scrolled || open;
  const name = tenant.branding.displayName || tenant.nameFa;
  const link = solid ? "text-muted-foreground hover:text-foreground" : "text-white/75 hover:text-white";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,color] duration-300 ${
        solid ? "border-b border-border/70 bg-background/85 text-foreground backdrop-blur-xl" : "border-b border-transparent text-white"
      }`}
    >
      <div className={`${CONTAINER} flex h-16 items-center gap-4`}>
        <Link href={`/${slug}`} className="flex min-w-0 items-center gap-2.5 font-bold">
          <TenantMark slug={slug} tenant={tenant} />
          <span className="truncate">{name}</span>
        </Link>
        <nav aria-label="بخش‌های سایت" className="ms-6 hidden items-center gap-1 md:flex">
          {[
            { href: `/${slug}/news`, label: "اخبار", icon: Newspaper },
            { href: `/${slug}/events`, label: "رویدادها", icon: CalendarDays },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname.startsWith(l.href) && !pathname.startsWith(`/${slug}/events/mine`) ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm transition-colors aria-[current=page]:font-semibold ${link}`}
            >
              <l.icon aria-hidden className="size-4" />
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ms-auto hidden items-center gap-1 md:flex">
          <GuideMenu className={solid ? "text-muted-foreground hover:bg-muted hover:text-foreground" : "text-white/80 hover:bg-white/10 hover:text-white"} />
          <ThemeToggle className={solid ? "hover:bg-muted" : "hover:bg-white/10"} />
          {session.data ? (
            <>
              <NotificationBell tenant={slug} inboxHref={`/${slug}/notifications`} resolve={portalLink} className={solid ? "hover:bg-muted" : "hover:bg-white/10"} />
              <AccountMenu slug={slug} fullName={session.data.fullName} solid={solid} />
            </>
          ) : (
            <>
              <Link href={`/${slug}/login`} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm transition-colors ${link}`}>
                <LogIn aria-hidden className="size-4" />
                ورود
              </Link>
              <Link
                href={`/${slug}/register`}
                className={`ms-1 inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold transition-colors ${solid ? "bg-primary text-on-primary hover:bg-primary-hover" : "bg-white text-[#0b1f52] hover:bg-white/90"}`}
              >
                ثبت‌نام
              </Link>
            </>
          )}
        </div>
        <div className="ms-auto flex items-center gap-1 md:hidden">
          <GuideMenu className={solid ? "text-muted-foreground hover:bg-muted hover:text-foreground" : "text-white/80 hover:bg-white/10 hover:text-white"} />
          <ThemeToggle className={solid ? "hover:bg-muted" : "hover:bg-white/10"} />
          {session.data && <NotificationBell tenant={slug} inboxHref={`/${slug}/notifications`} resolve={portalLink} className={solid ? "hover:bg-muted" : "hover:bg-white/10"} />}
          <button
            type="button"
            aria-label={open ? "بستن منو" : "باز کردن منو"}
            aria-expanded={open}
            aria-controls="tenant-nav"
            onClick={() => setOpen((v) => !v)}
            className={`flex size-11 cursor-pointer items-center justify-center rounded-full ${solid ? "hover:bg-muted" : "hover:bg-white/10"}`}
          >
            {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="tenant-nav" aria-label="منو" className={`${CONTAINER} max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border pb-4 md:hidden`}>
          {session.data ? (
            <>
              <p className="truncate px-2 pt-4 pb-2 text-sm font-bold">{session.data.fullName}</p>
              {PANEL_LINKS.map((l) => (
                <Link key={l.path} href={`/${slug}/${l.path}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 px-2">
                  <l.icon aria-hidden className="size-4 text-muted-foreground" />
                  {l.label}
                </Link>
              ))}
            </>
          ) : (
            <div className="flex gap-2 pt-4">
              <Link href={`/${slug}/login`} onClick={() => setOpen(false)} className="flex h-11 flex-1 items-center justify-center rounded-full border border-border font-semibold">ورود</Link>
              <Link href={`/${slug}/register`} onClick={() => setOpen(false)} className="flex h-11 flex-1 items-center justify-center rounded-full bg-primary font-semibold text-on-primary">ثبت‌نام</Link>
            </div>
          )}
          <div className="mt-2 border-t border-border pt-2">
            <Link href={`/${slug}/news`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 px-2"><Newspaper aria-hidden className="size-4 text-muted-foreground" />اخبار</Link>
            <Link href={`/${slug}/events`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 px-2"><CalendarDays aria-hidden className="size-4 text-muted-foreground" />رویدادها</Link>
            <Link href="/" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 px-2 text-muted-foreground"><Logo className="size-4" />همه دانشگاه‌ها</Link>
          </div>
          {session.data && (
            <button type="button" onClick={() => void logout(slug)} className="mt-2 flex min-h-11 w-full cursor-pointer items-center gap-2.5 border-t border-border px-2 pt-2 text-danger">
              <LogOut aria-hidden className="size-4" />
              خروج
            </button>
          )}
        </nav>
      )}
    </header>
  );
}

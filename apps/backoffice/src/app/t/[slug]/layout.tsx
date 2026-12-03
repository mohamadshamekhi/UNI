"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@uni/shared/api";
import { ErrorState, Loading } from "@uni/shared/ui/states";
import { ArrowRight, BarChart3, FileCheck2, BellRing, CalendarRange, Newspaper, ReceiptText, Wallet, Building, CalendarDays, ClipboardCheck, FileText, GraduationCap, UsersRound, FolderKanban, Inbox, Workflow, LayoutDashboard, Lock, ScrollText, Settings, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { NotificationBell } from "@uni/shared/ui/notifications";
import { GuideMenu, GuideProvider } from "@uni/shared/ui/guide";
import { GUIDES } from "@/components/guide/guides";
import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { useMe, usePermissions, useSlug } from "@/lib/hooks";

/** Staff links open here; applicant (portal) links are not followed from the panel. */
const staffLink = (link: string | null) => (link?.startsWith("/t/") ? link : null);

interface PublicTenant {
  nameFa: string;
}

/** Menu is built from effective permissions, not role names (section 16). */
export default function TenantLayout({ children }: { children: ReactNode }) {
  const slug = useSlug();
  const perms = usePermissions(slug);
  const me = useMe();
  const tenant = useQuery({ queryKey: ["public-tenant", slug], queryFn: () => api<PublicTenant>("/v1/public/tenant", { tenant: slug }) });
  const base = `/t/${slug}`;
  const has = (code: string) => !!perms.data?.[code]?.length;

  const nav: NavItem[] = [
    { href: base, label: "پیشخوان", icon: LayoutDashboard, exact: true, group: "نمای کلی" },
    { href: `${base}/tasks`, label: "کارتابل", icon: Inbox, group: "نمای کلی" },
    { href: `${base}/supervisions`, label: "دانشجویان من", icon: UsersRound, group: "نمای کلی" },
    ...(has("paper.review") ? [{ href: `${base}/reviews`, label: "داوری‌های من", icon: ClipboardCheck, group: "نمای کلی" }] : []),
    ...(has("case.view.scope") ? [{ href: `${base}/cases`, label: "پرونده‌ها", icon: FolderKanban, group: "فرایندها" }] : []),
    ...(has("case.view.scope") ? [{ href: `${base}/theses`, label: "پایان‌نامه‌ها", icon: GraduationCap, group: "فرایندها" }] : []),
    ...(has("paper.screen") || has("paper.decide") || has("paper.assign_reviewer") ? [{ href: `${base}/papers`, label: "مقالات", icon: FileText, group: "فرایندها" }] : []),
    ...(has("workflow.define") ? [{ href: `${base}/workflows`, label: "گردش‌کارها", icon: Workflow, group: "فرایندها" }] : []),
    ...(perms.data ? [{ href: `${base}/news`, label: "اخبار", icon: Newspaper, group: "اطلاع‌رسانی" }] : []),
    ...(has("event.manage") ? [{ href: `${base}/events`, label: "رویدادها", icon: CalendarRange, group: "اطلاع‌رسانی" }] : []),
    ...(has("event.approve_call") ? [{ href: `${base}/paper-calls`, label: "تأیید فراخوان‌ها", icon: FileCheck2, group: "اطلاع‌رسانی" }] : []),
    ...(has("report.view") ? [{ href: `${base}/reports`, label: "گزارش‌ها", icon: BarChart3, group: "مالی و گزارش" }] : []),
    ...(has("payment.view") ? [{ href: `${base}/payments`, label: "پرداخت‌ها", icon: Wallet, group: "مالی و گزارش" }] : []),
    ...(has("payment.manage") ? [{ href: `${base}/fees`, label: "تعرفه‌ها و درگاه", icon: ReceiptText, group: "مالی و گزارش" }] : []),
    ...(has("membership.view") ? [{ href: `${base}/memberships`, label: "عضویت‌ها", icon: Users, group: "اعضا و ساختار" }] : []),
    ...(has("unit.manage") ? [{ href: `${base}/units`, label: "ساختار سازمانی", icon: Building, group: "اعضا و ساختار" }] : []),
    ...(has("role.manage") ? [{ href: `${base}/roles`, label: "نقش‌ها و دسترسی", icon: ShieldCheck, group: "اعضا و ساختار" }] : []),
    ...(has("audit.view") ? [{ href: `${base}/audit`, label: "ممیزی", icon: ScrollText, group: "سامانه" }] : []),
    ...(has("tenant.settings.edit") ? [{ href: `${base}/calendar`, label: "تقویم کاری", icon: CalendarDays, group: "سامانه" }] : []),
    ...(has("tenant.settings.edit") ? [{ href: `${base}/notification-settings`, label: "اعلان‌ها", icon: BellRing, group: "سامانه" }] : []),
    ...(has("tenant.settings.edit") ? [{ href: `${base}/settings`, label: "تنظیمات", icon: Settings, group: "سامانه" }] : []),
  ];

  const denied = perms.error instanceof ApiError && perms.error.code === "MEMBERSHIP_REQUIRED";
  return (
    <GuideProvider base={base} userKey={me.data?.id} guides={denied ? [] : GUIDES.filter((g) => !g.requires || has(g.requires))}>
      <AppShell
        title={tenant.data?.nameFa ?? "…"}
        subtitle="پنل مدیریت دانشگاه"
        nav={denied ? [] : nav}
        actions={
          !denied &&
          perms.data && (
            <>
              <GuideMenu />
              <NotificationBell tenant={slug} inboxHref={`${base}/notifications`} resolve={staffLink} className="hover:bg-muted" />
            </>
          )
        }
      >
        {perms.isPending ? <Loading /> : denied ? <AccessDenied slug={slug} /> : perms.error ? <ErrorState error={perms.error} /> : children}
      </AppShell>
    </GuideProvider>
  );
}

/**
 * Platform admins have no tenant data access by default (TEN-03); explain how to get it instead
 * of showing a bare error.
 */
function AccessDenied({ slug }: { slug: string }) {
  const me = useMe();
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-warning-bg text-warning">
        <Lock aria-hidden className="size-8" strokeWidth={1.6} />
      </span>
      <h1 className="mt-5 text-2xl font-black">به این دانشگاه دسترسی ندارید</h1>
      <p className="mt-3 leading-7 text-muted-foreground">
        برای ورود به پنل یک دانشگاه، باید در همان دانشگاه عضویت فعال و نقش مدیریتی داشته باشید.
        {me.data?.isPlatformAdmin && " مدیر کل سامانه به داده دانشگاه‌ها دسترسی خودکار ندارد؛ می‌توانید خودتان را از پنل مدیر کل به‌عنوان مدیر این دانشگاه معرفی کنید (این اقدام در ممیزی ثبت می‌شود)."}
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {me.data?.isPlatformAdmin && (
          <Link href={`/platform/tenants?q=${encodeURIComponent(slug)}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-on-primary shadow-[0_6px_16px_-8px_var(--primary)] hover:bg-primary-hover">
            <ShieldCheck aria-hidden className="size-4" />
            رفتن به پنل مدیر کل
          </Link>
        )}
        <Link href="/" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium shadow-sm hover:bg-muted/60">
          <ArrowRight aria-hidden className="size-4" />
          انتخاب محیط کار
        </Link>
      </div>
    </div>
  );
}

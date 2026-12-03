"use client";

import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@uni/shared/api";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Input } from "@uni/shared/ui/field";
import { MobileOtp } from "@uni/shared/ui/mobile-otp";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/site/auth-frame";
import { useTenantSlug } from "@/lib/tenant";

/**
 * A plain account, no membership: for people outside the university who register for events open
 * to everyone or send a paper to a call open to everyone. Membership is still applied for at
 * /register; this page never creates one.
 */
export default function SignupPage() {
  return (
    <Suspense>
      <Signup />
    </Suspense>
  );
}

function Signup() {
  const slug = useTenantSlug();
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const nextParam = sp.get("next");
  const next = nextParam && nextParam.startsWith(`/${slug}/`) ? nextParam : `/${slug}/events`;
  const withNext = nextParam ? `?next=${encodeURIComponent(nextParam)}` : "";

  const [proof, setProof] = useState<{ mobile: string; token: string } | null>(null);
  const [v, setV] = useState({ fullName: "", email: "", password: "", confirm: "" });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!proof) return;
    const err: Record<string, string> = {};
    if (!v.fullName.trim()) err.fullName = "نام و نام خانوادگی را وارد کنید.";
    if (v.password.length < 8) err.password = "رمز عبور حداقل ۸ کاراکتر باشد.";
    else if (v.password !== v.confirm) err.confirm = "تکرار رمز عبور یکسان نیست.";
    if (!terms) err.terms = "پذیرش شرایط و حریم خصوصی لازم است.";
    setErrors(err);
    if (Object.keys(err).length) return;
    setPending(true);
    setError(null);
    try {
      await api("/v1/accounts", {
        method: "POST",
        tenant: slug,
        public: true,
        body: { mobileProof: proof.token, fullName: v.fullName.trim(), email: v.email.trim() || undefined, password: v.password, acceptTerms: true },
      });
      await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: proof.mobile, password: v.password }) });
      await qc.invalidateQueries({ queryKey: ["me"] });
      router.replace(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthFrame title="ساخت حساب" subtitle={proof ? "نام و رمز عبور را وارد کنید." : "برای ثبت‌نام در رویدادها و ارسال مقاله به فراخوان‌های آزاد؛ عضویت در دانشگاه لازم نیست."}>
      {proof ? (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <p className="rounded-md bg-muted px-3 py-2 text-sm">
            شماره <span dir="ltr">{proof.mobile}</span> تأیید شد.
          </p>
          <Field label="نام و نام خانوادگی" required error={errors.fullName}>
            {(p) => <Input {...p} className="h-11" autoComplete="name" value={v.fullName} maxLength={120} onChange={(e) => setV({ ...v, fullName: e.target.value })} />}
          </Field>
          <Field label="ایمیل" hint="اختیاری">
            {(p) => <Input {...p} className="h-11" type="email" dir="ltr" autoComplete="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />}
          </Field>
          <Field label="رمز عبور" required hint="حداقل ۸ کاراکتر" error={errors.password}>
            {(p) => <Input {...p} className="h-11" type="password" dir="ltr" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} />}
          </Field>
          <Field label="تکرار رمز عبور" required error={errors.confirm}>
            {(p) => <Input {...p} className="h-11" type="password" dir="ltr" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} />}
          </Field>
          <Checkbox label="شرایط استفاده و سیاست حریم خصوصی را می‌پذیرم." checked={terms} onChange={(e) => setTerms(e.target.checked)} error={errors.terms} />
          <Link href="/terms" target="_blank" className="-mt-2 ms-6 text-sm text-primary underline">
            مطالعه متن شرایط و حریم خصوصی
          </Link>
          {error && (
            <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" loading={pending}>
            ساخت حساب
          </Button>
        </form>
      ) : (
        <MobileOtp
          tenant={slug}
          purpose="register"
          submitLabel="ادامه"
          onCode={async (mobile, code) => {
            const r = await api<{ proof: string }>("/v1/auth/otp/verify", { method: "POST", public: true, body: { mobile, purpose: "register", code } });
            setProof({ mobile, token: r.proof });
          }}
        />
      )}
      <p className="mt-8 border-t border-border pt-6 text-center text-sm leading-7 text-muted-foreground">
        حساب دارید؟{" "}
        <Link href={`/${slug}/login${withNext}`} className="text-primary underline">
          وارد شوید
        </Link>
        <br />
        دانشجو یا استاد این دانشگاه هستید؟{" "}
        <Link href={`/${slug}/register`} className="text-primary underline">
          درخواست عضویت
        </Link>
      </p>
    </AuthFrame>
  );
}

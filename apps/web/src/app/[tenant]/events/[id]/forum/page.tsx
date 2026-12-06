"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Lock, MessageSquare, Pin, Plus, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDateTime, toFaDigits } from "@uni/shared/format";
import { QueryView } from "@uni/shared/ui/states";
import type { ForumList } from "@uni/shared/types";

/** EVT-14 — the forum of one conference: its topics, and the box to start a new one. */
export default function ForumPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", category: "" });
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["forum", tenant, id, search, category],
    queryFn: () =>
      api<ForumList>(`/v1/events/${id}/forum/topics`, { tenant, query: { ...(search ? { query: search } : {}), ...(category ? { category } : {}) } }),
  });

  const create = useMutation({
    mutationFn: () => api<{ id: string }>(`/v1/events/${id}/forum/topics`, { method: "POST", tenant, body: { title: form.title.trim(), body: form.body.trim(), category: form.category.trim() || undefined } }),
    onSuccess: async () => {
      setOpen(false);
      setForm({ title: "", body: "", category: "" });
      setError(null);
      await qc.invalidateQueries({ queryKey: ["forum", tenant, id] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length >= 3 && form.body.trim().length >= 2) create.mutate();
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Link href={`/${tenant}/events/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowRight aria-hidden className="size-4" />
        بازگشت به صفحه همایش
      </Link>
      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">تالار گفتگو</h1>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">پرسش‌های خود را مطرح کنید؛ دبیرخانه و سایر شرکت‌کنندگان پاسخ می‌دهند.</p>
        </div>
        {q.data?.can.write ? (
          <button type="button" onClick={() => setOpen(!open)} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
            <Plus aria-hidden className="size-4" />
            موضوع تازه
          </button>
        ) : null}
      </header>

      {open ? (
        <form onSubmit={submit} className="mt-6 grid gap-3 rounded-2xl border border-border bg-card p-5">
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">عنوان پرسش</span>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} className="h-11 rounded-xl border border-border bg-background px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">متن</span>
            <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={5000} rows={4} className="rounded-xl border border-border bg-background p-3 leading-7 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </label>
          <label className="grid gap-1.5 text-sm sm:w-64">
            <span className="font-medium">دسته (اختیاری)</span>
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} maxLength={60} placeholder="مقالات، ثبت‌نام، اسکان…" className="h-11 rounded-xl border border-border bg-background px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </label>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={create.isPending || form.title.trim().length < 3 || form.body.trim().length < 2} className="h-11 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60">
              {create.isPending ? "در حال ثبت…" : "ثبت موضوع"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-full px-4 text-sm text-muted-foreground hover:bg-muted">
              انصراف
            </button>
          </div>
        </form>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(query.trim());
        }}
        className="mt-6 flex flex-wrap items-center gap-2"
      >
        <div className="relative grow">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جست‌وجو در موضوع‌ها" className="h-11 w-full rounded-full border border-border bg-card ps-10 pe-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary" />
        </div>
        {q.data?.categories.length ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setCategory("")} aria-pressed={!category} className={`h-9 cursor-pointer rounded-full px-3 text-sm ${!category ? "bg-primary text-on-primary" : "border border-border hover:bg-muted"}`}>
              همه
            </button>
            {q.data.categories.map((c) => (
              <button key={c.name} type="button" onClick={() => setCategory(c.name)} aria-pressed={category === c.name} className={`h-9 cursor-pointer rounded-full px-3 text-sm ${category === c.name ? "bg-primary text-on-primary" : "border border-border hover:bg-muted"}`}>
                {c.name} <span className="text-xs opacity-70">{toFaDigits(String(c.count))}</span>
              </button>
            ))}
          </div>
        ) : null}
      </form>

      <QueryView query={q} isEmpty={(d) => !d.topics.length} empty={<p className="mt-6 rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">هنوز موضوعی مطرح نشده است؛ اولین پرسش را شما بپرسید.</p>}>
        {(d) => (
          <ul className="mt-5 grid gap-3">
            {d.topics.map((t) => (
              <li key={t.id}>
                <Link href={`/${tenant}/events/${id}/forum/${t.id}`} className="flex gap-4 rounded-2xl border border-border bg-card p-4 transition hover:border-primary/40 hover:shadow-sm">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <MessageSquare aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0 grow">
                    <span className="flex flex-wrap items-center gap-2">
                      {t.pinned ? <Pin aria-label="سنجاق‌شده" className="size-4 text-amber-500" /> : null}
                      {t.locked ? <Lock aria-label="بسته" className="size-4 text-muted-foreground" /> : null}
                      <span className="truncate font-bold">{t.title}</span>
                      {t.official ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                          <ShieldCheck aria-hidden className="size-3" />
                          دبیرخانه
                        </span>
                      ) : null}
                      {t.category ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t.category}</span> : null}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-sm leading-6 text-muted-foreground">{t.body}</span>
                    <span className="mt-1.5 block text-xs text-muted-foreground">
                      {t.author} · {fmtDateTime(t.lastReplyAt ?? t.createdAt)} · {toFaDigits(String(t.replyCount))} پاسخ · {toFaDigits(String(t.viewCount))} بازدید
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </main>
  );
}

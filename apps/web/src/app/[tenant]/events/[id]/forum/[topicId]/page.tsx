"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, CheckCircle2, Flag, Heart, Lock, Pencil, Pin, Reply, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDateTime, toFaDigits } from "@uni/shared/format";
import { QueryView } from "@uni/shared/ui/states";
import type { ForumPostRow, ForumThread } from "@uni/shared/types";

/** EVT-14 — one question and its answers, with the small powers each reader has over them. */
export default function TopicPage() {
  const { tenant, id, topicId } = useParams<{ tenant: string; id: string; topicId: string }>();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<ForumPostRow | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = ["forum-topic", tenant, topicId];
  const q = useQuery({ queryKey: key, queryFn: () => api<ForumThread>(`/v1/forum/topics/${topicId}`, { tenant }) });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const send = useMutation({
    mutationFn: () => api(`/v1/forum/topics/${topicId}/posts`, { method: "POST", tenant, body: { body: body.trim(), parentId: replyTo?.id } }),
    onSuccess: async () => {
      setBody("");
      setReplyTo(null);
      setError(null);
      await refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const edit = useMutation({
    mutationFn: () => api(`/v1/forum/posts/${editing!.id}`, { method: "PATCH", tenant, body: { body: editing!.body.trim() } }),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const act = useMutation({
    mutationFn: ({ path, method, payload }: { path: string; method?: "POST" | "DELETE" | "PATCH"; payload?: unknown }) => api(path, { method: method ?? "POST", tenant, body: payload }),
    onSuccess: refresh,
    onError: (e) => setError(errorMessage(e)),
  });

  const report = (path: string) => {
    const reason = window.prompt("دلیل گزارش این مطلب چیست؟");
    if (reason && reason.trim().length >= 2) act.mutate({ path, payload: { reason: reason.trim() } });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim().length >= 2) send.mutate();
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link href={`/${tenant}/events/${id}/forum`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowRight aria-hidden className="size-4" />
        تالار گفتگو
      </Link>

      <QueryView query={q}>
        {(d) => (
          <>
            <article className="mt-4 rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-2">
                {d.topic.pinned ? <Pin aria-label="سنجاق‌شده" className="size-4 text-amber-500" /> : null}
                {d.topic.locked ? <Lock aria-label="بسته" className="size-4 text-muted-foreground" /> : null}
                <h1 className="text-xl font-extrabold">{d.topic.title}</h1>
                {d.topic.category ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{d.topic.category}</span> : null}
              </div>
              <p className="mt-3 whitespace-pre-wrap leading-8">{d.topic.body}</p>
              <footer className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  {d.topic.author}
                  {d.topic.official ? " · دبیرخانه" : ""} · {fmtDateTime(d.topic.createdAt)}
                </span>
                <span>{toFaDigits(String(d.topic.viewCount))} بازدید</span>
                <button type="button" onClick={() => report(`/v1/forum/topics/${topicId}/report`)} className="inline-flex cursor-pointer items-center gap-1 hover:text-danger">
                  <Flag aria-hidden className="size-3.5" />
                  گزارش
                </button>
                {d.topic.isMine || d.can.moderate ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("این موضوع و همه‌ی پاسخ‌هایش حذف شود؟")) act.mutate({ path: `/v1/forum/topics/${topicId}`, method: "DELETE" });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-danger"
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                    حذف موضوع
                  </button>
                ) : null}
              </footer>
            </article>

            <h2 className="mt-8 text-sm font-bold text-muted-foreground">{toFaDigits(String(d.posts.length))} پاسخ</h2>
            <ul className="mt-3 grid gap-3">
              {d.posts.map((p) => (
                <li
                  key={p.id}
                  className={`rounded-2xl border p-4 ${p.isAnswer ? "border-success/50 bg-success/5" : p.hidden ? "border-dashed border-danger/40 bg-danger/5" : "border-border bg-card"} ${p.parentId ? "ms-6" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-bold">{p.author}</span>
                    {p.official ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                        <ShieldCheck aria-hidden className="size-3" />
                        دبیرخانه
                      </span>
                    ) : null}
                    {p.isAnswer ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success px-2 py-0.5 text-[11px] font-semibold text-white">
                        <CheckCircle2 aria-hidden className="size-3" />
                        پاسخ پذیرفته‌شده
                      </span>
                    ) : null}
                    {p.hidden ? <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger">پنهان‌شده</span> : null}
                    <span className="text-xs text-muted-foreground">
                      {fmtDateTime(p.createdAt)}
                      {p.editedAt ? " · ویرایش‌شده" : ""}
                    </span>
                  </div>

                  {editing?.id === p.id ? (
                    <div className="mt-3 grid gap-2">
                      <textarea value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} rows={3} className="rounded-xl border border-border bg-background p-3 leading-7 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => edit.mutate()} className="h-9 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
                          ذخیره
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-full px-3 text-sm text-muted-foreground hover:bg-muted">
                          انصراف
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 whitespace-pre-wrap leading-8">{p.body}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <button type="button" onClick={() => act.mutate({ path: `/v1/forum/posts/${p.id}/like` })} className={`inline-flex cursor-pointer items-center gap-1 ${p.liked ? "text-danger" : "hover:text-foreground"}`}>
                      <Heart aria-hidden className={`size-3.5 ${p.liked ? "fill-current" : ""}`} />
                      {p.likeCount ? toFaDigits(String(p.likeCount)) : "پسندیدن"}
                    </button>
                    {d.can.write ? (
                      <button type="button" onClick={() => setReplyTo(p)} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                        <Reply aria-hidden className="size-3.5" />
                        پاسخ
                      </button>
                    ) : null}
                    {d.topic.isMine || d.can.moderate ? (
                      <button type="button" onClick={() => act.mutate({ path: `/v1/forum/posts/${p.id}/answer`, payload: { isAnswer: !p.isAnswer } })} className="inline-flex cursor-pointer items-center gap-1 hover:text-success">
                        <BadgeCheck aria-hidden className="size-3.5" />
                        {p.isAnswer ? "برداشتن نشان پاسخ" : "این پاسخ مشکل را حل کرد"}
                      </button>
                    ) : null}
                    {p.editable ? (
                      <button type="button" onClick={() => setEditing({ id: p.id, body: p.body })} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                        <Pencil aria-hidden className="size-3.5" />
                        ویرایش
                      </button>
                    ) : null}
                    {p.isMine || d.can.moderate ? (
                      <button type="button" onClick={() => act.mutate({ path: `/v1/forum/posts/${p.id}`, method: "DELETE" })} className="inline-flex cursor-pointer items-center gap-1 hover:text-danger">
                        <Trash2 aria-hidden className="size-3.5" />
                        حذف
                      </button>
                    ) : (
                      <button type="button" onClick={() => report(`/v1/forum/posts/${p.id}/report`)} className="inline-flex cursor-pointer items-center gap-1 hover:text-danger">
                        <Flag aria-hidden className="size-3.5" />
                        گزارش
                      </button>
                    )}
                    {d.can.moderate ? (
                      <button type="button" onClick={() => act.mutate({ path: `/v1/admin/forum/posts/${p.id}/hidden`, method: "PATCH", payload: { hidden: !p.hidden } })} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                        {p.hidden ? "نمایش دوباره" : "پنهان‌کردن"}
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            {error ? <p role="alert" className="mt-4 text-sm text-danger">{error}</p> : null}

            {d.can.write ? (
              <form onSubmit={submit} className="mt-6 grid gap-2 rounded-2xl border border-border bg-card p-4">
                {replyTo ? (
                  <p className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                    <span className="truncate">پاسخ به {replyTo.author}: {replyTo.body.slice(0, 60)}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer font-semibold hover:text-foreground">
                      انصراف
                    </button>
                  </p>
                ) : null}
                <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={5000} placeholder="پاسخ خود را بنویسید…" className="rounded-xl border border-border bg-background p-3 leading-7 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                <button type="submit" disabled={send.isPending || body.trim().length < 2} className="h-11 w-fit rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60">
                  {send.isPending ? "در حال ارسال…" : "ارسال پاسخ"}
                </button>
              </form>
            ) : (
              <p className="mt-6 rounded-2xl border border-border bg-card p-5 text-sm leading-7 text-muted-foreground">
                {d.topic.locked ? "این موضوع بسته شده است و پاسخ تازه نمی‌پذیرد." : "برای نوشتن در تالار گفتگو باید در این همایش ثبت‌نام کرده باشید."}
              </p>
            )}
          </>
        )}
      </QueryView>
    </main>
  );
}

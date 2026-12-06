"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, FileText, GripVertical, Link2, MapPin, Plus, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { Card } from "@uni/shared/ui/layout";
import { QueryView } from "@uni/shared/ui/states";
import { useToast } from "@uni/shared/ui/toast";
import type { AcceptedPaperOption, EventSessionRow, SessionItemKind, SessionKind } from "@uni/shared/types";

/**
 * EVT-15 — the programme from the organiser's side: the sessions of each day, and the lines
 * inside each session. Times are the clock times of the chosen day in Tehran.
 */

type Day = { id: string; day: string; title: string | null };

const KINDS: [SessionKind, string][] = [
  ["ceremony", "مراسم"],
  ["talk", "سخنرانی"],
  ["panel", "میزگرد"],
  ["poster", "پوستر"],
  ["workshop", "کارگاه"],
  ["break", "استراحت و پذیرایی"],
  ["other", "سایر"],
];

const ITEM_KINDS: [SessionItemKind, string][] = [
  ["paper", "مقاله"],
  ["talk", "سخنرانی"],
  ["break", "استراحت"],
  ["other", "سایر"],
];

const kindLabel = (k: SessionKind) => KINDS.find(([v]) => v === k)?.[1] ?? k;
const faDay = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(`${iso}T00:00:00+03:30`)) : "";

/** An ISO instant → the clock time it shows in Tehran. */
const toTime = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tehran" }).format(new Date(iso)) : "";
/** A clock time on a day of the conference → the instant to store (Tehran is +03:30 all year). */
const toIso = (day: string | null | undefined, time: string) => (day && /^\d{2}:\d{2}$/.test(time) ? new Date(`${day}T${time}:00+03:30`).toISOString() : null);
const faTime = (iso?: string | null) => (iso ? toFaDigits(toTime(iso)) : "");

type Draft = {
  dayId: string | null;
  title: string;
  kind: SessionKind;
  room: string;
  chair: string;
  description: string;
  from: string;
  to: string;
  onlineUrl: string;
  active: boolean;
};

const blank = (dayId: string | null): Draft => ({ dayId, title: "", kind: "talk", room: "", chair: "", description: "", from: "", to: "", onlineUrl: "", active: true });

const draftOf = (s: EventSessionRow): Draft => ({
  dayId: s.dayId,
  title: s.title,
  kind: s.kind,
  room: s.room ?? "",
  chair: s.chair ?? "",
  description: s.description ?? "",
  from: toTime(s.startsAt),
  to: toTime(s.endsAt),
  onlineUrl: s.onlineUrl ?? "",
  active: s.active,
});

export function Program({ slug, eventId, portalUrl }: { slug: string; eventId: string; portalUrl: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const key = ["event-sessions", slug, eventId];
  const days = useQuery({ queryKey: ["event-days", slug, eventId], queryFn: () => api<Day[]>(`/v1/admin/events/${eventId}/days`, { tenant: slug }) });
  const sessions = useQuery({ queryKey: key, queryFn: () => api<EventSessionRow[]>(`/v1/admin/events/${eventId}/sessions`, { tenant: slug }) });
  const papers = useQuery({ queryKey: ["accepted-papers", slug, eventId], queryFn: () => api<AcceptedPaperOption[]>(`/v1/admin/events/${eventId}/accepted-papers`, { tenant: slug }) });
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const save = useMutation({
    mutationFn: ({ id, draft }: { id?: string; draft: Draft }) => {
      const day = days.data?.find((d) => d.id === draft.dayId)?.day;
      const body = {
        dayId: draft.dayId,
        title: draft.title.trim(),
        kind: draft.kind,
        room: draft.room.trim() || null,
        chair: draft.chair.trim() || null,
        description: draft.description.trim() || null,
        startsAt: toIso(day, draft.from),
        endsAt: toIso(day, draft.to),
        onlineUrl: draft.onlineUrl.trim() || null,
        active: draft.active,
        sort: 0,
      };
      return api(`/v1/admin/events/${eventId}/sessions${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", tenant: slug, body });
    },
    onSuccess: async () => {
      toast("نشست ذخیره شد.");
      setAdding(null);
      setEditing(null);
      await refresh();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/events/${eventId}/sessions/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("نشست حذف شد.");
      await refresh();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const groups: { id: string | null; label: string; hint?: string }[] = [
    ...(days.data ?? []).map((d) => ({ id: d.id, label: d.title || faDay(d.day), hint: d.title ? faDay(d.day) : undefined })),
    { id: null, label: "بدون روز مشخص", hint: "نشست‌هایی که روزشان هنوز معلوم نیست" },
  ];

  return (
    <div className="grid gap-5">
      <Card
        title="برنامه و نشست‌ها"
        guide="برنامه‌ی همایش را روز به روز بچینید: هر نشست می‌تواند چند سخنرانی یا مقاله داشته باشد. ساعت‌ها به وقت تهران است و همین برنامه در سایت همایش دیده می‌شود."
        actions={
          <a href={`${portalUrl}/${slug}/events/${eventId}/program`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-muted">
            <ExternalLink className="size-4" aria-hidden />
            دیدن برنامه در سایت
          </a>
        }
      >
        <div className="p-5">
          {(days.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              هنوز روزی برای همایش تعریف نشده است. از تب «بلیت و روزها» روزهای همایش را بسازید تا بتوانید برنامه را روی آن‌ها بچینید.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">برنامه‌ی {toFaDigits(String((days.data ?? []).length))} روز همایش.</p>
          )}
        </div>
      </Card>

      <QueryView query={sessions} isEmpty={() => false} empty={null}>
        {(rows) => (
          <div className="grid gap-5">
            {groups.map((g) => {
              const mine = rows.filter((s) => s.dayId === g.id);
              if (!mine.length && g.id === null) return null;
              return (
                <Card
                  key={g.id ?? "none"}
                  title={g.label}
                  actions={
                    <Button size="sm" variant="secondary" onClick={() => (setAdding(g.id ?? "none"), setEditing(null))}>
                      <Plus className="size-4" aria-hidden />
                      نشست تازه
                    </Button>
                  }
                >
                  <div className="grid gap-3 p-5">
                    {g.hint ? <p className="text-xs text-muted-foreground">{g.hint}</p> : null}
                    {adding === (g.id ?? "none") ? (
                      <SessionForm
                        draft={blank(g.id)}
                        days={days.data ?? []}
                        saving={save.isPending}
                        onCancel={() => setAdding(null)}
                        onSave={(draft) => save.mutate({ draft })}
                      />
                    ) : null}
                    {mine.length === 0 && adding !== (g.id ?? "none") ? <p className="text-sm text-muted-foreground">برای این روز نشستی ثبت نشده است.</p> : null}
                    {mine.map((s) =>
                      editing === s.id ? (
                        <SessionForm
                          key={s.id}
                          draft={draftOf(s)}
                          days={days.data ?? []}
                          saving={save.isPending}
                          onCancel={() => setEditing(null)}
                          onSave={(draft) => save.mutate({ id: s.id, draft })}
                        />
                      ) : (
                        <SessionRow
                          key={s.id}
                          slug={slug}
                          session={s}
                          papers={papers.data ?? []}
                          onEdit={() => (setEditing(s.id), setAdding(null))}
                          onRemove={() => remove.mutate(s.id)}
                          onChanged={refresh}
                        />
                      ),
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </QueryView>
    </div>
  );
}

function SessionForm({ draft: initial, days, saving, onSave, onCancel }: { draft: Draft; days: Day[]; saving: boolean; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const ok = draft.title.trim().length >= 2;
  return (
    <form
      className="grid gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSave(draft);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="عنوان نشست" required>{(p) => <Input {...p} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="نشست تخصصی هوش مصنوعی" />}</Field>
        <Field label="نوع نشست">
          {(p) => (
            <Select {...p} value={draft.kind} onChange={(e) => set({ kind: e.target.value as SessionKind })}>
              {KINDS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="روز">
          {(p) => (
            <Select {...p} value={draft.dayId ?? ""} onChange={(e) => set({ dayId: e.target.value || null })}>
              <option value="">بدون روز مشخص</option>
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || faDay(d.day)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="سالن یا کلاس">{(p) => <Input {...p} value={draft.room} onChange={(e) => set({ room: e.target.value })} placeholder="سالن شهید چمران" />}</Field>
        <Field label="ساعت شروع" hint={draft.dayId ? "به وقت تهران" : "برای ثبت ساعت، اول روز نشست را انتخاب کنید."}>
          {(p) => <Input {...p} type="time" dir="ltr" disabled={!draft.dayId} value={draft.from} onChange={(e) => set({ from: e.target.value })} />}
        </Field>
        <Field label="ساعت پایان">
          {(p) => <Input {...p} type="time" dir="ltr" disabled={!draft.dayId} value={draft.to} onChange={(e) => set({ to: e.target.value })} />}
        </Field>
        <Field label="رئیس نشست یا دبیر">{(p) => <Input {...p} value={draft.chair} onChange={(e) => set({ chair: e.target.value })} placeholder="دکتر ..." />}</Field>
        <Field label="نشانی پخش آنلاین" hint="اگر این نشست آنلاین هم برگزار می‌شود.">
          {(p) => <Input {...p} dir="ltr" value={draft.onlineUrl} onChange={(e) => set({ onlineUrl: e.target.value })} placeholder="https://" />}
        </Field>
      </div>
      <Field label="توضیح">{(p) => <Textarea {...p} rows={2} value={draft.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <Checkbox label="این نشست در برنامه‌ی سایت نمایش داده شود" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving} disabled={!ok}>
          ذخیره‌ی نشست
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          انصراف
        </Button>
      </div>
    </form>
  );
}

function SessionRow({
  slug,
  session,
  papers,
  onEdit,
  onRemove,
  onChanged,
}: {
  slug: string;
  session: EventSessionRow;
  papers: AcceptedPaperOption[];
  onEdit: () => void;
  onRemove: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ kind: SessionItemKind; paperId: string; title: string; presenter: string; affiliation: string; from: string; to: string } | null>(null);
  const day = session.startsAt ? session.startsAt.slice(0, 10) : null;

  const saveItem = useMutation({
    mutationFn: (d: NonNullable<typeof draft>) =>
      api(`/v1/admin/sessions/${session.id}/items`, {
        method: "POST",
        tenant: slug,
        body: {
          kind: d.kind,
          paperId: d.kind === "paper" && d.paperId ? d.paperId : null,
          title: d.title.trim(),
          presenter: d.presenter.trim() || null,
          affiliation: d.affiliation.trim() || null,
          startsAt: toIso(day, d.from),
          endsAt: toIso(day, d.to),
          sort: session.items.length,
        },
      }),
    onSuccess: () => {
      toast("به نشست اضافه شد.");
      setDraft(null);
      onChanged();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const removeItem = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/sessions/${session.id}/items/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: () => {
      toast("حذف شد.");
      onChanged();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-start gap-3 p-4">
        <GripVertical className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{session.title}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{kindLabel(session.kind)}</span>
            {!session.active ? <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">نمایش داده نمی‌شود</span> : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {session.startsAt ? (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5" aria-hidden />
                {faTime(session.startsAt)}
                {session.endsAt ? ` تا ${faTime(session.endsAt)}` : ""}
              </span>
            ) : null}
            {session.room ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden />
                {session.room}
              </span>
            ) : null}
            {session.chair ? (
              <span className="inline-flex items-center gap-1">
                <UserRound className="size-3.5" aria-hidden />
                {session.chair}
              </span>
            ) : null}
            {session.onlineUrl ? (
              <span className="inline-flex items-center gap-1">
                <Link2 className="size-3.5" aria-hidden />
                پخش آنلاین
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>
            {session.items.length ? `${toFaDigits(String(session.items.length))} برنامه` : "برنامه‌ی نشست"}
          </Button>
          <Button size="sm" variant="secondary" onClick={onEdit}>
            ویرایش
          </Button>
          <Button size="sm" variant="danger" onClick={onRemove} aria-label={`حذف نشست ${session.title}`}>
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      {open ? (
        <div className="grid gap-3 border-t border-border p-4">
          {session.items.length === 0 ? <p className="text-sm text-muted-foreground">برای این نشست سخنرانی یا مقاله‌ای ثبت نشده است.</p> : null}
          {session.items.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <span className="w-14 shrink-0 text-xs text-muted-foreground">{faTime(i.startsAt) || "—"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{i.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[i.presenter, i.affiliation].filter(Boolean).join(" — ") || ITEM_KINDS.find(([v]) => v === i.kind)?.[1]}
                </span>
              </span>
              {i.paperId ? <FileText className="size-4 text-muted-foreground" aria-label="از مقالات همایش" /> : null}
              <Button size="sm" variant="ghost" onClick={() => removeItem.mutate(i.id)} aria-label={`حذف ${i.title}`}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}

          {draft ? (
            <form
              className="grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.title.trim().length >= 2) saveItem.mutate(draft);
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="نوع">
                  {(p) => (
                    <Select {...p} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as SessionItemKind })}>
                      {ITEM_KINDS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {draft.kind === "paper" ? (
                  <Field label="از مقالات پذیرفته‌شده" hint="با انتخاب مقاله، عنوان و ارائه‌دهنده خودش پر می‌شود.">
                    {(p) => (
                      <Select
                        {...p}
                        value={draft.paperId}
                        onChange={(e) => {
                          const found = papers.find((x) => x.id === e.target.value);
                          setDraft({ ...draft, paperId: e.target.value, title: found?.title ?? draft.title, presenter: found?.author ?? draft.presenter });
                        }}
                      >
                        <option value="">دستی وارد می‌کنم</option>
                        {papers.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.title}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                ) : null}
                <Field label="عنوان" required>{(p) => <Input {...p} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}</Field>
                <Field label="ارائه‌دهنده">{(p) => <Input {...p} value={draft.presenter} onChange={(e) => setDraft({ ...draft, presenter: e.target.value })} />}</Field>
                <Field label="وابستگی سازمانی">{(p) => <Input {...p} value={draft.affiliation} onChange={(e) => setDraft({ ...draft, affiliation: e.target.value })} />}</Field>
                <Field label="ساعت" hint={day ? "به وقت تهران" : "ساعت نشست مشخص نیست؛ اول ساعت نشست را ثبت کنید."}>
                  {(p) => (
                    <div className="flex gap-2">
                      <Input {...p} type="time" dir="ltr" disabled={!day} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
                      <Input type="time" dir="ltr" aria-label="تا ساعت" disabled={!day} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
                    </div>
                  )}
                </Field>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={saveItem.isPending} disabled={draft.title.trim().length < 2}>
                  افزودن
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  انصراف
                </Button>
              </div>
            </form>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setDraft({ kind: "paper", paperId: "", title: "", presenter: "", affiliation: "", from: "", to: "" })}>
              <Plus className="size-4" aria-hidden />
              افزودن سخنرانی یا مقاله
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

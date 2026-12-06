"use client";

import { ExternalLink } from "lucide-react";
import type { PeoplePageSection } from "@uni/shared/types";
import { fileUrl } from "@uni/shared/ui/conference";

const initials = (name: string) =>
  name
    .replace(/^(دکتر|مهندس|استاد|پروفسور)\s+/, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("‌");

/**
 * Every member of a committee or panel on the section's own page: equal cards in a grid, so a
 * list of twenty keeps its rhythm instead of trailing off as a row of small circles.
 */
export function PeopleBoard({ s, slug, eventId }: { s: PeoplePageSection; slug: string; eventId: string }) {
  if (!s.items.length) return null;
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13.5rem),1fr))] gap-4">
      {s.items.map((p, i) => {
        const photo = p.fileId ? fileUrl(slug, eventId, p.fileId) : null;
        const body = (
          <>
            <span className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#0b2a6f] to-[#7b5cff] text-xl font-black text-white ring-4 ring-card shadow-[0_16px_32px_-20px_rgb(15_23_42/0.75)]">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <span aria-hidden>{initials(p.name)}</span>
              )}
            </span>
            <span className="flex min-w-0 flex-col items-center gap-1 text-center">
              <span className="leading-7 font-bold text-balance">{p.name}</span>
              {p.role && <span className="text-sm leading-6 text-muted-foreground text-balance">{p.role}</span>}
            </span>
            {p.link && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
                صفحه‌ی شخصی
                <ExternalLink aria-hidden className="size-3.5" />
              </span>
            )}
          </>
        );
        const box =
          "flex h-full flex-col items-center gap-3 rounded-[1.5rem] bg-card p-5 ring-1 ring-border/60 shadow-[0_24px_50px_-45px_rgb(15_23_42/0.5)] transition-[transform,box-shadow,outline-color] duration-300";
        return (
          <li key={i}>
            {p.link ? (
              <a href={p.link} target="_blank" rel="noopener noreferrer" className={`${box} hover:-translate-y-1 hover:ring-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transform-none`}>
                {body}
              </a>
            ) : (
              <div className={box}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

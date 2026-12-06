"use client";

import { toFaDigits } from "../format";
import type { CertificateField } from "../types";

/**
 * EVT-13 — a certificate as it is printed: the artwork the organiser uploaded, with each value
 * laid at the place they chose. The same renderer serves the panel's designer (where the places
 * are being moved) and the holder's print page, so what you design is what comes out.
 */

export const FIELD_LABEL: Record<CertificateField["key"], string> = {
  fullName: "نام و نام خانوادگی",
  title: "عنوان (همایش / کارگاه / مقاله)",
  code: "کد رهگیری",
  eventTitle: "عنوان همایش",
  date: "تاریخ صدور",
  organizer: "برگزارکننده",
  note: "توضیح",
  role: "نقش",
};

export const backgroundUrl = (tenantSlug: string, templateId: string) => `/api/proxy/v1/tenants/${tenantSlug}/certificate-templates/${templateId}/background`;

/** A4: 297×210mm landscape, 210×297mm portrait. The sheet scales to its container's width. */
export function CertificateSheet({
  orientation,
  background,
  fields,
  values,
  onFieldPointerDown,
  activeKey,
  className,
}: {
  orientation: "landscape" | "portrait";
  background: string | null;
  fields: CertificateField[];
  values: Partial<Record<CertificateField["key"], string>>;
  /** the designer passes this to drag a field; the print page leaves it out */
  onFieldPointerDown?: (key: CertificateField["key"], e: React.PointerEvent<HTMLDivElement>) => void;
  activeKey?: string | null;
  className?: string;
}) {
  const ratio = orientation === "landscape" ? 297 / 210 : 210 / 297;
  return (
    <div
      data-certificate
      className={`relative w-full overflow-hidden bg-white text-slate-900 ${className ?? ""}`}
      style={{ aspectRatio: String(ratio), containerType: "inline-size" }}
    >
      {background ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={background} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div aria-hidden className="absolute inset-[3%] rounded-lg border-4 border-double border-slate-300" />
      )}
      {fields.map((f) => {
        const text = values[f.key] ?? "";
        const align = f.align ?? "center";
        return (
          <div
            key={f.key}
            onPointerDown={onFieldPointerDown ? (e) => onFieldPointerDown(f.key, e) : undefined}
            className={`absolute leading-tight ${onFieldPointerDown ? "cursor-grab select-none rounded px-1 outline-dashed outline-1 outline-offset-2 hover:bg-primary/5 active:cursor-grabbing" : ""} ${activeKey === f.key ? "outline-2 outline-primary" : onFieldPointerDown ? "outline-slate-400" : ""}`}
            style={{
              insetInlineStart: `${f.x}%`,
              top: `${f.y}%`,
              transform: `translate(${align === "center" ? "50%" : align === "end" ? "100%" : "0"}, -50%)`,
              // the size is in percent of the page height, so printing matches the preview
              fontSize: `${(f.size / 210) * 100}cqh`,
              fontWeight: f.weight === "bold" ? 800 : 500,
              color: f.color ?? "#111827",
              textAlign: align === "start" ? "right" : align === "end" ? "left" : "center",
              maxWidth: f.maxWidth ? `${f.maxWidth}%` : "90%",
              whiteSpace: "pre-wrap",
            }}
          >
            {toFaDigits(text)}
          </div>
        );
      })}
    </div>
  );
}

/** One certificate on its own page: A4 in the chosen orientation, nothing else printed. */
export function CertificatePage({ orientation, children }: { orientation: "landscape" | "portrait"; children: React.ReactNode }) {
  return (
    <>
      <style>{`@media print { @page { size: A4 ${orientation}; margin: 0 } body { background: #fff } [data-print-hide] { display: none !important } [data-certificate] { width: 100vw; height: 100vh } }`}</style>
      {children}
    </>
  );
}

/** The deep-navy hero band pieces, shared by the site and the panel preview. */

/** Aurora lights + grid for the deep-navy hero band. */
export function HeroBackdrop() {
  return (
    <div aria-hidden className="absolute inset-0 -z-10">
      <span className="aurora aurora-1 top-[-10%] end-[-5%] size-[38rem]" />
      <span className="aurora aurora-2 bottom-[-20%] start-[10%] size-[32rem]" />
      <span className="aurora aurora-3 top-[20%] start-[-8%] size-[22rem]" />
      <div className="grid-lines absolute inset-0" />
    </div>
  );
}

/** Soft curve from the hero band into the page background. */
export function HeroCurve({ className = "text-background" }: { /** the colour of what follows the band */ className?: string } = {}) {
  return (
    <svg aria-hidden viewBox="0 0 1440 80" preserveAspectRatio="none" className={`absolute inset-x-0 -bottom-px h-14 w-full sm:h-20 ${className}`}>
      <path d="M0 80V40C240 0 480 0 720 20S1200 60 1440 20V80Z" fill="currentColor" />
    </svg>
  );
}

/** Status pill on the navy hero band, by tone. */
export const HERO_PILL: Record<string, string> = {
  info: "bg-white text-[#0b1f52]",
  success: "bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40",
  warning: "bg-amber-300/20 text-amber-100 ring-1 ring-amber-200/40",
  danger: "bg-rose-400/20 text-rose-100 ring-1 ring-rose-300/40",
  neutral: "bg-white/15 text-white",
};

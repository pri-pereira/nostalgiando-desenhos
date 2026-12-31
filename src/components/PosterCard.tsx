import { Link } from "@tanstack/react-router";
import { Play, Sparkles } from "lucide-react";
import type { Show } from "@/data/shows";
import { StarRating } from "./StarRating";
import { FavoriteButton } from "./FavoriteButton";
import { SafePoster } from "./SafePoster";
import { normalizeYear } from "@/lib/normalizeCatalog";

export function PosterCard({
  show,
  className = "",
}: {
  show: Show;
  className?: string;
}) {
  const { displayYear } = normalizeYear(show.year);
  const episodeCount = show.episodes?.length || 0;

  const isRecent = (() => {
    const created = (show as any).createdAt || (show as any).updatedAt;
    if (!created) return false;
    const diffDays = (Date.now() - new Date(created).getTime()) / (1000 * 60 * 60 * 24);
    return diffDays <= 45;
  })();

  const sizingClass = className || "w-[134px] sm:w-[156px] md:w-[176px] lg:w-[190px] shrink-0";

  return (
    <Link
      to="/assistir/$slug"
      params={{ slug: show.slug }}
      className={`group block ${sizingClass} select-none`}
    >
      <div className="card-physical relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-card group-hover:border-primary/60">
        <SafePoster
          src={show.poster}
          alt={`Cartaz de ${show.title}`}
          title={show.title}
          className="motion-physical h-full w-full object-cover group-hover:scale-[1.03]"
        />

        {/* Play Icon Overlay físico (180ms) */}
        <span className="motion-physical absolute inset-0 grid place-items-center bg-surface-base/55 opacity-0 group-hover:opacity-100">
          <span className="motion-physical grid h-12 w-12 sm:h-13 sm:w-13 place-items-center rounded-full bg-primary text-primary-foreground shadow-card scale-90 group-hover:scale-100">
            <Play className="h-5 w-5 sm:h-6 sm:w-6 fill-current translate-x-0.5" />
          </span>
        </span>

        {/* Badges Superiores com contraste legível no celular */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10 pointer-events-none">
          <span className="rounded-lg bg-surface-base/92 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-foreground border border-border tabular-nums">
            {displayYear}
          </span>

          {isRecent && (
            <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-400 text-surface-base px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider">
              <Sparkles className="h-2.5 w-2.5" />
              NOVO
            </span>
          )}
        </div>

        {/* Botão de Favoritar no topo direito */}
        <div className="absolute top-2 right-2 z-20">
          <FavoriteButton slug={show.slug} />
        </div>
      </div>

      <div className="mt-2.5 px-0.5">
        <h3 className="motion-physical truncate font-display text-sm sm:text-base font-extrabold text-foreground group-hover:text-primary">
          {show.title}
        </h3>

        <div className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground font-semibold">
          <span className="truncate tabular-nums">
            {episodeCount > 0 ? `${episodeCount} ${episodeCount === 1 ? "episódio" : "episódios"}` : "Completo"}
          </span>
          <span className="text-[11px] uppercase font-bold text-primary shrink-0">
            {displayYear !== "Clássico" ? displayYear : "TV Retrô"}
          </span>
        </div>

        <div className="mt-1 relative z-10" onClick={(e) => e.preventDefault()}>
          <StarRating slug={show.slug} />
        </div>
      </div>
    </Link>
  );
}

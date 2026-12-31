import { useState, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Play, Sparkles, ChevronLeft, ChevronRight, Flame, Trophy, Film, Plus, Check } from "lucide-react";
import type { Show } from "@/data/shows";
import { getWeeklyTopShows, type TrendingShowItem } from "@/lib/trendingShows";
import { SafePoster } from "./SafePoster";
import { normalizeYear } from "@/lib/normalizeCatalog";
import { getFavoriteShows, toggleFavoriteShow } from "@/lib/userPreferences";
import { useAuth } from "@/lib/authContext";

interface HeroCarouselProps {
  shows: Show[];
}

export function HeroCarousel({ shows }: HeroCarouselProps) {
  const { user } = useAuth();
  const [trending, setTrending] = useState<TrendingShowItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const list = getWeeklyTopShows(shows);
    setTrending(list);
  }, [shows]);

  // Carrega lista de favoritos
  useEffect(() => {
    const fetchFavs = async () => {
      const favList = await getFavoriteShows(user?.uid);
      setFavorites(favList);
    };
    fetchFavs();

    const handleFavUpdate = (e: any) => {
      if (e?.detail && Array.isArray(e.detail)) {
        setFavorites(e.detail);
      }
    };
    window.addEventListener("favorites_updated", handleFavUpdate);
    return () => window.removeEventListener("favorites_updated", handleFavUpdate);
  }, [user]);

  // Listener para atualização de visualizações em tempo real
  useEffect(() => {
    const handleViewsUpdate = () => {
      setTrending(getWeeklyTopShows(shows));
    };
    window.addEventListener("views_updated", handleViewsUpdate);
    return () => window.removeEventListener("views_updated", handleViewsUpdate);
  }, [shows]);

  // Timer de Auto-Play de 6 segundos
  useEffect(() => {
    if (trending.length <= 1 || isPaused) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % trending.length);
    }, 6000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [trending.length, isPaused, currentIndex]);

  if (trending.length === 0) return null;

  const currentItem = trending[currentIndex] || trending[0];
  if (!currentItem) return null;
  const { show, badge, rank } = currentItem;

  const { displayYear, decadeLabel } = normalizeYear(show.year);
  const isFavorited = favorites.includes(show.slug);

  const handleToggleFavorite = async () => {
    const nextState = !isFavorited;
    setFavorites((prev) =>
      nextState ? [...prev, show.slug] : prev.filter((s) => s !== show.slug)
    );
    await toggleFavoriteShow(show.slug, nextState, user?.uid);
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev === 0 ? trending.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % trending.length);
  };

  return (
    <div
      className="relative mb-10 sm:mb-16 select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      {/* Container Principal do Banner Hero — TV de Tubo / Sábado de Manhã */}
      <div className="group rounded-3xl overflow-hidden shadow-card border border-border flex flex-col md:flex-row relative bg-surface-raised">
        {/* Lado Esquerdo: Informações do Título */}
        <div className="p-5 sm:p-8 md:p-10 md:w-[48%] flex flex-col justify-center relative z-10 bg-surface-raised border-b md:border-b-0 md:border-r border-border order-2 md:order-1">
          {/* Badges de Destaque e Década */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/15 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-primary border border-primary/30">
              <Flame className="h-3.5 w-3.5 text-primary fill-primary" />
              {badge}
            </span>

            <span className="rounded-lg bg-surface-elevated px-2.5 py-1 text-xs font-bold text-foreground border border-border">
              {decadeLabel} ({displayYear})
            </span>

            <span className="rounded-lg bg-surface-elevated px-2.5 py-1 text-xs font-bold text-muted-foreground border border-border tabular-nums">
              {show.episodes?.length || 0} episódios
            </span>
          </div>

          {/* Título Principal (sem gradient text) */}
          <h2
            key={`title-${show.slug}`}
            className="text-2xl sm:text-4xl md:text-5xl font-display font-extrabold text-foreground mb-2.5 sm:mb-4 leading-tight"
          >
            {show.title}
          </h2>

          {/* Sinopse */}
          <p
            key={`synopsis-${show.slug}`}
            className="text-muted-foreground mb-5 sm:mb-7 text-sm sm:text-base leading-relaxed line-clamp-3 md:line-clamp-4"
          >
            {show.synopsis}
          </p>

          {/* 1 CTA primário forte + 1 secundário neutro (alcance do polegar >= 48px) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
            <Link
              to="/assistir/$slug"
              params={{ slug: show.slug }}
              className="btn-physical min-h-[52px] bg-primary text-primary-foreground px-7 rounded-2xl font-extrabold text-base shadow-card hover:brightness-105 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" /> Assistir Agora
            </Link>

            <button
              onClick={handleToggleFavorite}
              className={`btn-physical min-h-[48px] px-5 rounded-2xl border flex items-center justify-center gap-2 font-bold text-sm cursor-pointer ${
                isFavorited
                  ? "bg-surface-elevated text-primary border-primary/40"
                  : "bg-surface-elevated text-foreground border-border hover:border-primary/40"
              }`}
            >
              {isFavorited ? (
                <>
                  <Check className="h-4 w-4 text-primary" />
                  <span>Na Minha Lista</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 text-muted-foreground" />
                  <span>Minha Lista</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Lado Direito: Único efeito uau controlado (moldura CRT sutil na completa, limpa na leve) */}
        <Link
          to="/assistir/$slug"
          params={{ slug: show.slug }}
          className="md:w-[52%] bg-surface-base relative aspect-video w-full block cursor-pointer overflow-hidden order-1 md:order-2"
        >
          <SafePoster
            key={`img-${show.slug}`}
            src={show.poster}
            alt={show.title}
            title={show.title}
            priority={true}
            className="motion-physical absolute top-0 left-0 w-full h-full object-cover group-hover:scale-[1.02]"
          />

          {/* Efeito CRT sutil (oculto automaticamente na Experiência Leve) */}
          <div className="crt-overlay absolute inset-0" />

          {/* Overlay de leitura */}
          <div className="absolute inset-0 bg-gradient-overlay opacity-75 pointer-events-none" />

          {/* Botão Play Centralizado */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="motion-physical w-15 h-15 sm:w-18 sm:h-18 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-card group-hover:scale-105">
              <Play className="h-7 w-7 sm:h-8 sm:w-8 fill-current translate-x-0.5" />
            </div>
          </div>

          {/* Badge Flutuante no Pôster */}
          <div className="absolute top-4 right-4 bg-black/75 backdrop-blur-md border border-white/15 px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-lg pointer-events-none">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-black text-white">TOP #{rank}</span>
          </div>
        </Link>

        {/* Botões Laterais de Navegação */}
        <button
          onClick={(e) => {
            e.preventDefault();
            handlePrev();
          }}
          aria-label="Destaque anterior"
          className="absolute left-3 top-1/2 -translate-y-1/2 z-20 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white backdrop-blur-md border border-white/10 opacity-0 group-hover:opacity-100 hover:bg-primary hover:text-black hover:scale-110 transition-all shadow-lg cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          onClick={(e) => {
            e.preventDefault();
            handleNext();
          }}
          aria-label="Próximo destaque"
          className="absolute right-3 top-1/2 -translate-y-1/2 z-20 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white backdrop-blur-md border border-white/10 opacity-0 group-hover:opacity-100 hover:bg-primary hover:text-black hover:scale-110 transition-all shadow-lg cursor-pointer"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Indicadores Numéricos Táteis (01, 02, 03, 04) */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 px-1">
        {trending.map((item, idx) => {
          const isSelected = idx === currentIndex;
          return (
            <button
              key={item.show.slug}
              onClick={() => setCurrentIndex(idx)}
              className={`relative overflow-hidden rounded-2xl p-3 text-left transition-all border cursor-pointer ${
                isSelected
                  ? "bg-secondary/70 border-primary/60 shadow-md ring-1 ring-primary/40"
                  : "bg-secondary/30 border-white/5 hover:border-white/20 hover:bg-secondary/50 text-muted-foreground"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span
                  className={`text-xs font-black tracking-wider ${
                    isSelected ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  0{idx + 1}
                </span>
                <span className="text-[10px] uppercase font-bold text-muted-foreground/80 truncate">
                  {item.badge.includes("Novidade") ? "Novidade" : `Top #${item.rank}`}
                </span>
              </div>

              <p
                className={`text-xs sm:text-sm font-bold truncate ${
                  isSelected ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {item.show.title}
              </p>

              {/* Barra de Progresso do Slide Ativo */}
              {isSelected && !isPaused && (
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary/20">
                  <div className="h-full bg-primary animate-[progress_6s_linear_infinite]" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

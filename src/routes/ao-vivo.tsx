import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Radio,
  Tv,
  Crown,
  RefreshCw,
  Search,
  Sparkles,
  ArrowDownAZ,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { LivePlayer } from "@/components/LivePlayer";
import { useAuth } from "@/lib/authContext";
import {
  fetchActiveLiveChannels,
  getCachedActiveLiveChannels,
  formatChannelDisplayName,
  LIVE_CHANNEL_CATEGORIES,
  type LiveChannel,
} from "@/lib/liveChannels";

export const Route = createFileRoute("/ao-vivo")({
  head: () => ({
    meta: [
      { title: "Canais ao Vivo 24h — Nostalgiando Desenhos" },
      {
        name: "description",
        content:
          "Sintonize canais ao vivo 24h com desenhos clássicos, animes, tokusatsu e maratonas retrô no Nostalgiando Desenhos.",
      },
    ],
  }),
  component: LiveChannelsPage,
});

function LiveChannelsPage() {
  const { isVip, isAdmin } = useAuth();
  const hasVipAccess = isVip || isAdmin;

  const [channels, setChannels] = useState<LiveChannel[]>(() => getCachedActiveLiveChannels());
  const [selectedId, setSelectedId] = useState<string>(() => getCachedActiveLiveChannels()[0]?.id || "");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");
  const [search, setSearch] = useState("");
  const [sortAlphabetical, setSortAlphabetical] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(() => getCachedActiveLiveChannels().length === 0);

  const loadChannels = async (force = false) => {
    setIsLoading(true);
    try {
      const list = await fetchActiveLiveChannels(force);
      setChannels(list);
      const firstId = list[0]?.id || "";
      if (firstId) {
        setSelectedId((prev) => (prev && list.some((c) => c.id === prev) ? prev : firstId));
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadChannels(false);
  }, []);

  const categories = useMemo(() => {
    const dynamicCats = Array.from(new Set(channels.map((c) => c.category).filter(Boolean)));
    return Array.from(
      new Set(["Todos", ...LIVE_CHANNEL_CATEGORIES.filter((c) => c !== "Todos"), ...dynamicCats])
    );
  }, [channels]);

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = channels.filter((ch) => {
      const matchesCat = selectedCategory === "Todos" || ch.category === selectedCategory;
      const matchesSearch =
        !q ||
        ch.name.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        (ch.epgLabel || "").toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
    if (!sortAlphabetical) return list;
    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
    );
  }, [channels, selectedCategory, search, sortAlphabetical]);

  const activeChannel = useMemo(() => {
    return channels.find((c) => c.id === selectedId) || filteredChannels[0] || null;
  }, [channels, selectedId, filteredChannels]);

  const activeIndex = useMemo(() => {
    if (!activeChannel) return -1;
    return filteredChannels.findIndex((c) => c.id === activeChannel.id);
  }, [activeChannel, filteredChannels]);

  const handleStepChannel = (delta: number) => {
    if (filteredChannels.length <= 1) return;
    const base = activeIndex >= 0 ? activeIndex : 0;
    const nextIdx = (base + delta + filteredChannels.length) % filteredChannels.length;
    const next = filteredChannels[nextIdx];
    if (next) setSelectedId(next.id);
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 sm:pb-12">
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 space-y-5 sm:space-y-6">
        {/* Cabeçalho limpo sem kicker */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-surface-raised p-4 sm:p-5 shadow-card">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Canais ao Vivo
            </h1>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
              Sintonize canais 24h com desenhos clássicos, animes e maratonas retrô.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadChannels(true)}
            disabled={isLoading}
            className="btn-physical inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-border bg-surface-elevated hover:border-primary/50 px-4 py-2 text-xs font-bold text-foreground cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-4 w-4 text-primary ${isLoading ? "animate-spin" : ""}`} />
            Atualizar grade
          </button>
        </section>

        {/* Estado de Carregamento Inicial */}
        {isLoading && channels.length === 0 ? (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 aspect-video rounded-2xl border border-border bg-surface-raised animate-pulse" />
            <div className="lg:col-span-4 rounded-2xl border border-border bg-surface-raised p-4 space-y-3">
              <div className="h-6 w-36 rounded-lg bg-surface-elevated animate-pulse" />
              <div className="h-11 w-full rounded-xl bg-surface-elevated animate-pulse" />
              <div className="h-14 w-full rounded-xl bg-surface-elevated animate-pulse" />
              <div className="h-14 w-full rounded-xl bg-surface-elevated animate-pulse" />
            </div>
          </section>
        ) : activeChannel ? (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Player + Faixa Controle Remoto */}
            <div className="lg:col-span-8 space-y-3.5">
              <LivePlayer channel={activeChannel} hasVipAccess={hasVipAccess} />

              {/* Faixa "Passando Agora" + Controle Remoto CH- / CH+ */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-surface-raised p-4 shadow-card">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-12 w-12 shrink-0 rounded-xl bg-surface-elevated border border-border overflow-hidden grid place-items-center">
                    {activeChannel.logoUrl || activeChannel.logo ? (
                      <img
                        src={activeChannel.logoUrl || activeChannel.logo}
                        alt={activeChannel.name}
                        className="h-full w-full object-contain p-1.5"
                      />
                    ) : (
                      <Tv className="h-6 w-6 text-primary" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded-md bg-primary/15 border border-primary/35 px-1.5 py-0.5 text-[11px] font-extrabold text-primary tabular-nums">
                        CH {String((activeIndex >= 0 ? activeIndex : 0) + 1).padStart(2, "0")}
                      </span>
                      <h2 className="font-display text-lg font-extrabold text-foreground truncate">
                        {formatChannelDisplayName(activeChannel.name)}
                      </h2>
                      {activeChannel.isVipOnly && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary/20 border border-primary/40 px-2 py-0.5 text-[10px] font-extrabold text-primary">
                          <Crown className="h-3 w-3" /> VIP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5 truncate">
                      <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>
                        {activeChannel.epgLabel
                          ? `Agora: ${activeChannel.epgLabel}`
                          : `Bloco temático • ${activeChannel.category}`}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Controle Remoto: Troca rápida de canal no alcance do polegar */}
                {filteredChannels.length > 1 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStepChannel(-1)}
                      className="btn-physical flex-1 sm:flex-none min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated hover:border-primary/50 px-3.5 text-xs font-bold text-foreground cursor-pointer"
                      aria-label="Canal anterior"
                    >
                      <ChevronLeft className="h-4 w-4 text-primary" />
                      CH -
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepChannel(1)}
                      className="btn-physical flex-1 sm:flex-none min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-4 text-xs font-extrabold shadow-card hover:brightness-105 cursor-pointer"
                      aria-label="Próximo canal"
                    >
                      CH +
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Guia de TV / Zapping Lateral (barra única de categorias) */}
            <aside className="lg:col-span-4 rounded-2xl border border-border bg-surface-raised p-4 sm:p-5 space-y-3.5 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-extrabold text-foreground flex items-center gap-2">
                  <Radio className="h-4 w-4 text-primary" />
                  Guia de Canais ({filteredChannels.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setSortAlphabetical((v) => !v)}
                  title="Ordenar canais em ordem alfabética (A–Z)"
                  className={`btn-physical inline-flex items-center gap-1 min-h-[36px] rounded-xl border px-3 py-1 text-xs font-bold cursor-pointer ${
                    sortAlphabetical
                      ? "border-primary/50 bg-primary/20 text-primary"
                      : "border-border bg-surface-elevated hover:border-primary/40 text-foreground"
                  }`}
                >
                  <ArrowDownAZ className="h-3.5 w-3.5" />
                  A–Z
                </button>
              </div>

              {/* Busca */}
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar canal ou bloco..."
                  className="motion-physical w-full min-h-[44px] rounded-xl border border-border bg-surface-elevated pl-10 pr-3 py-2 text-sm sm:text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-ring/40"
                />
              </div>

              {/* Barra ÚNICA de categorias com fade lateral indicando rolagem */}
              <div className="relative">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pr-8 scrollbar-none">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`btn-physical min-h-[36px] whitespace-nowrap rounded-xl px-3 py-1 text-xs font-bold cursor-pointer ${
                        selectedCategory === cat
                          ? "bg-primary text-primary-foreground shadow-card"
                          : "bg-surface-elevated text-muted-foreground hover:text-foreground border border-border"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="pointer-events-none absolute right-0 top-0 bottom-1 w-8 bg-gradient-to-l from-surface-raised to-transparent" />
              </div>

              {/* Lista de canais estilo Guia de TV */}
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredChannels.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface-base p-5 text-center space-y-2">
                    <p className="text-xs font-bold text-foreground">
                      Nenhum canal encontrado nesse filtro.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory("Todos");
                        setSearch("");
                      }}
                      className="btn-physical min-h-[40px] rounded-xl border border-border bg-surface-elevated px-3.5 text-xs font-bold text-primary cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  </div>
                ) : (
                  filteredChannels.map((ch, idx) => {
                    const isSelected = activeChannel?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSelectedId(ch.id)}
                        className={`btn-physical w-full flex items-center gap-3 rounded-xl p-3 text-left cursor-pointer border ${
                          isSelected
                            ? "bg-primary/15 border-primary shadow-card"
                            : "bg-surface-base border-border hover:border-primary/40 hover:bg-surface-elevated/60"
                        }`}
                      >
                        <span
                          className={`text-[11px] font-extrabold tabular-nums w-6 text-center shrink-0 ${
                            isSelected ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="h-10 w-10 shrink-0 rounded-lg bg-surface-elevated border border-border overflow-hidden grid place-items-center">
                          {ch.logoUrl || ch.logo ? (
                            <img
                              src={ch.logoUrl || ch.logo}
                              alt={ch.name}
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <Tv className="h-5 w-5 text-primary" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p
                              className={`text-xs sm:text-sm font-extrabold truncate ${
                                isSelected ? "text-primary" : "text-foreground"
                              }`}
                            >
                              {formatChannelDisplayName(ch.name)}
                            </p>
                            {ch.isVipOnly && <Crown className="h-3.5 w-3.5 text-primary shrink-0" />}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {ch.epgLabel || ch.category}
                          </p>
                        </div>
                        {isSelected && (
                          <span className="rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-black text-primary-foreground shrink-0">
                            NO AR
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </aside>
          </section>
        ) : (
          <section className="rounded-2xl border border-border bg-surface-raised p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto shadow-card">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-elevated border border-border text-primary">
              <Tv className="h-7 w-7" />
            </div>
            <h2 className="font-display text-xl font-extrabold text-foreground">
              Nenhum canal ao vivo no ar agora
            </h2>
            <p className="text-sm text-muted-foreground">
              Não encontramos canais ativos no momento. Tente atualizar a grade novamente.
            </p>
            <button
              type="button"
              onClick={() => loadChannels(true)}
              className="btn-physical min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground px-6 text-sm font-extrabold shadow-card hover:brightness-105 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Tentar novamente
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

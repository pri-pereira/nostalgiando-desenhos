import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Radio, Tv, Crown, RefreshCw, Search, Sparkles, ArrowDownAZ } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { LivePlayer } from "@/components/LivePlayer";
import { useAuth } from "@/lib/authContext";
import {
  fetchActiveLiveChannels,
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

  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");
  const [search, setSearch] = useState("");
  const [sortAlphabetical, setSortAlphabetical] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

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
    const merged = Array.from(new Set(["Todos", ...LIVE_CHANNEL_CATEGORIES.filter((c) => c !== "Todos"), ...dynamicCats]));
    return merged;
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

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 sm:pb-12">
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Cabeçalho da Seção Ao Vivo */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-xl p-5 sm:p-6 shadow-xl">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-rose-500/15 border border-rose-500/30 px-3 py-1 text-xs font-black text-rose-400">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              TRANSMISSÃO CONTÍNUA 24H
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Canais ao Vivo
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Faça zapping pelos canais temáticos do Nostalgiando com programação contínua de desenhos clássicos, animes e tokusatsu.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadChannels(true)}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-amber-400 ${isLoading ? "animate-spin" : ""}`} />
            Atualizar grade
          </button>
        </section>

        {/* Filtros Rápidos por Categoria */}
        <section className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-full px-4 py-2 text-xs font-extrabold transition-all cursor-pointer ${
                selectedCategory === cat
                  ? "bg-amber-500 text-black shadow-lg"
                  : "bg-zinc-900/70 text-zinc-300 hover:bg-white/10 border border-white/10"
              }`}
            >
              {cat}
            </button>
          ))}
        </section>

        {/* Player Principal + Info do Canal */}
        {activeChannel ? (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              <LivePlayer channel={activeChannel} hasVipAccess={hasVipAccess} />

              {/* Faixa "Passando Agora" */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl p-4 sm:p-5">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-12 w-12 shrink-0 rounded-2xl bg-zinc-950 border border-white/10 overflow-hidden grid place-items-center">
                    {activeChannel.logoUrl || activeChannel.logo ? (
                      <img
                        src={activeChannel.logoUrl || activeChannel.logo}
                        alt={activeChannel.name}
                        className="h-full w-full object-contain p-1.5"
                      />
                    ) : (
                      <Tv className="h-6 w-6 text-amber-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-lg font-extrabold text-white truncate">
                        {activeChannel.name}
                      </h2>
                      {activeChannel.isVipOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-black text-amber-300">
                          <Crown className="h-3 w-3" /> VIP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>
                        {activeChannel.epgLabel
                          ? `Agora: ${activeChannel.epgLabel}`
                          : `Bloco temático • ${activeChannel.category}`}
                      </span>
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-xl bg-white/5 border border-white/10 px-3 py-1.5 text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
                  <Radio className="h-3.5 w-3.5 text-rose-400" />
                  {activeChannel.category}
                </span>
              </div>
            </div>

            {/* Zapping Rápido Lateral */}
            <aside className="lg:col-span-4 rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-extrabold text-white flex items-center gap-2">
                  <Tv className="h-4 w-4 text-amber-400" />
                  Zapping ({filteredChannels.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setSortAlphabetical((v) => !v)}
                  title="Ordenar canais em ordem alfabética (A–Z)"
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    sortAlphabetical
                      ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                      : "border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300"
                  }`}
                >
                  <ArrowDownAZ className="h-3.5 w-3.5" />
                  A–Z
                </button>
              </div>

              {/* Busca */}
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar canal ou bloco..."
                  className="w-full rounded-xl border border-white/10 bg-zinc-950/80 pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/50"
                />
              </div>

              {/* Filtro por categoria */}
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-amber-500 text-black shadow-md"
                        : "bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Lista de canais */}
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredChannels.map((ch) => {
                  const isSelected = activeChannel?.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedId(ch.id)}
                      className={`w-full flex items-center gap-3 rounded-2xl p-3 text-left transition-all cursor-pointer border ${
                        isSelected
                          ? "bg-amber-500/15 border-amber-500/50 shadow-lg"
                          : "bg-zinc-950/60 border-white/5 hover:border-white/15 hover:bg-zinc-900"
                      }`}
                    >
                      <div className="h-10 w-10 shrink-0 rounded-xl bg-zinc-900 border border-white/10 overflow-hidden grid place-items-center">
                        {ch.logoUrl || ch.logo ? (
                          <img src={ch.logoUrl || ch.logo} alt={ch.name} className="h-full w-full object-contain p-1" />
                        ) : (
                          <Tv className="h-5 w-5 text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className={`text-xs font-extrabold truncate ${isSelected ? "text-amber-300" : "text-white"}`}>
                            {ch.name}
                          </p>
                          {ch.isVipOnly && <Crown className="h-3 w-3 text-amber-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {ch.epgLabel || ch.category}
                        </p>
                      </div>
                      {isSelected && (
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>
          </section>
        ) : (
          <section className="rounded-3xl border border-white/10 bg-zinc-900/60 p-10 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Tv className="h-7 w-7" />
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              {isLoading ? "Sintonizando canais ao vivo..." : "Nenhum canal ao vivo disponível no momento"}
            </h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {isLoading
                ? "Carregando a grade de programação contínua."
                : "Os administradores ainda não ativaram canais na grade ao vivo. Volte em breve!"}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

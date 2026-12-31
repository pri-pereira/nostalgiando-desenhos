import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Radio,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Crown,
  Play,
  Save,
  X,
  ArrowUp,
  ArrowDown,
  ArrowDownAZ,
  Tv,
  RefreshCw,
  Upload,
  FileText,
  Search,
  CheckSquare,
  Square,
  Download,
  Activity,
  Wifi,
  WifiOff,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchAllLiveChannelsAdmin,
  saveLiveChannel,
  importLiveChannelsBatch,
  deleteLiveChannel,
  parseM3uPlaylist,
  checkStreamHealth,
  LIVE_CHANNEL_CATEGORIES,
  type LiveChannel,
  type LiveStreamType,
  type ParsedM3uChannel,
  type StreamHealthResult,
} from "@/lib/liveChannels";
import { LivePlayer } from "@/components/LivePlayer";

const EMPTY_FORM: Omit<LiveChannel, "id"> & { id?: string } = {
  slug: "",
  name: "",
  logo: "",
  logoUrl: "",
  category: "Desenhos 24h",
  streamUrl: "",
  streamType: "hls",
  isActive: true,
  isVipOnly: false,
  order: 1,
  epgLabel: "",
};

export const AdminLiveChannelsTab: React.FC = () => {
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<Omit<LiveChannel, "id"> & { id?: string }>(EMPTY_FORM);
  const [isEditing, setIsEditing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Estados do Importador .M3U
  const [isM3uOpen, setIsM3uOpen] = useState(false);
  const [m3uRawText, setM3uRawText] = useState("");
  const [parsedM3u, setParsedM3u] = useState<ParsedM3uChannel[]>([]);
  const [selectedM3uIds, setSelectedM3uIds] = useState<Set<string>>(new Set());
  const [m3uSearch, setM3uSearch] = useState("");
  const [m3uCategoryOverride, setM3uCategoryOverride] = useState<string>("auto");
  const [m3uImportActive, setM3uImportActive] = useState<boolean>(false);
  const [m3uPreviewItem, setM3uPreviewItem] = useState<ParsedM3uChannel | null>(null);
  const [isImportingM3u, setIsImportingM3u] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Estados do Verificador Automático de Sinal (Health Check)
  const [m3uHealthMap, setM3uHealthMap] = useState<Record<string, StreamHealthResult>>({});
  const [isCheckingM3u, setIsCheckingM3u] = useState(false);
  const [m3uCheckProgress, setM3uCheckProgress] = useState({ done: 0, total: 0 });

  const [channelHealthMap, setChannelHealthMap] = useState<Record<string, StreamHealthResult>>({});
  const [isCheckingChannels, setIsCheckingChannels] = useState(false);
  const [channelCheckProgress, setChannelCheckProgress] = useState({ done: 0, total: 0 });
  const [isDeactivatingOffline, setIsDeactivatingOffline] = useState(false);
  const [isRemovingDuplicates, setIsRemovingDuplicates] = useState(false);
  const [sortAlphabetical, setSortAlphabetical] = useState(false);

  const displayedChannels = useMemo(() => {
    if (!sortAlphabetical) return channels;
    return [...channels].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
    );
  }, [channels, sortAlphabetical]);

  const normalizeChannelKey = (name: string) =>
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\(\s*\d{3,4}p\s*\)/g, "")
      .replace(/\[[^\]]*\]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const normalizeUrlKey = (url: string) => url.trim().toLowerCase().replace(/\/+$/, "");

  const duplicateChannels = useMemo(() => {
    const seenUrls = new Set<string>();
    const seenNames = new Set<string>();
    const duplicates: LiveChannel[] = [];

    // Prioriza manter canais ativos e de menor ordem
    const sorted = [...channels].sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return a.order - b.order;
    });

    for (const ch of sorted) {
      const urlKey = normalizeUrlKey(ch.streamUrl || "");
      const nameKey = normalizeChannelKey(ch.name || "");
      const isDupUrl = Boolean(urlKey) && seenUrls.has(urlKey);
      const isDupName = Boolean(nameKey) && seenNames.has(nameKey);

      if (isDupUrl || isDupName) {
        duplicates.push(ch);
      } else {
        if (urlKey) seenUrls.add(urlKey);
        if (nameKey) seenNames.add(nameKey);
      }
    }

    return duplicates;
  }, [channels]);

  const handleRemoveDuplicates = async () => {
    if (duplicateChannels.length === 0 || isRemovingDuplicates) return;
    const sampleNames = duplicateChannels
      .slice(0, 5)
      .map((c) => `• ${c.name}`)
      .join("\n");
    const extra = duplicateChannels.length > 5 ? `\n... e mais ${duplicateChannels.length - 5} canal(is).` : "";
    const confirmed = window.confirm(
      `Encontramos ${duplicateChannels.length} canal(is) repetido(s) (mesmo nome ou mesma URL).\n\nSerão removidos:\n${sampleNames}${extra}\n\nDeseja remover todos os duplicados mantendo apenas 1 de cada?`
    );
    if (!confirmed) return;

    setIsRemovingDuplicates(true);
    try {
      for (const dup of duplicateChannels) {
        await deleteLiveChannel(dup.id);
      }
      toast.success(`${duplicateChannels.length} canal(is) duplicado(s) removido(s)!`);
      await loadChannels();
    } catch {
      toast.error("Erro ao remover canais duplicados.");
    } finally {
      setIsRemovingDuplicates(false);
    }
  };

  const loadChannels = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await fetchAllLiveChannelsAdmin();
      setChannels(list);
    } catch (err: any) {
      setLoadError(err?.message || "Não foi possível carregar os canais ao vivo.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadChannels();
  }, []);

  const handleStartNew = () => {
    setForm({
      ...EMPTY_FORM,
      order: channels.length + 1,
    });
    setIsEditing(true);
    setIsM3uOpen(false);
    setShowPreview(false);
  };

  const handleEdit = (ch: LiveChannel) => {
    setForm({ ...ch, logoUrl: ch.logoUrl || ch.logo || "" });
    setIsEditing(true);
    setIsM3uOpen(false);
    setShowPreview(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.streamUrl.trim()) {
      toast.error("Informe pelo menos o nome do canal e a URL do stream.");
      return;
    }

    setIsSaving(true);
    try {
      const logoVal = (form.logoUrl || form.logo || "").trim();
      await saveLiveChannel({ ...form, logo: logoVal, logoUrl: logoVal });
      toast.success(form.id ? "Canal atualizado com sucesso!" : "Canal criado com sucesso!");
      setIsEditing(false);
      setShowPreview(false);
      await loadChannels();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar canal ao vivo.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (ch: LiveChannel) => {
    try {
      await saveLiveChannel({ ...ch, isActive: !ch.isActive });
      toast.success(!ch.isActive ? `Canal "${ch.name}" ativado.` : `Canal "${ch.name}" desativado.`);
      await loadChannels();
    } catch {
      toast.error("Erro ao atualizar status do canal.");
    }
  };

  const handleMoveOrder = async (ch: LiveChannel, delta: number) => {
    const nextOrder = Math.max(0, ch.order + delta);
    try {
      await saveLiveChannel({ ...ch, order: nextOrder });
      await loadChannels();
    } catch {
      toast.error("Erro ao reordenar canal.");
    }
  };

  const handleDelete = async (ch: LiveChannel) => {
    if (!window.confirm(`Deseja realmente excluir o canal "${ch.name}"?`)) return;
    try {
      await deleteLiveChannel(ch.id);
      toast.success("Canal excluído.");
      await loadChannels();
    } catch {
      toast.error("Erro ao excluir canal.");
    }
  };

  // --- Lógica do Importador .M3U ---
  const handleParseM3uText = (text: string) => {
    const rawParsed = parseM3uPlaylist(text);
    const existingUrls = new Set(channels.map((c) => normalizeUrlKey(c.streamUrl || "")).filter(Boolean));
    const existingNames = new Set(channels.map((c) => normalizeChannelKey(c.name || "")).filter(Boolean));
    const seenUrls = new Set<string>();
    const seenNames = new Set<string>();

    const parsed: ParsedM3uChannel[] = [];
    let skippedDuplicates = 0;

    for (const item of rawParsed) {
      const urlKey = normalizeUrlKey(item.streamUrl || "");
      const nameKey = normalizeChannelKey(item.name || "");
      const alreadyExists =
        (urlKey && (existingUrls.has(urlKey) || seenUrls.has(urlKey))) ||
        (nameKey && (existingNames.has(nameKey) || seenNames.has(nameKey)));

      if (alreadyExists) {
        skippedDuplicates++;
        continue;
      }
      if (urlKey) seenUrls.add(urlKey);
      if (nameKey) seenNames.add(nameKey);
      parsed.push(item);
    }

    setParsedM3u(parsed);
    setSelectedM3uIds(new Set());
    setM3uHealthMap({});
    setM3uPreviewItem(null);
    if (rawParsed.length === 0) {
      toast.error("Nenhum canal válido encontrado nesse conteúdo .M3U.");
    } else if (parsed.length === 0) {
      toast.info(`Todos os ${skippedDuplicates} canal(is) dessa lista já estão cadastrados (duplicados filtrados).`);
    } else if (skippedDuplicates > 0) {
      toast.success(
        `${parsed.length} canal(is) novo(s) encontrado(s) (${skippedDuplicates} duplicado(s) removido(s) automaticamente)!`
      );
    } else {
      toast.success(`${parsed.length} canal(is) encontrado(s) na lista .M3U!`);
    }
  };

  const filteredM3u = useMemo(() => {
    const q = m3uSearch.trim().toLowerCase();
    if (!q) return parsedM3u;
    return parsedM3u.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.groupTitle.toLowerCase().includes(q) ||
        item.suggestedCategory.toLowerCase().includes(q)
    );
  }, [parsedM3u, m3uSearch]);

  // --- Verificador Automático de Sinal (Health Check em lotes de 5) ---
  const handleCheckM3uHealth = async () => {
    if (filteredM3u.length === 0 || isCheckingM3u) return;
    setIsCheckingM3u(true);
    setM3uCheckProgress({ done: 0, total: filteredM3u.length });

    const batchSize = 5;
    let done = 0;
    let onlineCount = 0;

    for (let i = 0; i < filteredM3u.length; i += batchSize) {
      const batch = filteredM3u.slice(i, i + batchSize);
      setM3uHealthMap((prev) => {
        const next = { ...prev };
        for (const item of batch) next[item.tempId] = { status: "checking" };
        return next;
      });

      await Promise.all(
        batch.map(async (item) => {
          const result = await checkStreamHealth(item.streamUrl, item.streamType, 6000);
          if (result.status === "online") onlineCount++;
          done++;
          setM3uHealthMap((prev) => ({ ...prev, [item.tempId]: result }));
          setM3uCheckProgress({ done, total: filteredM3u.length });
        })
      );
    }

    setIsCheckingM3u(false);
    toast.success(`Verificação concluída: ${onlineCount} online de ${filteredM3u.length} testados.`);
  };

  const selectOnlyOnlineM3u = () => {
    const onlineIds = filteredM3u
      .filter((item) => m3uHealthMap[item.tempId]?.status === "online")
      .map((item) => item.tempId);
    setSelectedM3uIds(new Set(onlineIds));
    toast.success(`${onlineIds.length} canal(is) online selecionado(s).`);
  };

  const handleCheckSavedChannelsHealth = async () => {
    if (channels.length === 0 || isCheckingChannels) return;
    setIsCheckingChannels(true);
    setChannelCheckProgress({ done: 0, total: channels.length });

    const batchSize = 5;
    let done = 0;
    let onlineCount = 0;
    let offlineCount = 0;

    for (let i = 0; i < channels.length; i += batchSize) {
      const batch = channels.slice(i, i + batchSize);
      setChannelHealthMap((prev) => {
        const next = { ...prev };
        for (const ch of batch) next[ch.id] = { status: "checking" };
        return next;
      });

      await Promise.all(
        batch.map(async (ch) => {
          const result = await checkStreamHealth(ch.streamUrl, ch.streamType, 6000);
          if (result.status === "online") onlineCount++;
          if (result.status === "offline" || result.status === "mixed-content") offlineCount++;
          done++;
          setChannelHealthMap((prev) => ({ ...prev, [ch.id]: result }));
          setChannelCheckProgress({ done, total: channels.length });
        })
      );
    }

    setIsCheckingChannels(false);
    toast.success(`Verificação concluída: ${onlineCount} online, ${offlineCount} offline/bloqueados.`);
  };

  const activeOfflineChannels = useMemo(
    () =>
      channels.filter((ch) => {
        const st = channelHealthMap[ch.id]?.status;
        return ch.isActive && (st === "offline" || st === "mixed-content");
      }),
    [channels, channelHealthMap]
  );

  const onlineM3uCount = useMemo(
    () => filteredM3u.filter((item) => m3uHealthMap[item.tempId]?.status === "online").length,
    [filteredM3u, m3uHealthMap]
  );

  const handleDeactivateAllOffline = async () => {
    if (activeOfflineChannels.length === 0 || isDeactivatingOffline) return;
    setIsDeactivatingOffline(true);
    try {
      for (const ch of activeOfflineChannels) {
        await saveLiveChannel({ ...ch, isActive: false });
      }
      toast.success(`${activeOfflineChannels.length} canal(is) offline desativado(s) do /ao-vivo.`);
      await loadChannels();
    } catch {
      toast.error("Erro ao desativar canais offline.");
    } finally {
      setIsDeactivatingOffline(false);
    }
  };

  const renderHealthBadge = (result?: StreamHealthResult) => {
    if (!result || result.status === "idle") return null;
    if (result.status === "checking") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
          <Loader2 className="h-3 w-3 animate-spin text-amber-400" />
          Testando...
        </span>
      );
    }
    if (result.status === "online") {
      return (
        <span
          title={result.reason}
          className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-black text-emerald-300"
        >
          <Wifi className="h-3 w-3" />
          Online
        </span>
      );
    }
    if (result.status === "mixed-content") {
      return (
        <span
          title={result.reason}
          className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300"
        >
          <ShieldAlert className="h-3 w-3" />
          HTTP Inseguro
        </span>
      );
    }
    if (result.status === "iframe") {
      return (
        <span
          title={result.reason}
          className="inline-flex items-center gap-1 rounded-md bg-sky-500/20 border border-sky-500/40 px-2 py-0.5 text-[10px] font-bold text-sky-300"
        >
          Iframe
        </span>
      );
    }
    return (
      <span
        title={result.reason}
        className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-bold text-rose-300"
      >
        <WifiOff className="h-3 w-3" />
        {result.reason || "Offline / CORS"}
      </span>
    );
  };

  const handleM3uFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setM3uRawText(content);
      handleParseM3uText(content);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const toggleM3uSelection = (tempId: string) => {
    setSelectedM3uIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const selectAllFilteredM3u = () => {
    setSelectedM3uIds((prev) => {
      const next = new Set(prev);
      for (const item of filteredM3u) {
        next.add(item.tempId);
      }
      return next;
    });
  };

  const clearM3uSelection = () => {
    setSelectedM3uIds(new Set());
  };

  const handleImportSelectedM3u = async () => {
    const chosen = parsedM3u.filter((item) => selectedM3uIds.has(item.tempId));
    if (chosen.length === 0) {
      toast.error("Selecione pelo menos um canal para importar.");
      return;
    }

    setIsImportingM3u(true);
    try {
      const importedCount = await importLiveChannelsBatch(
        chosen.map((item) => ({
          name: item.name,
          streamUrl: item.streamUrl,
          logoUrl: item.logoUrl,
          category: m3uCategoryOverride === "auto" ? item.suggestedCategory : m3uCategoryOverride,
          streamType: item.streamType,
          isActive: m3uImportActive,
          epgLabel: item.groupTitle || "",
        })),
        channels.length + 1
      );
      toast.success(`${importedCount} canal(is) importado(s) para o Firestore!`);
      setIsM3uOpen(false);
      setM3uRawText("");
      setParsedM3u([]);
      setSelectedM3uIds(new Set());
      setM3uPreviewItem(null);
      await loadChannels();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao importar canais .M3U.");
    } finally {
      setIsImportingM3u(false);
    }
  };

  const previewChannel: LiveChannel = {
    id: form.id || "preview",
    slug: form.slug || "preview",
    name: form.name || "Prévia do Canal",
    logo: form.logoUrl || form.logo || "",
    logoUrl: form.logoUrl || form.logo || "",
    category: form.category || "Desenhos 24h",
    streamUrl: form.streamUrl || "",
    streamType: form.streamType,
    isActive: true,
    isVipOnly: false,
    order: form.order,
    epgLabel: form.epgLabel || "",
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho — Modo Operate (precisão, escaneabilidade e 1 CTA primário) */}
      <div className="rounded-2xl border border-border bg-surface-raised p-4 sm:p-5 space-y-4 shadow-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-foreground flex items-center gap-2">
              <Radio className="h-5 w-5 text-primary" />
              Canais ao Vivo ({channels.length})
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Gerencie canais 24h via HLS (.m3u8) ou Embed/Iframe, importe listas .M3U e teste o sinal antes de ativar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckSavedChannelsHealth}
              disabled={isCheckingChannels || channels.length === 0}
              className="btn-physical inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-border bg-surface-elevated hover:border-primary/40 px-3 text-xs font-bold text-foreground cursor-pointer disabled:opacity-40"
            >
              {isCheckingChannels ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <Activity className="h-3.5 w-3.5 text-primary" />
              )}
              {isCheckingChannels
                ? `Testando (${channelCheckProgress.done}/${channelCheckProgress.total})...`
                : "Verificar sinal"}
            </button>
            <button
              type="button"
              onClick={() => setSortAlphabetical((v) => !v)}
              className={`btn-physical inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border px-3 text-xs font-bold cursor-pointer ${
                sortAlphabetical
                  ? "border-primary/50 bg-primary/20 text-primary"
                  : "border-border bg-surface-elevated hover:border-primary/40 text-foreground"
              }`}
            >
              <ArrowDownAZ className="h-3.5 w-3.5" />
              {sortAlphabetical ? "Ordem A–Z" : "Ordenar A–Z"}
            </button>
            <button
              type="button"
              onClick={loadChannels}
              className="btn-physical inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-border bg-surface-elevated hover:border-primary/40 px-3 text-xs font-bold text-foreground cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Recarregar
            </button>
            <button
              type="button"
              onClick={() => {
                setIsM3uOpen((v) => !v);
                setIsEditing(false);
              }}
              className="btn-physical inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-border bg-surface-elevated hover:border-primary/40 px-3 text-xs font-bold text-foreground cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-primary" />
              Importar .M3U
            </button>
            {/* Único CTA primário forte */}
            <button
              type="button"
              onClick={handleStartNew}
              className="btn-physical inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-primary text-primary-foreground px-4 text-xs font-extrabold shadow-card hover:brightness-105 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Novo Canal
            </button>
          </div>
        </div>

        {/* Barra separada para ações de manutenção / destrutivas */}
        {(duplicateChannels.length > 0 || activeOfflineChannels.length > 0) && (
          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Manutenção da grade:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {duplicateChannels.length > 0 && (
                <button
                  type="button"
                  onClick={handleRemoveDuplicates}
                  disabled={isRemovingDuplicates}
                  className="btn-physical inline-flex items-center gap-1.5 min-h-[36px] rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-3 text-xs font-bold text-rose-300 cursor-pointer disabled:opacity-40"
                >
                  {isRemovingDuplicates ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Remover {duplicateChannels.length} duplicado{duplicateChannels.length > 1 ? "s" : ""}
                </button>
              )}
              {activeOfflineChannels.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeactivateAllOffline}
                  disabled={isDeactivatingOffline}
                  className="btn-physical inline-flex items-center gap-1.5 min-h-[36px] rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-3 text-xs font-bold text-rose-300 cursor-pointer disabled:opacity-40"
                >
                  <WifiOff className="h-3.5 w-3.5" />
                  Desativar {activeOfflineChannels.length} offline
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Painel de Importação .M3U */}
      {isM3uOpen && (
        <div className="rounded-3xl border border-emerald-500/30 bg-zinc-900/85 p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-extrabold text-emerald-300 flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Importar Lista .M3U (Saimo TV, iptv-org, etc.)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Cole o conteúdo da lista .m3u ou envie um arquivo local, filtre os canais de desenhos/animes 24h e importe em lote.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsM3uOpen(false)}
              className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".m3u,.m3u8,.txt"
                onChange={handleM3uFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                Carregar arquivo .m3u local
              </button>
              <button
                type="button"
                onClick={() => handleParseM3uText(m3uRawText)}
                disabled={!m3uRawText.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-black text-black cursor-pointer disabled:opacity-40"
              >
                Analisar lista colada
              </button>
            </div>

            <textarea
              rows={5}
              value={m3uRawText}
              onChange={(e) => setM3uRawText(e.target.value)}
              placeholder={"#EXTM3U\n#EXTINF:-1 tvg-logo=\"https://...\" group-title=\"Desenhos\",TV Globinho 24h\nhttps://exemplo.com/stream.m3u8"}
              className="w-full rounded-xl border border-white/10 bg-zinc-950 p-3 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          {/* Lista de canais encontrados no .M3U */}
          {parsedM3u.length > 0 && (
            <div className="space-y-4 pt-3 border-t border-white/10">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={m3uSearch}
                    onChange={(e) => setM3uSearch(e.target.value)}
                    placeholder="Filtrar por nome ou grupo (ex.: desenho, anime, cartoon, kids)..."
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 pl-9 pr-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCheckM3uHealth}
                    disabled={isCheckingM3u || filteredM3u.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 cursor-pointer disabled:opacity-40"
                  >
                    {isCheckingM3u ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Activity className="h-3.5 w-3.5" />
                    )}
                    {isCheckingM3u
                      ? `Testando (${m3uCheckProgress.done}/${m3uCheckProgress.total})...`
                      : "Verificar sinal da lista"}
                  </button>
                  {onlineM3uCount > 0 && (
                    <button
                      type="button"
                      onClick={selectOnlyOnlineM3u}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-black text-emerald-200 cursor-pointer"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      Selecionar apenas Online ({onlineM3uCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setM3uSearch("desenho")}
                    className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 cursor-pointer"
                  >
                    Filtro: Desenho
                  </button>
                  <button
                    type="button"
                    onClick={() => setM3uSearch("anime")}
                    className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 cursor-pointer"
                  >
                    Filtro: Anime
                  </button>
                  <button
                    type="button"
                    onClick={selectAllFilteredM3u}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 cursor-pointer"
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    Selecionar filtrados ({filteredM3u.length})
                  </button>
                  <button
                    type="button"
                    onClick={clearM3uSelection}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-400 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Limpar
                  </button>
                </div>
              </div>

              {/* Opções de importação */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-950/70 border border-white/10 p-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <span className="font-bold">Categoria:</span>
                    <select
                      value={m3uCategoryOverride}
                      onChange={(e) => setM3uCategoryOverride(e.target.value)}
                      className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-white"
                    >
                      <option value="auto">Automática (recomendado)</option>
                      {LIVE_CHANNEL_CATEGORIES.filter((c) => c !== "Todos").map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={m3uImportActive}
                      onChange={(e) => setM3uImportActive(e.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                    Já publicar como Ativo (desmarque para testar antes)
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleImportSelectedM3u}
                  disabled={selectedM3uIds.size === 0 || isImportingM3u}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-black text-black cursor-pointer disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  {isImportingM3u
                    ? "Importando..."
                    : `Importar ${selectedM3uIds.size} selecionado(s)`}
                </button>
              </div>

              {/* Prévia de canal do M3U */}
              {m3uPreviewItem && (
                <div className="rounded-2xl border border-amber-500/30 bg-zinc-950 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-amber-300">
                      Testando sinal: {m3uPreviewItem.name}
                    </p>
                    <button
                      type="button"
                      onClick={() => setM3uPreviewItem(null)}
                      className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Fechar prévia
                    </button>
                  </div>
                  <div className="max-w-2xl">
                    <LivePlayer
                      channel={{
                        id: m3uPreviewItem.tempId,
                        slug: m3uPreviewItem.tempId,
                        name: m3uPreviewItem.name,
                        logo: m3uPreviewItem.logoUrl,
                        logoUrl: m3uPreviewItem.logoUrl,
                        category: m3uPreviewItem.suggestedCategory,
                        streamUrl: m3uPreviewItem.streamUrl,
                        streamType: m3uPreviewItem.streamType,
                        isActive: true,
                        isVipOnly: false,
                        order: 0,
                      }}
                      hasVipAccess={true}
                      compact
                    />
                  </div>
                </div>
              )}

              {/* Tabela/Lista de checkboxes */}
              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {filteredM3u.map((item) => {
                  const checked = selectedM3uIds.has(item.tempId);
                  return (
                    <div
                      key={item.tempId}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-colors ${
                        checked
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-white/5 bg-zinc-950/60 hover:border-white/15"
                      }`}
                    >
                      <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleM3uSelection(item.tempId)}
                          className="h-4 w-4 accent-emerald-500 shrink-0"
                        />
                        <div className="h-8 w-8 rounded-lg bg-zinc-900 border border-white/10 overflow-hidden grid place-items-center shrink-0">
                          {item.logoUrl ? (
                            <img src={item.logoUrl} alt="" className="h-full w-full object-contain p-0.5" />
                          ) : (
                            <Tv className="h-4 w-4 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-bold text-white truncate">{item.name}</p>
                            {renderHealthBadge(m3uHealthMap[item.tempId])}
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {item.groupTitle || item.suggestedCategory} •{" "}
                            <span className="uppercase text-emerald-400">{item.streamType}</span>
                          </p>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => setM3uPreviewItem(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 cursor-pointer shrink-0"
                      >
                        <Play className="h-3 w-3" />
                        Testar
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Formulário de Criação/Edição + Teste de Stream */}
      {isEditing && (
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-amber-500/30 bg-zinc-900/80 p-5 sm:p-6 space-y-5 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-extrabold text-amber-300">
              {form.id ? `Editando: ${form.name}` : "Cadastrar Novo Canal ao Vivo"}
            </h3>
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setShowPreview(false);
              }}
              className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Nome do Canal *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ex.: TV Globinho Retrô 24h"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Slug (opcional)</label>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                placeholder="ex: tv-globinho-retro"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Categoria</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              >
                {LIVE_CHANNEL_CATEGORIES.filter((c) => c !== "Todos").map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Tipo de Stream</label>
              <select
                value={form.streamType}
                onChange={(e) => setForm((f) => ({ ...f, streamType: e.target.value as LiveStreamType }))}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              >
                <option value="hls">HLS (.m3u8)</option>
                <option value="iframe">Embed / Iframe</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-zinc-300 mb-1">URL do Stream *</label>
              <input
                type="url"
                required
                value={form.streamUrl}
                onChange={(e) => setForm((f) => ({ ...f, streamUrl: e.target.value }))}
                placeholder={
                  form.streamType === "iframe"
                    ? "https://exemplo.com/embed/canal"
                    : "https://.../playlist.m3u8"
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Logo do Canal (logoUrl)</label>
              <input
                type="url"
                value={form.logoUrl || form.logo || ""}
                onChange={(e) => setForm((f) => ({ ...f, logo: e.target.value, logoUrl: e.target.value }))}
                placeholder="https://.../logo.png"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Bloco / Programação Atual (EPG)</label>
              <input
                type="text"
                value={form.epgLabel || ""}
                onChange={(e) => setForm((f) => ({ ...f, epgLabel: e.target.value }))}
                placeholder="Ex.: Maratona Caverna do Dragão"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Ordem na Grade</label>
              <input
                type="number"
                min={0}
                value={form.order}
                onChange={(e) => setForm((f) => ({ ...f, order: Number(e.target.value) || 0 }))}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div className="flex items-center gap-6 pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                  className="h-4 w-4 accent-amber-500"
                />
                Canal Ativo (visível em /ao-vivo)
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isVipOnly}
                  onChange={(e) => setForm((f) => ({ ...f, isVipOnly: e.target.checked }))}
                  className="h-4 w-4 accent-amber-500"
                />
                Exclusivo Vitalício
              </label>
            </div>
          </div>

          {/* Botões de Ação + Testar Stream */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              disabled={!form.streamUrl.trim()}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-300 cursor-pointer disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              {showPreview ? "Ocultar Teste de Sinal" : "Testar Stream Agora"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-bold text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 text-xs font-black text-black cursor-pointer disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {isSaving ? "Salvando..." : "Salvar Canal"}
              </button>
            </div>
          </div>

          {showPreview && form.streamUrl.trim() && (
            <div className="pt-2">
              <p className="text-xs font-bold text-emerald-400 mb-2">
                Prévia do sinal ao vivo (teste direto antes de salvar):
              </p>
              <div className="max-w-2xl">
                <LivePlayer channel={previewChannel} hasVipAccess={true} compact />
              </div>
            </div>
          )}
        </form>
      )}

      {/* Lista de Canais — Estados completos (Skeleton, Erro, Vazio, Lista Operate) */}
      <div className="space-y-2">
        {isLoading && channels.length === 0 ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-18 rounded-xl border border-border bg-surface-raised animate-pulse"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-rose-500/30 bg-surface-raised p-6 text-center space-y-3">
            <p className="text-sm font-bold text-foreground">Erro ao carregar canais</p>
            <p className="text-xs text-muted-foreground">{loadError}</p>
            <button
              type="button"
              onClick={loadChannels}
              className="btn-physical min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-5 text-xs font-extrabold cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tentar novamente
            </button>
          </div>
        ) : channels.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface-raised p-8 text-center text-sm text-muted-foreground">
            Nenhum canal cadastrado ainda. Clique em <strong className="text-foreground">Novo Canal</strong> ou{" "}
            <strong className="text-foreground">Importar .M3U</strong> para começar.
          </div>
        ) : (
          displayedChannels.map((ch) => (
            <div
              key={ch.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised p-3.5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-mono font-bold text-muted-foreground w-7 text-center tabular-nums">
                  #{ch.order}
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
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-sm text-foreground truncate">{ch.name}</p>
                    <span className="rounded-md bg-surface-elevated border border-border px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                      {ch.streamType === "iframe" ? "Iframe" : "HLS"}
                    </span>
                    {renderHealthBadge(channelHealthMap[ch.id])}
                    {ch.isVipOnly && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-primary/20 px-2 py-0.5 text-[10px] font-extrabold text-primary">
                        <Crown className="h-3 w-3" /> Vitalício
                      </span>
                    )}
                    {!ch.isActive && (
                      <span className="rounded-md bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        Inativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {ch.category} {ch.epgLabel ? `• ${ch.epgLabel}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => handleMoveOrder(ch, -1)}
                  title="Subir ordem"
                  className="btn-physical rounded-lg border border-border bg-surface-elevated hover:border-primary/40 p-2 text-foreground cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveOrder(ch, 1)}
                  title="Descer ordem"
                  className="btn-physical rounded-lg border border-border bg-surface-elevated hover:border-primary/40 p-2 text-foreground cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(ch)}
                  title={ch.isActive ? "Desativar canal" : "Ativar canal"}
                  className="btn-physical rounded-lg border border-border bg-surface-elevated hover:border-primary/40 p-2 text-foreground cursor-pointer"
                >
                  {ch.isActive ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleEdit(ch)}
                  title="Editar canal"
                  className="btn-physical rounded-lg border border-border bg-surface-elevated hover:border-primary/40 p-2 text-primary cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>

                {/* Ação destrutiva separada por divisor visual */}
                <div className="ml-2 pl-2 border-l border-border">
                  <button
                    type="button"
                    onClick={() => handleDelete(ch)}
                    title="Excluir canal"
                    className="btn-physical rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 p-2 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

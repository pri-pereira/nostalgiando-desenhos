import React, { useEffect, useState } from "react";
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
  Tv,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchAllLiveChannelsAdmin,
  saveLiveChannel,
  deleteLiveChannel,
  LIVE_CHANNEL_CATEGORIES,
  type LiveChannel,
  type LiveStreamType,
} from "@/lib/liveChannels";
import { LivePlayer } from "@/components/LivePlayer";

const EMPTY_FORM: Omit<LiveChannel, "id"> & { id?: string } = {
  slug: "",
  name: "",
  logo: "",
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
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<Omit<LiveChannel, "id"> & { id?: string }>(EMPTY_FORM);
  const [isEditing, setIsEditing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const loadChannels = async () => {
    setIsLoading(true);
    try {
      const list = await fetchAllLiveChannelsAdmin();
      setChannels(list);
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
    setShowPreview(false);
  };

  const handleEdit = (ch: LiveChannel) => {
    setForm({ ...ch });
    setIsEditing(true);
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
      await saveLiveChannel(form);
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

  const previewChannel: LiveChannel = {
    id: form.id || "preview",
    slug: form.slug || "preview",
    name: form.name || "Prévia do Canal",
    logo: form.logo || "",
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
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
        <div>
          <h2 className="font-display text-xl font-black text-white flex items-center gap-2">
            <Radio className="h-5 w-5 text-rose-500" />
            Canais ao Vivo ({channels.length})
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Gerencie streams HLS (.m3u8), MP4 ou embeds, ordene a grade e teste o sinal antes de publicar.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadChannels}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Recarregar
          </button>
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-black text-black cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo Canal
          </button>
        </div>
      </div>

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
                <option value="embed">Embed (iframe)</option>
                <option value="mp4">Vídeo Direto (.mp4)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-zinc-300 mb-1">URL do Stream *</label>
              <input
                type="url"
                required
                value={form.streamUrl}
                onChange={(e) => setForm((f) => ({ ...f, streamUrl: e.target.value }))}
                placeholder="https://.../playlist.m3u8"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Logo do Canal (URL)</label>
              <input
                type="url"
                value={form.logo}
                onChange={(e) => setForm((f) => ({ ...f, logo: e.target.value }))}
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
                Exclusivo VIP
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

      {/* Lista de Canais */}
      <div className="space-y-2.5">
        {channels.length === 0 && !isLoading ? (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
            Nenhum canal cadastrado ainda. Clique em <strong>Novo Canal</strong> para começar.
          </div>
        ) : (
          channels.map((ch) => (
            <div
              key={ch.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-900/60 p-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="text-xs font-mono font-bold text-zinc-500 w-6 text-center">
                  #{ch.order}
                </span>
                <div className="h-11 w-11 shrink-0 rounded-xl bg-zinc-950 border border-white/10 overflow-hidden grid place-items-center">
                  {ch.logo ? (
                    <img src={ch.logo} alt={ch.name} className="h-full w-full object-contain p-1" />
                  ) : (
                    <Tv className="h-5 w-5 text-amber-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-sm text-white truncate">{ch.name}</p>
                    <span className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                      {ch.streamType}
                    </span>
                    {ch.isVipOnly && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                        <Crown className="h-3 w-3" /> VIP
                      </span>
                    )}
                    {!ch.isActive && (
                      <span className="rounded-md bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        Inativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {ch.category} {ch.epgLabel ? `• ${ch.epgLabel}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => handleMoveOrder(ch, -1)}
                  title="Subir ordem"
                  className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 p-2 text-zinc-300 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveOrder(ch, 1)}
                  title="Descer ordem"
                  className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 p-2 text-zinc-300 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(ch)}
                  title={ch.isActive ? "Desativar canal" : "Ativar canal"}
                  className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 p-2 text-zinc-300 cursor-pointer"
                >
                  {ch.isActive ? <Eye className="h-3.5 w-3.5 text-emerald-400" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-500" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleEdit(ch)}
                  title="Editar canal"
                  className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 p-2 text-amber-400 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(ch)}
                  title="Excluir canal"
                  className="rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 p-2 text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

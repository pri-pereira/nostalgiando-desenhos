import React, { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "@tanstack/react-router";
import {
  Radio,
  RotateCcw,
  WifiOff,
  ShieldAlert,
  Crown,
  Tv,
  Loader2,
  Clock,
  Lock,
  LogIn,
  Sparkles,
  Cast,
} from "lucide-react";
import {
  getProxiedStreamUrl,
  formatChannelDisplayName,
  type LiveChannel,
} from "@/lib/liveChannels";
import { isMixedContentUrl } from "@/components/ResilientVideoPlayer";
import { useFreeWatchTimer } from "@/hooks/useFreeWatchTimer";
import { useScreenCast } from "@/hooks/useScreenCast";
import { FreeLimitModal } from "@/components/vip/FreeLimitModal";
import { TvCastModal } from "@/components/TvCastModal";

type SignalStatus = "connecting" | "live" | "error" | "mixed-content";

interface LivePlayerProps {
  channel: LiveChannel;
  hasVipAccess: boolean;
  compact?: boolean;
}

export const LivePlayer: React.FC<LivePlayerProps> = ({
  channel,
  hasVipAccess,
  compact = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<any>(null);

  const [status, setStatus] = useState<SignalStatus>("connecting");
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [isCastModalOpen, setIsCastModalOpen] = useState(false);

  const displayChannelName = formatChannelDisplayName(channel.name);

  const {
    castState,
    targetDeviceName,
    triggerCast,
    triggerScreenShare,
    disconnectCast,
  } = useScreenCast({
    videoRef,
    videoTitle: displayChannelName,
    videoUrl: channel.streamUrl,
    posterUrl: channel.logoUrl || channel.logo || undefined,
  });

  const {
    requiresLogin,
    hasUnlimitedAccess,
    isLimitReached,
    formattedRemaining,
  } = useFreeWatchTimer({
    isPlaying: !isLimitModalOpen && Boolean(channel.streamUrl),
    onLimitReached: () => {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setIsLimitModalOpen(true);
    },
  });

  useEffect(() => {
    if (isLimitReached) {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setIsLimitModalOpen(true);
    } else if (hasUnlimitedAccess) {
      setIsLimitModalOpen(false);
    }
  }, [isLimitReached, hasUnlimitedAccess]);

  const isLocked = requiresLogin || isLimitReached || (channel.isVipOnly && !hasVipAccess && !hasUnlimitedAccess);
  // Para HLS usamos /api/stream-proxy (sempre HTTPS e sem CORS); Mixed Content só afeta iframe http://
  const mixedContent = !isLocked && channel.streamType === "iframe" && isMixedContentUrl(channel.streamUrl);
  const effectiveHlsUrl = channel.streamType === "hls" ? getProxiedStreamUrl(channel.streamUrl) : channel.streamUrl;

  const handleReconnect = useCallback(() => {
    setStatus("connecting");
    setErrorDetail("");
    setRetryCount(0);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    setStatus(mixedContent ? "mixed-content" : "connecting");
    setErrorDetail("");
    setRetryCount(0);
  }, [channel.id, channel.streamUrl, channel.streamType, mixedContent]);

  // Motor HLS.js para streams .m3u8 (apenas no cliente)
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      isLocked ||
      mixedContent ||
      channel.streamType !== "hls" ||
      !channel.streamUrl
    ) {
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;

    const cleanup = () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {}
        hlsRef.current = null;
      }
    };

    const startHls = async () => {
      cleanup();
      setStatus("connecting");

      // Suporte nativo no Safari / iOS
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = effectiveHlsUrl;
        video.play().catch(() => {});
        return;
      }

      try {
        const HlsModule = await import("hls.js");
        const Hls = HlsModule.default;
        if (cancelled) return;

        if (!Hls.isSupported()) {
          setStatus("error");
          setErrorDetail("Seu navegador não suporta transmissão HLS (.m3u8).");
          return;
        }

        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          liveSyncDurationCount: 3,
          backBufferLength: 30,
        });
        hlsRef.current = hls;

        hls.loadSource(effectiveHlsUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!cancelled) {
            setStatus("live");
            video.play().catch(() => {});
          }
        });

        hls.on(Hls.Events.ERROR, (_event: any, data: any) => {
          if (cancelled || !data?.fatal) return;

          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setRetryCount((prev) => {
              if (prev < 3) {
                hls.startLoad();
                return prev + 1;
              }
              setStatus("error");
              setErrorDetail("Sinal indisponível ou bloqueio de origem (CORS) no servidor do canal.");
              return prev;
            });
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            setRetryCount((prev) => {
              if (prev < 3) {
                hls.recoverMediaError();
                return prev + 1;
              }
              setStatus("error");
              setErrorDetail("Erro de decodificação de mídia no sinal ao vivo.");
              return prev;
            });
          } else {
            cleanup();
            setStatus("error");
            setErrorDetail("Sinal fora do ar no momento.");
          }
        });
      } catch {
        if (!cancelled) {
          setStatus("error");
          setErrorDetail("Falha ao carregar o player HLS.");
        }
      }
    };

    startHls();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [channel.id, channel.streamUrl, channel.streamType, isLocked, mixedContent, reloadNonce]);

  return (
    <div className="relative w-full aspect-video overflow-hidden rounded-2xl border border-border bg-surface-base shadow-card">
      {/* Barra superior de status AO VIVO */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-black tracking-wider text-white">
            <span className="h-2 w-2 rounded-full bg-white" />
            AO VIVO
          </span>

          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-surface-base/90 border border-border px-2.5 py-1 text-[11px] font-bold text-foreground">
            {status === "connecting" && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                Sintonizando...
              </>
            )}
            {status === "live" && (
              <>
                <Radio className="h-3 w-3 text-emerald-400" />
                No ar
              </>
            )}
            {(status === "error" || status === "mixed-content") && (
              <>
                <WifiOff className="h-3 w-3 text-rose-400" />
                Sinal indisponível
              </>
            )}
          </span>
          {!hasUnlimitedAccess && !requiresLogin && !isLimitReached && formattedRemaining && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-base/90 border border-primary/40 px-2.5 py-1 text-[11px] font-bold text-primary">
              <Clock className="h-3 w-3 text-primary" />
              Grátis: {formattedRemaining}
            </span>
          )}
        </div>

        {!isLocked && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsCastModalOpen(true)}
              className={`btn-physical inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                castState === "connected"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-surface-base/90 hover:bg-surface-elevated border-border text-foreground"
              }`}
              title="Transmitir ou espelhar canal na TV"
            >
              <Cast className={`h-3.5 w-3.5 ${castState === "connected" ? "text-primary-foreground" : "text-primary"}`} />
              <span className="hidden sm:inline">
                {castState === "connected" ? "Na TV" : "Transmitir"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleReconnect}
              className="btn-physical inline-flex items-center gap-1.5 rounded-xl bg-surface-base/90 hover:bg-surface-elevated border border-border px-3 py-1.5 text-xs font-bold text-foreground cursor-pointer"
              title="Reconectar sinal do canal"
            >
              <RotateCcw className="h-3.5 w-3.5 text-primary" />
              <span className="hidden sm:inline">Reconectar</span>
            </button>
          </div>
        )}
      </div>

      {/* Paywall: Login obrigatório / Limite 30 min / Canal exclusivo */}
      {requiresLogin ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900/95 to-amber-950/30 p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shadow-lg">
            <Lock className="h-7 w-7" />
          </div>
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-white mb-1">
            Faça login para assistir grátis
          </h3>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-md mb-5">
            Entre na sua conta para liberar <strong className="text-amber-300">30 minutos grátis</strong> nos canais ao vivo e em todo o catálogo.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-6 py-3 text-sm font-black text-black shadow-lg transition-all"
          >
            <LogIn className="h-4 w-4" />
            Entrar / Criar Conta Grátis
          </Link>
        </div>
      ) : isLimitReached ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900/95 to-amber-950/30 p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shadow-lg">
            <Clock className="h-7 w-7" />
          </div>
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-white mb-1">
            Seus 30 minutos grátis terminaram
          </h3>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-md mb-5">
            Assine o <strong className="text-amber-300">Plano Vitalício por R$ 29,90</strong> (pagamento único no Pix) para assistir aos canais ao vivo sem limites para sempre.
          </p>
          <button
            type="button"
            onClick={() => setIsLimitModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-6 py-3 text-sm font-black text-black shadow-lg transition-all cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Assinar Vitalício — R$ 29,90 no Pix
          </button>
          <FreeLimitModal
            isOpen={isLimitModalOpen && !hasUnlimitedAccess}
            onClose={() => setIsLimitModalOpen(false)}
            onUnlocked={() => setIsLimitModalOpen(false)}
          />
        </div>
      ) : isLocked ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900/95 to-amber-950/30 p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shadow-lg">
            <Crown className="h-7 w-7" />
          </div>
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-white mb-1">
            Canal Exclusivo VIP
          </h3>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-md mb-5">
            O canal <strong className="text-amber-300">{channel.name}</strong> faz parte da programação exclusiva para membros VIP do Nostalgiando.
          </p>
          <Link
            to="/vip"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-6 py-3 text-sm font-black text-black shadow-lg transition-all"
          >
            <Crown className="h-4 w-4" />
            Desbloquear Canais VIP
          </Link>
        </div>
      ) : mixedContent ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-zinc-950/95 p-6 text-center">
          <ShieldAlert className="h-10 w-10 text-amber-400 mb-3" />
          <h3 className="text-base font-bold text-white mb-1">Sinal bloqueado (HTTP inseguro)</h3>
          <p className="text-xs text-zinc-400 max-w-md">
            Este canal está configurado com URL <code className="text-amber-300">http://</code>. Atualize para <code className="text-emerald-300">https://</code> no painel Admin para liberar a reprodução.
          </p>
        </div>
      ) : !channel.streamUrl ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center text-zinc-400">
          <Tv className="h-10 w-10 mb-2 opacity-50" />
          <p className="text-sm font-medium">URL de stream não configurada para este canal.</p>
        </div>
      ) : channel.streamType === "iframe" || (channel.streamType as string) === "embed" ? (
        <iframe
          key={`${channel.id}-${reloadNonce}`}
          src={channel.streamUrl}
          title={channel.name}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          onLoad={() => setStatus("live")}
          onError={() => {
            setStatus("error");
            setErrorDetail("O embed externo falhou ao carregar ou bloqueou incorporação.");
          }}
          className="absolute inset-0 h-full w-full border-0 bg-black"
        />
      ) : (
        <video
          key={`${channel.id}-${reloadNonce}`}
          ref={videoRef}
          src={channel.streamType === "mp4" ? channel.streamUrl : undefined}
          controls
          autoPlay
          playsInline
          onPlaying={() => setStatus("live")}
          onCanPlay={() => setStatus("live")}
          onError={() => {
            if (channel.streamType !== "hls") {
              setStatus("error");
              setErrorDetail("Sinal indisponível ou bloqueio de origem (CORS).");
            }
          }}
          className="absolute inset-0 h-full w-full object-contain bg-black"
        />
      )}

      {/* Overlay de carregamento explícito (sintonizando canal) */}
      {!isLocked && !mixedContent && Boolean(channel.streamUrl) && status === "connecting" && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-surface-base/90 p-6 text-center pointer-events-none">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-elevated border border-border text-primary">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <p className="font-display text-base font-extrabold text-foreground">
            Sintonizando {channel.name}...
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Buscando sinal ao vivo, aguarde um instante.
          </p>
        </div>
      )}

      {/* Overlay de erro com botão de reconexão */}
      {!isLocked && status === "error" && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-surface-base/95 p-6 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-elevated border border-rose-500/40 text-rose-400">
            <WifiOff className="h-6 w-6" />
          </div>
          <h3 className={`font-display font-extrabold text-foreground mb-1 ${compact ? "text-sm" : "text-base sm:text-lg"}`}>
            Não foi possível sintonizar o canal
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-md mb-5">
            {errorDetail || "O sinal deste canal está instável ou fora do ar no momento."}
            {retryCount > 0 ? ` (${retryCount} tentativas)` : ""}
          </p>
          <button
            type="button"
            onClick={handleReconnect}
            className="btn-physical min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground px-6 text-sm font-extrabold shadow-card hover:brightness-105 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" /> Tentar novamente
          </button>
        </div>
      )}

      {/* Modal de Transmissão e Espelhamento na TV */}
      <TvCastModal
        isOpen={isCastModalOpen}
        onClose={() => setIsCastModalOpen(false)}
        onTriggerCast={triggerCast}
        onTriggerScreenShare={triggerScreenShare}
        castState={castState}
        targetDeviceName={targetDeviceName}
        onDisconnect={disconnectCast}
        showTitle={displayChannelName}
        episodeTitle={channel.epgLabel || `Ao Vivo • ${channel.category}`}
      />
    </div>
  );
};

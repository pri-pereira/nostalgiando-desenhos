import React, { useEffect, useRef, useState, useCallback } from "react";
import { AlertTriangle, RotateCcw, WifiOff, ShieldAlert, Flag } from "lucide-react";

export type MediaPlaybackMode = "hls" | "direct" | "embed";

export function detectMediaMode(url?: string): MediaPlaybackMode {
  if (!url) return "embed";
  const lower = url.toLowerCase();
  if (lower.includes(".m3u8") || lower.includes("format=m3u8")) {
    return "hls";
  }
  if (
    /\.(mp4|webm|m4v|ogg)(\?.*)?$/i.test(lower) ||
    lower.includes("archive.org/download/") ||
    (lower.includes("archive.org/embed/") && /\.(mp4|webm|m4v)/i.test(lower))
  ) {
    return "direct";
  }
  return "embed";
}

export function isMixedContentUrl(url?: string): boolean {
  if (typeof window === "undefined" || !url) return false;
  return window.location.protocol === "https:" && url.trim().toLowerCase().startsWith("http://");
}

interface ResilientVideoPlayerProps {
  src: string;
  embedSrc?: string;
  title: string;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  maxRetries?: number;
  onLoadedMetadata?: React.ReactEventHandler<HTMLVideoElement>;
  onCanPlay?: React.ReactEventHandler<HTMLVideoElement>;
  onTimeUpdate?: React.ReactEventHandler<HTMLVideoElement>;
  onPause?: React.ReactEventHandler<HTMLVideoElement>;
  onSeeked?: React.ReactEventHandler<HTMLVideoElement>;
  onEnded?: React.ReactEventHandler<HTMLVideoElement>;
  onReportBrokenLink?: () => void;
}

export const ResilientVideoPlayer: React.FC<ResilientVideoPlayerProps> = ({
  src,
  embedSrc,
  title,
  videoRef: externalVideoRef,
  maxRetries = 3,
  onLoadedMetadata,
  onCanPlay,
  onTimeUpdate,
  onPause,
  onSeeked,
  onEnded,
  onReportBrokenLink,
}) => {
  const internalVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoElRef = externalVideoRef || internalVideoRef;
  const hlsRef = useRef<any>(null);

  const [retryCount, setRetryCount] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [errorState, setErrorState] = useState<{
    type: "mixed-content" | "network" | "media" | "embed";
    message: string;
  } | null>(null);

  const mode = detectMediaMode(src);
  const effectiveSrc = mode === "embed" ? embedSrc || src : src;
  const mixedContent = isMixedContentUrl(effectiveSrc);

  // Reset de erro quando a URL muda
  useEffect(() => {
    setErrorState(null);
    setRetryCount(0);
    setReloadNonce(0);
  }, [effectiveSrc]);

  // Inicialização de HLS.js (apenas no cliente)
  useEffect(() => {
    if (typeof window === "undefined" || mode !== "hls" || mixedContent || !effectiveSrc) {
      return;
    }

    const video = videoElRef.current;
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

    const setupHls = async () => {
      cleanup();

      // Safari / iOS suportam HLS nativamente
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = effectiveSrc;
        video.play().catch(() => {});
        return;
      }

      try {
        const HlsModule = await import("hls.js");
        const Hls = HlsModule.default;
        if (cancelled) return;

        if (!Hls.isSupported()) {
          setErrorState({
            type: "media",
            message: "Seu navegador não suporta reprodução de streams HLS (.m3u8).",
          });
          return;
        }

        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
        });
        hlsRef.current = hls;

        hls.loadSource(effectiveSrc);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!cancelled) {
            setErrorState(null);
            video.play().catch(() => {});
          }
        });

        hls.on(Hls.Events.ERROR, (_event: any, data: any) => {
          if (cancelled || !data?.fatal) return;

          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setRetryCount((prev) => {
              if (prev < maxRetries) {
                hls.startLoad();
                return prev + 1;
              }
              setErrorState({
                type: "network",
                message: "Falha de rede ou bloqueio de origem (CORS) ao carregar o stream.",
              });
              return prev;
            });
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            setRetryCount((prev) => {
              if (prev < maxRetries) {
                hls.recoverMediaError();
                return prev + 1;
              }
              setErrorState({
                type: "media",
                message: "Erro ao decodificar o vídeo. O stream pode estar corrompido ou fora do ar.",
              });
              return prev;
            });
          } else {
            cleanup();
            setErrorState({
              type: "network",
              message: "Não foi possível reproduzir este stream no momento.",
            });
          }
        });
      } catch {
        if (!cancelled) {
          setErrorState({
            type: "media",
            message: "Erro ao inicializar o motor de vídeo HLS.",
          });
        }
      }
    };

    setupHls();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [effectiveSrc, mode, mixedContent, maxRetries, reloadNonce, videoElRef]);

  const handleManualRetry = useCallback(() => {
    setErrorState(null);
    setRetryCount(0);
    setReloadNonce((n) => n + 1);
    if (videoElRef.current && mode === "direct") {
      videoElRef.current.load();
      videoElRef.current.play().catch(() => {});
    }
  }, [mode, videoElRef]);

  const handleVideoError = useCallback(() => {
    if (mode === "hls") return; // tratado pelo hls.js
    setRetryCount((prev) => {
      if (prev < maxRetries && videoElRef.current) {
        const next = prev + 1;
        setTimeout(() => {
          if (videoElRef.current) {
            videoElRef.current.load();
            videoElRef.current.play().catch(() => {});
          }
        }, 1200 * next);
        return next;
      }
      setErrorState({
        type: "network",
        message: "Não foi possível carregar o vídeo. O arquivo pode estar offline ou bloqueado por CORS.",
      });
      return prev;
    });
  }, [maxRetries, mode, videoElRef]);

  if (mixedContent) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/95 p-6 text-center z-20">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h3 className="text-base font-bold text-white mb-1">Conteúdo bloqueado (Mixed Content)</h3>
        <p className="text-xs text-zinc-400 max-w-md mb-4">
          Este link usa <code className="text-amber-300">http://</code> inseguro e foi bloqueado pelo navegador em uma página HTTPS.
        </p>
        {onReportBrokenLink && (
          <button
            type="button"
            onClick={onReportBrokenLink}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-black hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Flag className="h-3.5 w-3.5" /> Reportar link quebrado
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      {mode === "direct" || mode === "hls" ? (
        <video
          key={`${effectiveSrc}-${reloadNonce}`}
          ref={videoElRef}
          src={mode === "direct" ? effectiveSrc : undefined}
          controls
          autoPlay
          playsInline
          {...({
            "x-webkit-airplay": "allow",
            "webkit-playsinline": "true",
          } as any)}
          disableRemotePlayback={false}
          controlsList="nodownload"
          onLoadedMetadata={onLoadedMetadata}
          onCanPlay={(e) => {
            setErrorState(null);
            onCanPlay?.(e);
          }}
          onTimeUpdate={onTimeUpdate}
          onPause={onPause}
          onSeeked={onSeeked}
          onEnded={onEnded}
          onError={handleVideoError}
          className="absolute inset-0 h-full w-full object-contain bg-black"
        />
      ) : (
        <iframe
          key={`${effectiveSrc}-${reloadNonce}`}
          src={effectiveSrc}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; presentation; remote-playback; display-capture"
          allowFullScreen
          onError={() =>
            setErrorState({
              type: "embed",
              message: "O player externo falhou ao carregar ou bloqueou a incorporação.",
            })
          }
          className="absolute inset-0 h-full w-full border-0 bg-black"
        />
      )}

      {errorState && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-zinc-950/92 backdrop-blur-md p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
            {errorState.type === "network" ? <WifiOff className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
          </div>
          <h3 className="text-base font-bold text-white mb-1">Sinal interrompido</h3>
          <p className="text-xs text-zinc-400 max-w-md mb-5 leading-relaxed">{errorState.message}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleManualRetry}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-black hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Tentar novamente
            </button>
            {onReportBrokenLink && (
              <button
                type="button"
                onClick={onReportBrokenLink}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5 text-amber-400" /> Reportar link quebrado
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};

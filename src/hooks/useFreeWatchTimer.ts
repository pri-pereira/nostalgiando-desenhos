import { useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "@/lib/authContext";
import { FREE_LIMIT_SECONDS, updateFreeWatchSeconds } from "@/lib/users";

export function formatRemainingCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface UseFreeWatchTimerOptions {
  /** Indica se o player está efetivamente reproduzindo no momento */
  isPlaying: boolean;
  /** Callback acionado no instante em que os 30 minutos se esgotam */
  onLimitReached?: () => void;
}

export function useFreeWatchTimer({ isPlaying, onLimitReached }: UseFreeWatchTimerOptions) {
  const { user, profile, isAdmin, isVip, isLoading } = useAuth();

  const hasUnlimitedAccess = Boolean(isAdmin || isVip || profile?.plan === "lifetime");
  const requiresLogin = !isLoading && !user;
  const limitSeconds = profile?.freeLimitSeconds || FREE_LIMIT_SECONDS;
  const persistedUsed = profile?.freeWatchSecondsUsed ?? 0;

  const [secondsUsed, setSecondsUsed] = useState<number>(persistedUsed);
  const secondsUsedRef = useRef<number>(persistedUsed);
  const lastFlushedRef = useRef<number>(persistedUsed);
  const onLimitReachedRef = useRef(onLimitReached);
  onLimitReachedRef.current = onLimitReached;

  // Sincroniza com o valor persistido no Firestore (sempre mantém o maior valor para evitar regressão)
  useEffect(() => {
    if (persistedUsed > secondsUsedRef.current) {
      secondsUsedRef.current = persistedUsed;
      lastFlushedRef.current = persistedUsed;
      setSecondsUsed(persistedUsed);
    }
  }, [persistedUsed]);

  // Reset local apenas quando troca de usuário
  useEffect(() => {
    secondsUsedRef.current = persistedUsed;
    lastFlushedRef.current = persistedUsed;
    setSecondsUsed(persistedUsed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const flushToFirestore = useCallback(() => {
    if (!user?.uid || hasUnlimitedAccess) return;
    const current = secondsUsedRef.current;
    if (current > lastFlushedRef.current) {
      lastFlushedRef.current = current;
      updateFreeWatchSeconds(user.uid, current).catch(() => {});
    }
  }, [user?.uid, hasUnlimitedAccess]);

  const remainingSeconds = hasUnlimitedAccess
    ? Infinity
    : Math.max(0, limitSeconds - secondsUsed);

  const isLimitReached = Boolean(user && !hasUnlimitedAccess && remainingSeconds <= 0);

  // Cronômetro a cada 1 segundo enquanto o player está reproduzindo
  useEffect(() => {
    if (!user?.uid || hasUnlimitedAccess || !isPlaying || isLimitReached) {
      return;
    }

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;

      const next = Math.min(limitSeconds, secondsUsedRef.current + 1);
      secondsUsedRef.current = next;
      setSecondsUsed(next);

      // Persiste no Firestore a cada 45 segundos (escala +100 usuários) ou imediatamente ao atingir o limite
      if (next >= limitSeconds || next - lastFlushedRef.current >= 45) {
        lastFlushedRef.current = next;
        updateFreeWatchSeconds(user.uid, next).catch(() => {});
      }

      if (next >= limitSeconds) {
        onLimitReachedRef.current?.();
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      flushToFirestore();
    };
  }, [user?.uid, hasUnlimitedAccess, isPlaying, isLimitReached, limitSeconds, flushToFirestore]);

  // Salva ao sair da página / trocar de aba
  useEffect(() => {
    if (typeof window === "undefined" || !user?.uid || hasUnlimitedAccess) return;
    const handleVisibilityOrUnload = () => {
      flushToFirestore();
    };
    window.addEventListener("beforeunload", handleVisibilityOrUnload);
    document.addEventListener("visibilitychange", handleVisibilityOrUnload);
    return () => {
      window.removeEventListener("beforeunload", handleVisibilityOrUnload);
      document.removeEventListener("visibilitychange", handleVisibilityOrUnload);
    };
  }, [user?.uid, hasUnlimitedAccess, flushToFirestore]);

  return {
    requiresLogin,
    hasUnlimitedAccess,
    isLimitReached,
    secondsUsed,
    limitSeconds,
    remainingSeconds: hasUnlimitedAccess ? null : remainingSeconds,
    formattedRemaining: hasUnlimitedAccess ? null : formatRemainingCountdown(remainingSeconds),
    isAuthLoading: isLoading,
  };
}

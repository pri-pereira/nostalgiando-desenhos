import { useState } from "react";
import { Crown, Clock, Check, Sparkles, X } from "lucide-react";
import { PixCheckoutModal } from "./PixCheckoutModal";

interface FreeLimitModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onUnlocked?: () => void;
}

export function FreeLimitModal({ isOpen, onClose, onUnlocked }: FreeLimitModalProps) {
  const [isPixOpen, setIsPixOpen] = useState(false);

  if (!isOpen) return null;

  if (isPixOpen) {
    return (
      <PixCheckoutModal
        isOpen={true}
        onClose={() => setIsPixOpen(false)}
        onPaymentConfirmed={() => {
          setIsPixOpen(false);
          onUnlocked?.();
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl border border-amber-500/40 bg-zinc-950/95 p-6 sm:p-7 shadow-[0_25px_70px_rgba(0,0,0,0.9)] text-center">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-4 right-4 p-2 rounded-full border border-white/10 bg-white/5 text-muted-foreground hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
          <Clock className="h-7 w-7" />
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[11px] font-bold text-amber-300 mb-3">
          <Sparkles className="h-3 w-3" />
          <span>30 minutos grátis concluídos</span>
        </div>

        <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
          Continue assistindo sem limites para sempre
        </h3>

        <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
          Seu tempo de degustação gratuita de 30 minutos terminou. Desbloqueie o{" "}
          <strong className="text-amber-300">Plano Vitalício</strong> com um único pagamento no Pix e assista a todos os desenhos, filmes e canais ao vivo sem cronômetro.
        </p>

        <div className="my-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-left space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Plano Vitalício
            </span>
            <span className="text-2xl font-black text-amber-400">R$ 29,90</span>
          </div>
          <p className="text-[11px] text-emerald-400 font-bold">
            Pagamento único no Pix • Sem mensalidade
          </p>
          <div className="pt-2 space-y-1.5 text-xs text-zinc-200 border-t border-amber-500/20">
            <div className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Acesso ilimitado a todos os desenhos, filmes e canais ao vivo</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Liberação automática imediata após o Pix</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsPixOpen(true)}
          className="w-full h-13 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 text-zinc-950 font-black text-sm shadow-[0_0_25px_rgba(245,158,11,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
        >
          <Crown className="h-4 w-4" />
          <span>Assinar Vitalício no Pix — R$ 29,90</span>
        </button>
      </div>
    </div>
  );
}

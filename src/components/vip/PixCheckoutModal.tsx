import { useState, useEffect, useCallback } from "react";
import {
  X,
  Copy,
  Check,
  QrCode,
  ShieldCheck,
  Sparkles,
  Loader2,
  CheckCircle2,
  Crown,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/authContext";

interface PixCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPaymentConfirmed?: () => void;
}

function formatCpfMask(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function isValidCpf(value: string): boolean {
  const cpf = value.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  let rest = (sum * 10) % 11;
  if (rest === 10) rest = 0;
  if (rest !== parseInt(cpf.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  rest = (sum * 10) % 11;
  if (rest === 10) rest = 0;
  return rest === parseInt(cpf.charAt(10), 10);
}

export function PixCheckoutModal({ isOpen, onClose, onPaymentConfirmed }: PixCheckoutModalProps) {
  const { user, profile, isVip, refreshProfile } = useAuth();

  const [step, setStep] = useState<"cpf" | "pix" | "confirmed">("cpf");
  const [cpf, setCpf] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pixData, setPixData] = useState<{
    paymentId: string;
    qrCodeImage: string | null;
    pixCopyPaste: string;
    expirationDate: string | null;
  } | null>(null);

  // Resetar estado ao abrir/fechar
  useEffect(() => {
    if (!isOpen) {
      setStep("cpf");
      setErrorMsg(null);
      setLoading(false);
      setCopied(false);
      setPixData(null);
    }
  }, [isOpen]);

  // Detecção instantânea via listener do Firestore (useAuth)
  useEffect(() => {
    if (!isOpen) return;
    if (isVip && step === "pix") {
      setStep("confirmed");
      toast.success("Pagamento confirmado! Seu Plano Vitalício foi ativado.");
      onPaymentConfirmed?.();
    }
  }, [isOpen, isVip, step, onPaymentConfirmed]);

  // Polling leve em /api/payment-status enquanto aguarda confirmação
  useEffect(() => {
    if (!isOpen || step !== "pix" || !pixData?.paymentId || !user) return;

    let cancelled = false;

    const checkStatus = async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(
          `/api/payment-status?paymentId=${encodeURIComponent(pixData.paymentId)}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && (data.status === "PAID" || data.isLifetime)) {
          await refreshProfile();
          setStep("confirmed");
          toast.success("Pagamento confirmado! Seu Plano Vitalício foi ativado.");
          onPaymentConfirmed?.();
        }
      } catch {
        // Silencioso: o listener do Firestore continua ativo como principal
      }
    };

    const interval = setInterval(checkStatus, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, step, pixData?.paymentId, user, refreshProfile, onPaymentConfirmed]);

  const handleGeneratePix = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) return;

      setErrorMsg(null);

      if (!isValidCpf(cpf)) {
        setErrorMsg("Digite um CPF válido (11 dígitos) para gerar a cobrança Pix.");
        return;
      }

      setLoading(true);
      try {
        const idToken = await user.getIdToken();
        const response = await fetch("/api/checkout-pix", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            cpfCnpj: cpf.replace(/\D/g, ""),
            name: profile?.name || user.displayName || user.email?.split("@")[0] || "Assinante",
          }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.error || "Não foi possível gerar o Pix. Tente novamente.");
        }

        setPixData({
          paymentId: data.paymentId,
          qrCodeImage: data.qrCodeImage || null,
          pixCopyPaste: data.pixCopyPaste || "",
          expirationDate: data.expirationDate || null,
        });
        setStep("pix");
      } catch (err: any) {
        setErrorMsg(err?.message || "Erro ao conectar com o gateway de pagamento.");
      } finally {
        setLoading(false);
      }
    },
    [cpf, profile?.name, user]
  );

  const handleCopy = async () => {
    if (!pixData?.pixCopyPaste) return;
    try {
      await navigator.clipboard.writeText(pixData.pixCopyPaste);
      setCopied(true);
      toast.success("Código Pix copiado!");
      setTimeout(() => setCopied(false), 3000);
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-3xl border border-white/15 bg-zinc-950/95 backdrop-blur-2xl p-6 sm:p-7 shadow-[0_25px_60px_rgba(0,0,0,0.8)] max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar modal"
          className="absolute top-5 right-5 p-2 rounded-full border border-white/10 bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-all cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Cabeçalho */}
        <div className="text-center mb-5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-300 text-xs font-bold mb-3">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Pagamento Único via Pix</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-extrabold text-foreground">
            Plano Vitalício Nostalgiando
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Valor único:{" "}
            <span className="text-amber-400 font-black text-base">R$ 29,90</span> • Acesso ilimitado para sempre
          </p>
        </div>

        {/* PASSO 1: CPF */}
        {step === "cpf" && (
          <form onSubmit={handleGeneratePix} className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-muted-foreground leading-relaxed">
              Informe seu CPF para emissão da cobrança Pix oficial via Asaas. Seus dados são usados apenas para validação do pagamento.
            </div>

            <div>
              <label
                htmlFor="checkout-cpf"
                className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5"
              >
                CPF do titular
              </label>
              <input
                id="checkout-cpf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="000.000.000-00"
                value={cpf}
                onChange={(e) => {
                  setCpf(formatCpfMask(e.target.value));
                  if (errorMsg) setErrorMsg(null);
                }}
                disabled={loading}
                className="w-full h-12 rounded-xl border border-white/15 bg-secondary/40 px-4 text-sm font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-amber-500"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || cpf.replace(/\D/g, "").length < 11}
              className="w-full h-13 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 text-zinc-950 font-black text-sm shadow-[0_0_25px_rgba(245,158,11,0.35)] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Gerando QR Code Pix...</span>
                </>
              ) : (
                <>
                  <QrCode className="h-4 w-4" />
                  <span>Gerar QR Code Pix — R$ 29,90</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* PASSO 2: QR CODE + COPIA E COLA + AGUARDANDO */}
        {step === "pix" && pixData && (
          <div className="space-y-5">
            <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-white/5 border border-white/10">
              <div className="p-3 bg-white rounded-2xl shadow-xl border border-white/20">
                {pixData.qrCodeImage ? (
                  <img
                    src={pixData.qrCodeImage}
                    alt="QR Code Pix"
                    className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                  />
                ) : (
                  <div className="w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center text-zinc-900">
                    <QrCode className="h-16 w-16" />
                  </div>
                )}
              </div>

              <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-500/15 border border-amber-500/30 px-3.5 py-1.5 text-xs font-bold text-amber-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Aguardando pagamento...</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">
                Código Pix Copia e Cola
              </label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={pixData.pixCopyPaste}
                  className="flex-1 h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-xs text-muted-foreground font-mono truncate focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`h-12 px-4 rounded-xl flex items-center gap-1.5 text-xs font-extrabold transition-all cursor-pointer shrink-0 ${
                    copied
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-500 text-zinc-950 hover:bg-amber-400 active:scale-95 shadow-md"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar código Pix</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-secondary/30 p-3.5 border border-white/5 text-xs text-muted-foreground space-y-1.5">
              <p className="font-bold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Liberação automática
              </p>
              <p className="text-muted-foreground/90">
                Pague pelo app do seu banco usando o QR Code ou o código Copia e Cola. Assim que o Pix for confirmado, seu acesso Vitalício é liberado automaticamente nesta tela.
              </p>
            </div>
          </div>
        )}

        {/* PASSO 3: CONFIRMADO */}
        {step === "confirmed" && (
          <div className="py-6 text-center space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div>
              <h4 className="text-xl font-black text-white">Plano Vitalício Ativado!</h4>
              <p className="text-sm text-muted-foreground mt-1">
                Seu pagamento foi confirmado com sucesso. Você agora tem acesso ilimitado e permanente a todo o catálogo e canais ao vivo.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-12 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-black text-sm hover:brightness-110 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Crown className="h-4 w-4" />
              <span>Continuar Assistindo Agora</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

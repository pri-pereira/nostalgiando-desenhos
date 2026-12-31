import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Crown,
  Check,
  Sparkles,
  Flame,
  HelpCircle,
  Clock,
  Infinity as InfinityIcon,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { useAuth } from "@/lib/authContext";
import { PixCheckoutModal } from "@/components/vip/PixCheckoutModal";

export const Route = createFileRoute("/vip")({
  component: VipPage,
  head: () => ({
    meta: [
      { title: "Planos | Nostalgiando Desenhos" },
      {
        name: "description",
        content:
          "Teste grátis por 30 minutos com login ou garanta o Plano Vitalício por R$ 29,90 pagamento único no Pix com acesso ilimitado para sempre.",
      },
    ],
  }),
});

export function VipPage() {
  const { user, isVip, isAdmin, profile } = useAuth();
  const navigate = useNavigate();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const hasLifetime = isAdmin || isVip || profile?.plan === "lifetime";

  const handleSubscribeLifetime = () => {
    if (!user) {
      navigate({ to: "/login", search: { redirect: "/vip" } as any });
      return;
    }
    if (hasLifetime) return;
    setIsModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary/30">
      <SiteHeader />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 w-full">
        {/* Banner para quem já tem acesso Vitalício ou Admin */}
        {hasLifetime && (
          <div className="mb-10 rounded-3xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-amber-600/10 to-orange-500/15 p-6 backdrop-blur-xl shadow-[0_0_40px_rgba(245,158,11,0.15)] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-2xl bg-amber-500 text-zinc-950 grid place-items-center shrink-0 shadow-lg font-black">
                <Crown className="h-7 w-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-bold text-foreground">
                    {isAdmin ? "Acesso Admin Master Liberado" : "Você já possui o Plano Vitalício!"}
                  </h3>
                  <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300 border border-amber-500/30">
                    {isAdmin ? "Admin Master" : "Vitalício (R$ 29,90)"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Acesso ilimitado e permanente a todos os desenhos, filmes e canais ao vivo sem cronômetro.
                </p>
              </div>
            </div>

            <Link
              to="/"
              className="h-11 px-5 rounded-xl bg-amber-500 text-zinc-950 font-bold text-xs sm:text-sm hover:brightness-110 active:scale-95 transition-all flex items-center gap-2 shrink-0 shadow-md"
            >
              <Sparkles className="h-4 w-4" />
              <span>Explorar Catálogo</span>
            </Link>
          </div>
        )}

        {/* Hero Section */}
        <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-300 text-xs sm:text-sm font-bold mb-4 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
            <Crown className="h-4 w-4" />
            <span>Simples, Transparente e Sem Mensalidade</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground leading-tight">
            Assista aos clássicos da sua infância{" "}
            <span className="bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 bg-clip-text text-transparent">
              para sempre
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-lg text-muted-foreground leading-relaxed">
            Teste gratuitamente por 30 minutos com sua conta ou desbloqueie o acesso vitalício com um único pagamento no Pix.
          </p>
        </div>

        {/* Grid com exatamente 2 Planos (Lei de Hick + Efeito Von Restorff) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch mb-16">
          {/* 1. Plano Free (30 min com login) */}
          <div className="rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-xl p-6 sm:p-8 flex flex-col justify-between hover:border-white/20 transition-all">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Degustação
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  Exige login
                </span>
              </div>

              <h2 className="text-2xl font-bold text-foreground">Plano Free</h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 mb-6">
                30 minutos grátis com login para testar qualquer desenho, filme ou canal ao vivo.
              </p>

              <div className="mb-6">
                <div className="text-4xl font-extrabold text-foreground">R$ 0</div>
                <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  <span>30 minutos (1800 segundos) de reprodução</span>
                </div>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-muted-foreground border-t border-white/10 pt-5">
                <div className="flex items-center gap-2.5 text-foreground font-medium">
                  <Check className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>Teste qualquer desenho, filme ou canal ao vivo</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-medium">
                  <Check className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>Cronômetro discreto exibindo seu tempo restante</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-medium">
                  <Check className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>Lista de favoritos e histórico sincronizados</span>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-white/5">
              <Link
                to={user ? "/" : "/login"}
                className="w-full h-13 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-foreground font-bold text-sm flex items-center justify-center transition-all"
              >
                {user ? "Continuar no Plano Free" : "Criar Conta Grátis (30 min)"}
              </Link>
            </div>
          </div>

          {/* 2. Plano Vitalício (R$ 29,90 — pagamento único no Pix) */}
          <div className="rounded-3xl border-2 border-amber-500/70 bg-gradient-to-b from-amber-500/15 via-zinc-900/90 to-zinc-950 backdrop-blur-2xl p-6 sm:p-8 flex flex-col justify-between shadow-[0_0_45px_rgba(245,158,11,0.22)] relative">
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
              <span className="rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-zinc-950 shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                <Flame className="h-3.5 w-3.5" />
                <span>Pagamento Único • Sem Mensalidade</span>
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3 mt-1">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Acesso Definitivo
                </span>
                <span className="rounded-full bg-amber-500/25 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 flex items-center gap-1">
                  <InfinityIcon className="h-3.5 w-3.5" />
                  Vitalício
                </span>
              </div>

              <h2 className="text-2xl font-bold text-foreground">Plano Vitalício</h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 mb-6">
                Pague uma única vez no Pix e tenha acesso ilimitado para sempre a todo o acervo.
              </p>

              <div className="mb-6">
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl sm:text-5xl font-black text-amber-400">R$ 29,90</span>
                  <span className="text-xs text-muted-foreground font-semibold">pagamento único</span>
                </div>
                <div className="text-xs font-bold text-emerald-400 mt-1">
                  Sem renovação automática • Liberação imediata no Pix
                </div>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-muted-foreground border-t border-amber-500/20 pt-5">
                <div className="flex items-center gap-2.5 text-foreground font-semibold">
                  <Check className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Acesso ilimitado para sempre (sem cronômetro)</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-semibold">
                  <Check className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Todos os desenhos, filmes e canais ao vivo 24h</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-semibold">
                  <Check className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Selo Vitalício no perfil e prioridade nos pedidos</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-semibold">
                  <Check className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Acesso garantido a todos os novos títulos adicionados</span>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-amber-500/20">
              <button
                type="button"
                onClick={handleSubscribeLifetime}
                disabled={hasLifetime}
                className="w-full h-13 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 text-zinc-950 font-black text-sm shadow-[0_0_25px_rgba(245,158,11,0.45)] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <Crown className="h-4 w-4 text-zinc-950" />
                <span>
                  {hasLifetime ? "Plano Vitalício Já Ativo" : "Assinar Vitalício no Pix"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* FAQ */}
        <div className="max-w-3xl mx-auto rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-xl p-6 sm:p-8 space-y-6">
          <div className="text-center mb-4">
            <h3 className="text-xl font-bold text-foreground flex items-center justify-center gap-2">
              <HelpCircle className="h-5 w-5 text-amber-400" />
              <span>Dúvidas Frequentes</span>
            </h3>
          </div>

          <div className="space-y-4 text-xs sm:text-sm">
            <div className="p-4 rounded-2xl bg-white/5 border border-white/5">
              <h4 className="font-bold text-foreground mb-1">Como funciona a liberação após o Pix?</h4>
              <p className="text-muted-foreground leading-relaxed">
                Assim que você conclui o Pix no app do seu banco, a confirmação é processada automaticamente e seu acesso Vitalício é liberado na hora, sem precisar recarregar a página.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/5 border border-white/5">
              <h4 className="font-bold text-foreground mb-1">É realmente pagamento único?</h4>
              <p className="text-muted-foreground leading-relaxed">
                Sim! Você paga R$ 29,90 uma única vez via Pix e sua conta fica liberada permanentemente, sem nenhuma cobrança recorrente.
              </p>
            </div>
          </div>
        </div>
      </main>

      <PixCheckoutModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}

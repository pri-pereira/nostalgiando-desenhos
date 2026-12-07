import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard,
  Plus,
  Trash2,
  Edit3,
  Save,
  X,
  Search,
  Tv,
  Film,
  Clock,
  TrendingUp,
  FolderOpen,
  ArrowLeft,
  LogOut,
  ChevronDown,
  AlertTriangle,
  Check,
  Sparkles,
  History,
  Eye,
  ExternalLink,
  Settings,
  BarChart3,
  Grid3X3,
  Layers,
  Filter,
  Menu,
  Download,
  Upload,
  Cloud,
  RefreshCw,
  Lock,
  Mail,
  EyeOff,
  User,
  ShieldCheck,
  Loader2,
  Users,
  KeyRound,
  ShieldAlert,
  UserCheck,
  QrCode,
  Smartphone,
  Copy,
  Phone,
  BadgeCheck,
  XCircle,
  CreditCard,
  Hourglass,
  Crown,
  MessageSquare,
} from "lucide-react";
import { useAuth } from "@/lib/authContext";
import {
  CATEGORIES,
  saveCategories,
  type Show,
  type CategoryId,
  type ShowStorageResult,
  getAllShows,
  getCachedShows,
  saveShowToStorage,
  updateShowInStorage,
  deleteShowFromStorage,
  exportCatalog,
  importCatalog,
  syncAllShowsToCloud,
  resetCatalogToDefault,
} from "@/data/shows";
import {
  getAllUsers,
  deleteUserProfile,
  toggleUserStatus,
  ensureUserProfile,
  updateUserPaymentStatus,
  activateUserVip,
  revokeUserVip,
  type UserProfile,
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  isAdminEmail,
} from "@/lib/users";
import { toast } from "sonner";
import { generateTotpSecret, generateOtpAuthUri, getQrCodeImageUrl } from "@/lib/totp";
import { db, collection, getDocs, updateDoc, deleteDoc, doc } from "@/lib/firebase";
import {
  normalizeTitle,
  normalizeYear,
  normalizeShow,
  normalizeCatalogList,
} from "@/lib/normalizeCatalog";
import { isFragilePoster } from "@/lib/tmdb";
import { TmdbSearchModal } from "@/components/admin/TmdbSearchModal";
import { EpisodesBatchManager } from "@/components/admin/EpisodesBatchManager";
import { TmdbBatchSyncTab } from "@/components/admin/TmdbBatchSyncTab";
import { AdminBentoGrid } from "@/components/admin/AdminBentoGrid";
import { AdminRequestsTab } from "@/components/admin/AdminRequestsTab";
import { AdminLiveChannelsTab } from "@/components/admin/AdminLiveChannelsTab";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel Admin — Nostalgiando Desenhos" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

// Tabs do painel
type AdminTab =
  | "dashboard"
  | "titulos"
  | "adicionar"
  | "categorias"
  | "usuarios"
  | "pedidos"
  | "ao-vivo"
  | "manutencao"
  | "tmdb";

function AdminPage() {
  const { user, isAdmin, is2FAVerified, is2FAEnabled, isLoading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // Zero Trust: se o usuário já estiver autenticado no Firebase mas NÃO for administrador,
    // ejeta imediatamente para a página inicial sem renderizar o layout administrativo
    if (!isLoading && user && !isAdmin) {
      toast.error("Acesso restrito. Sua conta não possui permissões de administrador.");
      navigate({ to: "/" });
    }
  }, [user, isAdmin, isLoading, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Verificando sessão de administrador...</p>
      </div>
    );
  }

  // Usuário comum autenticado aguarda o redirecionamento
  if (user && !isAdmin) {
    return null;
  }

  // Se não estiver autenticado ou se (2FA estiver ativo e ainda não tiver sido validado), exibe o Gate
  if (!user || !isAdmin || (is2FAEnabled && !is2FAVerified)) {
    return <AdminAccessGate />;
  }

  return <AdminDashboard />;
}

// ============================================================================
// TELA DE ACESSO (GATE - LOGIN FIREBASE AUTH + 2FA COM QR CODE / GOOGLE AUTH)
// ============================================================================
function AdminAccessGate() {
  const {
    user,
    isAdmin,
    is2FAVerified,
    is2FAEnabled,
    isTotpConfigured,
    login,
    verify2FA,
    confirmTotpSetup,
    logout,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 2FA Pin / Token State
  const [pin, setPin] = useState("");
  const [setupSecret, setSetupSecret] = useState<string>("");
  const [copied, setCopied] = useState(false);

  // Se o usuário já está logado no Firebase como admin, mas falta o segundo fator (apenas se 2FA estiver ativado):
  const isPending2FA = is2FAEnabled && isAdmin && !is2FAVerified;

  // Gera chave secreta Base32 apenas na primeira vez se ainda não tiver TOTP configurado
  useEffect(() => {
    if (isPending2FA && !isTotpConfigured && !setupSecret) {
      setSetupSecret(generateTotpSecret());
    }
  }, [isPending2FA, isTotpConfigured, setupSecret]);

  const otpAuthUri = useMemo(() => {
    if (!setupSecret) return "";
    return generateOtpAuthUri(user?.email || "admin@nostalgiando.com", setupSecret, "Nostalgiando");
  }, [setupSecret, user?.email]);

  const qrImageUrl = useMemo(() => {
    if (!otpAuthUri) return "";
    return getQrCodeImageUrl(otpAuthUri);
  }, [otpAuthUri]);

  const handleCopySecret = () => {
    if (setupSecret && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(setupSecret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Por favor, preencha o e-mail e a senha.");
      return;
    }

    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      console.error("Erro no login admin:", err);
      const code = err?.code || "";
      if (
        code === "auth/user-not-found" ||
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential"
      ) {
        setError("E-mail ou senha incorretos.");
      } else if (code === "auth/invalid-email") {
        setError("Formato de e-mail inválido.");
      } else if (code === "auth/too-many-requests") {
        setError("Muitas tentativas. Aguarde alguns instantes e tente novamente.");
      } else {
        setError(err?.message || "Falha na conexão com o Firebase.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Submissão do Setup Inicial de 2FA (QR Code)
  const handleSetupConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (pin.trim().length !== 6) {
      setError("Digite o código de 6 dígitos exibido no seu aplicativo.");
      return;
    }

    setLoading(true);
    try {
      const ok = await confirmTotpSetup(setupSecret, pin.trim());
      if (!ok) {
        setError("Código incorreto. Verifique o relógio do seu celular e tente o código atual do app.");
        setPin("");
      }
    } catch (err: any) {
      setError(err?.message || "Erro ao ativar 2FA.");
    } finally {
      setLoading(false);
    }
  };

  // Submissão da Validação de Acesso Diário (Google Authenticator)
  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (pin.trim().length !== 6) {
      setError("Digite o código de 6 dígitos gerado no aplicativo.");
      return;
    }

    setLoading(true);
    try {
      const ok = await verify2FA(pin.trim());
      if (!ok) {
        setError("Código incorreto ou expirado. Olhe o código atualizado no seu celular.");
        setPin("");
      }
    } catch (err: any) {
      setError(err?.message || "Erro ao validar 2FA.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/3 w-80 h-80 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/3 w-80 h-80 bg-red-500/5 rounded-full blur-3xl" />
      </div>

      <div className={`w-full ${isPending2FA && !isTotpConfigured ? "max-w-lg" : "max-w-md"} relative z-10 transition-all duration-300`}>
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors text-base font-medium mb-6"
        >
          <ArrowLeft className="h-5 w-5" />
          Voltar para o Início
        </Link>

        <div className="rounded-3xl border border-white/10 bg-card/90 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.8)]">
          {/* SEGUNDO FATOR DE AUTENTICAÇÃO (2FA) */}
          {isPending2FA ? (
            !isTotpConfigured ? (
              /* CENÁRIO 1: CONFIGURAÇÃO INICIAL VIA QR CODE */
              <div>
                <div className="text-center mb-5">
                  <span className="inline-grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white shadow-[0_0_25px_rgba(147,51,234,0.4)] mb-3 animate-pulse">
                    <QrCode className="h-8 w-8" />
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
                    Configurar 2FA no Celular
                  </h1>
                  <p className="text-xs text-muted-foreground mt-1">
                    Conectando com Google Authenticator, Authy ou Microsoft Authenticator
                  </p>
                </div>

                <div className="bg-secondary/30 rounded-2xl p-4 border border-white/5 space-y-4 mb-5 text-sm">
                  <div className="flex items-start gap-3">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/20 text-primary font-bold text-xs shrink-0">
                      1
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Abra o aplicativo <strong>Google Authenticator</strong> no seu celular e toque no botão <strong>+</strong> (Adicionar).
                    </p>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/20 text-primary font-bold text-xs shrink-0">
                      2
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Escolha <strong>"Ler código QR"</strong> e aponte a câmera para a imagem abaixo:
                    </p>
                  </div>

                  {/* Imagem do QR Code */}
                  <div className="flex justify-center py-2">
                    <div className="bg-white p-3 rounded-2xl shadow-xl inline-block border-2 border-primary/40">
                      {qrImageUrl ? (
                        <img
                          src={qrImageUrl}
                          alt="QR Code de Configuração 2FA"
                          className="w-44 h-44 object-contain rounded-lg"
                        />
                      ) : (
                        <div className="w-44 h-44 flex items-center justify-center text-xs text-muted-foreground">
                          Gerando QR Code...
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Chave Manual caso não queira escanear */}
                  <div className="pt-1">
                    <p className="text-[11px] text-muted-foreground text-center mb-1">
                      Ou digite esta chave manualmente no app:
                    </p>
                    <div className="flex items-center justify-between gap-2 bg-background/80 rounded-xl px-3 py-2 border border-white/5">
                      <code className="text-xs font-mono text-orange-400 font-bold tracking-wider truncate">
                        {setupSecret || "..."}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopySecret}
                        className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title="Copiar Chave"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{copied ? "Copiado!" : "Copiar"}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Formulário de Validação do Primeiro Código */}
                <form onSubmit={handleSetupConfirm} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider text-center">
                      Digite o código de 6 dígitos gerado no app para ativar:
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="000000"
                      className="w-full h-14 rounded-2xl border border-white/10 bg-secondary/40 px-4 text-center text-3xl font-bold tracking-[0.35em] text-foreground placeholder:text-muted-foreground/30 focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      autoFocus
                    />
                  </div>

                  {error && (
                    <div className="rounded-xl bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm font-semibold text-destructive text-center animate-in fade-in duration-200">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-13 rounded-2xl bg-gradient-to-r from-purple-500 to-indigo-600 text-white font-bold text-base shadow-[0_0_20px_rgba(147,51,234,0.3)] transition-all hover:shadow-[0_0_30px_rgba(147,51,234,0.5)] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Ativando 2FA...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-5 w-5" />
                        <span>Confirmar e Ativar 2FA</span>
                      </>
                    )}
                  </button>

                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => logout()}
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors underline cursor-pointer"
                    >
                      Cancelar / Trocar de conta
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              /* CENÁRIO 2: ACESSO DIÁRIO COM CÓDIGO DO GOOGLE AUTHENTICATOR */
              <div>
                <div className="text-center mb-6">
                  <span className="inline-grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-[0_0_25px_rgba(245,158,11,0.4)] mb-4 animate-bounce">
                    <Smartphone className="h-8 w-8" />
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
                    Código de 2 Fatores (2FA)
                  </h1>
                  <p className="text-xs text-emerald-400 font-semibold mt-1">
                    ✓ Conta: {user?.email}
                  </p>
                  <p className="text-sm text-muted-foreground mt-2">
                    Abra o <strong>Google Authenticator</strong> no seu celular e digite o código de 6 dígitos:
                  </p>
                </div>

                <form onSubmit={handleVerify2FA} className="space-y-4">
                  <div>
                    <input
                      type="text"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="000000"
                      className="w-full h-14 rounded-2xl border border-white/10 bg-secondary/40 px-4 text-center text-3xl font-bold tracking-[0.35em] text-foreground placeholder:text-muted-foreground/30 focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      autoFocus
                    />
                    <p className="text-[11px] text-muted-foreground text-center mt-1.5">
                      O código no aplicativo muda a cada 30 segundos
                    </p>
                  </div>

                  {error && (
                    <div className="rounded-xl bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm font-semibold text-destructive text-center animate-in fade-in duration-200">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-13 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-bold text-base shadow-[0_0_20px_rgba(245,158,11,0.3)] transition-all hover:shadow-[0_0_30px_rgba(245,158,11,0.5)] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Validando código...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-5 w-5" />
                        <span>Validar e Entrar</span>
                      </>
                    )}
                  </button>

                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => logout()}
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors underline cursor-pointer"
                    >
                      Entrar com outra conta
                    </button>
                  </div>
                </form>
              </div>
            )
          ) : (
            /* ETAPA 1: LOGIN COM EMAIL E SENHA */
            <div>
              <div className="text-center mb-6">
                <span className="inline-grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-red-500 to-orange-600 text-white shadow-[0_0_25px_rgba(239,68,68,0.4)] mb-4">
                  <ShieldCheck className="h-8 w-8" />
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
                  Painel Admin
                </h1>
                <p className="text-base text-muted-foreground mt-2">
                  Acesse com sua conta de administrador
                </p>
              </div>

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">
                    E-mail de Administrador
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@nostalgiando.com"
                      required
                      className="w-full h-13 rounded-2xl border border-white/10 bg-secondary/40 pl-12 pr-4 text-base text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">
                    Senha
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full h-13 rounded-2xl border border-white/10 bg-secondary/40 pl-12 pr-12 text-base text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm font-semibold text-destructive text-center animate-in fade-in duration-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-13 rounded-2xl bg-gradient-to-r from-red-500 to-orange-600 text-white font-bold text-base shadow-[0_0_20px_rgba(239,68,68,0.3)] transition-all hover:shadow-[0_0_30px_rgba(239,68,68,0.5)] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Verificando credenciais...</span>
                    </>
                  ) : is2FAEnabled ? (
                    <span>Avançar para Etapa 2 (2FA)</span>
                  ) : (
                    <span>Entrar no Painel Administrativo</span>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// DASHBOARD PRINCIPAL
// ============================================================================
function AdminDashboard() {
  const { logoutAdmin, user, is2FAEnabled } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AdminTab>("dashboard");
  const [shows, setShows] = useState<Show[]>(() => getCachedShows());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("todos");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Lista de Usuários do Firestore
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Alertas de Links Quebrados Pendentes
  const [brokenLinksCount, setBrokenLinksCount] = useState(0);

  // Slug selecionado para edição rápida quando acionado por reporte
  const [targetEditingSlug, setTargetEditingSlug] = useState<string | null>(null);

  useEffect(() => {
    loadAllShows();
    loadUsers();
    loadBrokenLinksCount();

    const handleCatalogUpdate = (e: any) => {
      if (e?.detail && Array.isArray(e.detail)) {
        setShows(e.detail);
      } else {
        setShows(getCachedShows());
      }
    };

    window.addEventListener("catalog_updated", handleCatalogUpdate);
    window.addEventListener("storage", handleCatalogUpdate);
    return () => {
      window.removeEventListener("catalog_updated", handleCatalogUpdate);
      window.removeEventListener("storage", handleCatalogUpdate);
    };
  }, []);

  const loadBrokenLinksCount = async () => {
    if (!db) return;
    try {
      const snap = await getDocs(collection(db, "broken_links"));
      setBrokenLinksCount(snap.docs.length);
    } catch (err) {
      console.warn("Aviso ao carregar contagem de broken links:", err);
    }
  };

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      if (user && user.email) {
        await ensureUserProfile(user.uid, user.email).catch(() => {});
      }
      const u = await getAllUsers();
      setUsersList(u);
    } catch (err) {
      console.warn("Aviso ao carregar usuários:", err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const loadAllShows = async () => {
    try {
      const data = await getAllShows();
      if (data && data.length > 0) {
        setShows(data);
      }
    } catch (e) {
      console.warn("Aviso ao carregar shows:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddShow = async (newShow: Show): Promise<ShowStorageResult> => {
    const result = await saveShowToStorage(newShow);
    if (result.success) {
      setShows(result.shows);
    }
    return result;
  };

  const handleUpdateShow = async (slug: string, data: Partial<Show>): Promise<ShowStorageResult> => {
    const result = await updateShowInStorage(slug, data);
    if (result.success) {
      setShows(result.shows);
    }
    return result;
  };

  const handleDeleteShow = async (slug: string): Promise<ShowStorageResult> => {
    const result = await deleteShowFromStorage(slug);
    if (result.success) {
      setShows(result.shows);
    }
    return result;
  };

  const handleResetCatalog = () => {
    if (
      window.confirm(
        "Deseja realmente restaurar todos os títulos padrão de fábrica? Modificações personalizadas serão restauradas para os clássicos originais."
      )
    ) {
      const reset = resetCatalogToDefault();
      setShows(reset);
    }
  };

  const filteredShows = useMemo(() => {
    return shows.filter((s) => {
      const matchesQuery =
        !searchQuery ||
        (s?.title || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s?.slug || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s?.archiveId && s.archiveId.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s?.year && s.year.includes(searchQuery));

      const matchesCategory =
        selectedCategoryFilter === "todos" || s.category === selectedCategoryFilter;

      return matchesQuery && matchesCategory;
    });
  }, [shows, searchQuery, selectedCategoryFilter]);

  const menuItems: { id: AdminTab; icon: any; label: string }[] = [
    { id: "dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { id: "titulos", icon: Film, label: "Todos os Títulos" },
    { id: "pedidos", icon: MessageSquare, label: "Pedidos Comunidade" },
    { id: "ao-vivo", icon: Tv, label: "Canais ao Vivo" },
    { id: "tmdb", icon: Sparkles, label: "Sincronizador TMDB" },
    { id: "manutencao", icon: ShieldAlert, label: "Links Quebrados" },
    { id: "usuarios", icon: Users, label: "Usuários & VIP" },
    { id: "adicionar", icon: Plus, label: "Adicionar Novo" },
    { id: "categorias", icon: FolderOpen, label: "Categorias" },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Overlay mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/75 z-40 lg:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ================================================================
          SIDEBAR RESPONSIVA
          ================================================================ */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-card border-r border-border flex flex-col transition-transform duration-300 shadow-2xl lg:shadow-none lg:relative lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Sidebar Header */}
        <div className="p-5 border-b border-border/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-red-500 to-orange-600 text-white shadow-md">
              <Settings className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-foreground truncate">
                Painel Admin
              </h2>
              <div className="flex items-center gap-1.5">
                <p className="text-xs text-primary font-bold tracking-wider uppercase">
                  Nostalgiando
                </p>
                {is2FAEnabled ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 text-[10px] font-bold tracking-tight border border-emerald-500/20">
                    2FA Ativo
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 text-[10px] font-bold tracking-tight border border-amber-500/20"
                    title="2FA pausado temporariamente para facilitar o cadastro de títulos"
                  >
                    2FA Pausado
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden grid h-9 w-9 place-items-center rounded-xl bg-secondary text-muted-foreground hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-4 py-3.5 rounded-2xl text-base font-semibold transition-all ${
                  isActive
                    ? "bg-primary/20 text-primary border border-primary/30 shadow-sm"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <Icon className="h-5 w-5 shrink-0" />
                  <span>{item.label}</span>
                </div>
                {item.id === "titulos" && (
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-foreground">
                    {shows.length}
                  </span>
                )}
                {item.id === "manutencao" && brokenLinksCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 text-xs font-bold animate-pulse">
                    {brokenLinksCount}
                  </span>
                )}
                {item.id === "usuarios" && (
                  <span className="rounded-full bg-primary/20 text-primary border border-primary/30 px-2.5 py-0.5 text-xs font-bold">
                    {usersList.filter((u) => u.status === "ativo").length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-border/60 space-y-2">
          {user?.email && (
            <div className="px-3.5 py-2.5 rounded-xl bg-secondary/50 border border-white/5 flex items-center gap-2.5 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate font-medium">{user.email}</span>
            </div>
          )}
          <Link
            to="/"
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-all border border-transparent"
          >
            <Eye className="h-4 w-4" />
            Ver Catálogo na Home
          </Link>
          <button
            onClick={() => {
              logoutAdmin();
              navigate({ to: "/" });
            }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-destructive hover:bg-destructive/10 transition-all border border-transparent cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sair do Admin
          </button>
        </div>
      </aside>

      {/* ================================================================
          CONTEÚDO PRINCIPAL
          ================================================================ */}
      <div className="flex-1 min-w-0">
        {/* Top Bar Mobile & Desktop */}
        <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-xl border-b border-border/60 px-4 sm:px-6 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden grid h-11 w-11 place-items-center rounded-xl border border-border bg-secondary/50 text-foreground hover:bg-secondary transition-colors"
                aria-label="Menu"
              >
                <Menu className="h-6 w-6" />
              </button>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-foreground">
                  {menuItems.find((m) => m.id === activeTab)?.label}
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {shows.length} títulos cadastrados no total
                </p>
              </div>
            </div>

            {/* Ações do Topo */}
            <div className="flex items-center gap-2">
              {user?.email && (
                <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary/60 border border-white/5 text-xs text-muted-foreground">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-medium text-foreground truncate max-w-[170px]">{user.email}</span>
                </div>
              )}

              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-xl border border-white/10 bg-secondary/50 text-muted-foreground hover:text-primary hover:bg-secondary/80 hover:border-primary/40 text-sm font-bold transition-all active:scale-95"
                title="Voltar para a Home"
              >
                <Eye className="h-4 w-4" />
                <span>Ver Home</span>
              </Link>

              {activeTab !== "adicionar" && (
                <button
                  onClick={() => setActiveTab("adicionar")}
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:bg-primary/90 transition-all active:scale-95 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Adicionar</span> Título
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 sm:p-6 max-w-6xl">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
              <Film className="h-10 w-10 animate-spin mb-3 text-primary opacity-60" />
              <p className="text-base">Carregando catálogo completo...</p>
            </div>
          ) : (
            <>
              {activeTab === "dashboard" && (
                <DashboardView
                  shows={shows}
                  usersList={usersList}
                  brokenLinksCount={brokenLinksCount}
                  setShows={setShows}
                  setActiveTab={setActiveTab}
                />
              )}
              {activeTab === "titulos" && (
                <TitulosView
                  shows={filteredShows}
                  totalCount={shows.length}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  selectedCategoryFilter={selectedCategoryFilter}
                  setSelectedCategoryFilter={setSelectedCategoryFilter}
                  deleteShow={handleDeleteShow}
                  updateShow={handleUpdateShow}
                  setActiveTab={setActiveTab}
                  initialEditingSlug={targetEditingSlug}
                />
              )}
              {activeTab === "tmdb" && (
                <TmdbBatchSyncTab
                  shows={shows}
                  onShowsUpdated={(updated) => setShows(updated)}
                />
              )}
              {activeTab === "pedidos" && (
                <AdminRequestsTab
                  onConvertToCatalog={(req) => {
                    setActiveTab("adicionar");
                    toast.info(`Preenchendo cadastro com o pedido: ${req.title}`);
                  }}
                />
              )}
              {activeTab === "ao-vivo" && <AdminLiveChannelsTab />}
              {activeTab === "usuarios" && (
                <AdminUsersTab
                  users={usersList}
                  loading={loadingUsers}
                  onRefresh={loadUsers}
                  currentUser={user}
                  onUserDeleted={(uid) => {
                    setUsersList((prev) => prev.filter((u) => u.uid !== uid));
                  }}
                  onUserStatusChanged={(uid, newStatus) => {
                    setUsersList((prev) =>
                      prev.map((u) => (u.uid === uid ? { ...u, status: newStatus } : u))
                    );
                  }}
                  onPaymentStatusChanged={(uid, paymentStatus) => {
                    setUsersList((prev) =>
                      prev.map((u) => (u.uid === uid ? { ...u, paymentStatus } : u))
                    );
                  }}
                />
              )}
              {activeTab === "adicionar" && (
                <AdicionarView addShow={handleAddShow} setActiveTab={setActiveTab} />
              )}
              {activeTab === "manutencao" && (
                <AdminMaintenanceTab
                  shows={shows}
                  onShowsUpdated={(updated) => setShows(updated)}
                  onFixReport={(slug) => {
                    setTargetEditingSlug(slug);
                    setActiveTab("titulos");
                  }}
                  onReportsChanged={() => loadBrokenLinksCount()}
                />
              )}
              {activeTab === "categorias" && (
                <CategoriasView
                  shows={shows}
                  onSelectCategory={(catId) => {
                    setSelectedCategoryFilter(catId);
                    setActiveTab("titulos");
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

// ============================================================================
// DASHBOARD VIEW
// ============================================================================
function DashboardView({
  shows,
  usersList = [],
  brokenLinksCount = 0,
  setShows,
  setActiveTab,
}: {
  shows: Show[];
  usersList?: UserProfile[];
  brokenLinksCount?: number;
  setShows: (shows: Show[]) => void;
  setActiveTab: (tab: AdminTab) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleSyncCloud = async () => {
    setIsSyncing(true);
    setBackupStatus("Sincronizando títulos com o banco de dados em nuvem (Firestore)...");
    try {
      const result = await syncAllShowsToCloud();
      if (result.success) {
        setBackupStatus(`✅ Sucesso! Todos os ${result.count} títulos foram gravados e protegidos na nuvem.`);
      } else {
        setBackupStatus(`⚠️ Atenção: ${result.error || "Erro ao conectar com Firestore"}`);
      }
    } catch (e: any) {
      setBackupStatus(`⚠️ Erro: ${e?.message || "Falha na sincronização"}`);
    } finally {
      setIsSyncing(false);
      setTimeout(() => setBackupStatus(null), 7000);
    }
  };

  const handleExport = () => {
    try {
      const dataStr = exportCatalog();
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const date = new Date().toISOString().split("T")[0];
      link.href = url;
      link.download = `nostalgiando-catalogo-${date}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setBackupStatus("Backup exportado com sucesso! Guarde este arquivo em segurança.");
      setTimeout(() => setBackupStatus(null), 5000);
    } catch (e) {
      console.error("Erro ao exportar:", e);
      setBackupStatus("Erro ao gerar backup.");
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const content = event.target?.result as string;
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const updated = await importCatalog(parsed);
            setShows(updated);
            setBackupStatus(`Sucesso! ${updated.length} títulos foram importados e sincronizados na nuvem.`);
            setTimeout(() => setBackupStatus(null), 6000);
          } else {
            alert("Arquivo JSON inválido. Certifique-se de que é um backup exportado do Nostalgiando.");
          }
        } catch (err) {
          alert("Erro ao processar arquivo JSON. Verifique a formatação.");
        }
      };
      reader.readAsText(file);
    } catch (err) {
      console.error("Erro ao importar arquivo:", err);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const stats = [
    {
      label: "Total no Catálogo",
      value: shows.length,
      icon: Film,
      color: "from-primary to-amber-600",
      glow: "rgba(217,119,6,0.3)",
    },
    {
      label: "Categorias Ativas",
      value: CATEGORIES.filter((c) => c.id !== "todos").length,
      icon: FolderOpen,
      color: "from-emerald-500 to-teal-600",
      glow: "rgba(160,185,129,0.3)",
    },
    {
      label: "Com Streaming / Player",
      value: shows.filter((s) => s.archiveId || s.episodes.length > 0).length,
      icon: Tv,
      color: "from-blue-500 to-indigo-600",
      glow: "rgba(59,130,246,0.3)",
    },
    {
      label: "Episódios Mapeados",
      value: shows.reduce((acc, s) => acc + (s.episodes?.length || 0), 0),
      icon: Layers,
      color: "from-purple-500 to-fuchsia-600",
      glow: "rgba(168,85,247,0.3)",
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Mensagem de Feedback do Backup */}
      {backupStatus && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-emerald-400 font-bold text-sm flex items-center gap-2 animate-in fade-in duration-300">
          <Check className="h-5 w-5 shrink-0" />
          <span>{backupStatus}</span>
        </div>
      )}

      {/* Input Oculto de Importação */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".json"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* Bento Grid Pro de KPIs e Ações */}
      <AdminBentoGrid
        shows={shows}
        users={usersList}
        brokenLinksCount={brokenLinksCount}
        onNavigateTab={setActiveTab}
        onQuickSync={() => setActiveTab("tmdb")}
        isSyncing={isSyncing}
      />

      {/* Quick Actions + All Titles Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Ações Rápidas & Backup */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/10 bg-card/90 p-5 sm:p-6 shadow-card">
            <h3 className="font-display text-lg font-bold text-foreground flex items-center gap-2 mb-4">
              <Sparkles className="h-5 w-5 text-primary" />
              Ações Rápidas
            </h3>
            <div className="space-y-3">
              <button
                onClick={() => setActiveTab("adicionar")}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl bg-primary/15 border border-primary/30 text-primary font-bold text-base hover:bg-primary/25 transition-all active:scale-95"
              >
                <Plus className="h-5 w-5" />
                Adicionar Novo Título
              </button>
              <button
                onClick={() => setActiveTab("titulos")}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl bg-secondary/50 border border-white/10 text-foreground font-semibold text-base hover:bg-secondary/70 transition-all active:scale-95"
              >
                <Film className="h-5 w-5" />
                Gerenciar Todos os {shows.length} Títulos
              </button>
              <button
                onClick={() => setActiveTab("categorias")}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl bg-secondary/50 border border-white/10 text-foreground font-semibold text-base hover:bg-secondary/70 transition-all active:scale-95"
              >
                <FolderOpen className="h-5 w-5" />
                Gerenciar por Categoria
              </button>
            </div>
          </div>

          {/* Backup & Proteção Contra Versionamentos */}
          <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-b from-amber-500/10 to-card p-5 sm:p-6 shadow-card">
            <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2 mb-2">
              <Cloud className="h-4 w-4 text-primary" />
              Banco de Dados & Nuvem
            </h3>
            <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
              Sincronize com o Firestore para garantir que suas edições estejam disponíveis em todos os dispositivos e novos deploys.
            </p>

            <div className="space-y-2.5">
              <button
                onClick={handleSyncCloud}
                disabled={isSyncing}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:brightness-110 transition-all active:scale-95 disabled:opacity-50"
              >
                <Cloud className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing ? "Sincronizando..." : "Sincronizar com Nuvem Agora"}
              </button>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={handleExport}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary/80 hover:bg-secondary text-foreground text-xs font-bold border border-white/10 transition-all active:scale-95"
                >
                  <Download className="h-3.5 w-3.5 text-primary" />
                  Backup (.json)
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary/80 hover:bg-secondary text-foreground text-xs font-bold border border-white/10 transition-all active:scale-95"
                >
                  <Upload className="h-3.5 w-3.5 text-amber-400" />
                  Restaurar (.json)
                </button>
              </div>
            </div>
          </div>

          {/* Distribuição rápida */}
          <div className="rounded-2xl border border-white/10 bg-card/90 p-5 sm:p-6 shadow-card">
            <h3 className="font-display text-base font-bold text-foreground mb-3">
              Títulos por Categoria
            </h3>
            <div className="space-y-2.5">
              {CATEGORIES.filter((c) => c.id !== "todos").map((cat) => {
                const count = shows.filter((s) => s.category === cat.id).length;
                return (
                  <div key={cat.id} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground truncate font-medium">{cat.label}</span>
                    <span className="font-bold text-foreground bg-secondary px-2.5 py-0.5 rounded-md text-xs">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Lista Resumo dos Títulos Cadastrados */}
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-card/90 p-5 sm:p-6 shadow-card">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/5">
            <h3 className="font-display text-lg font-bold text-foreground flex items-center gap-2">
              <Film className="h-5 w-5 text-primary" />
              Títulos no Catálogo ({shows.length})
            </h3>
            <button
              onClick={() => setActiveTab("titulos")}
              className="text-sm text-primary hover:underline font-bold"
            >
              Gerenciar todos →
            </button>
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1 [scrollbar-width:thin]">
            {shows.map((show) => {
              const catObj = CATEGORIES.find((c) => c.id === show.category);
              return (
                <div
                  key={show.slug}
                  className="flex items-center gap-3.5 rounded-2xl bg-secondary/30 border border-white/5 p-3 hover:bg-secondary/60 transition-all"
                >
                  <div className="w-12 h-16 sm:w-14 sm:h-20 shrink-0 rounded-xl overflow-hidden bg-secondary border border-white/10">
                    <img
                      src={show.poster}
                      alt={show.title}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://via.placeholder.com/800x1200/111827/ffffff?text=Sem+Poster";
                      }}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-base font-bold text-foreground truncate">{show.title}</p>
                      <span className="rounded-md bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary shrink-0 border border-primary/20">
                        {show.year}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1 truncate">
                      {catObj?.label || show.category}
                      {show.archiveId ? ` · Archive: ${show.archiveId}` : ""}
                    </p>
                  </div>

                  <Link
                    to="/assistir/$slug"
                    params={{ slug: show.slug }}
                    className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-secondary/50 text-muted-foreground hover:text-primary hover:border-primary/50 transition-all shrink-0"
                    title="Assistir no site"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// Limpa e extrai ID do Internet Archive se o usuário colar URLs completas ou nomes de arquivos
function sanitizeArchiveId(input?: string): string {
  if (!input) return "";
  let clean = input.trim();
  if (clean.includes("archive.org/details/")) {
    clean = clean.split("archive.org/details/")[1]?.split("/")[0]?.split("?")[0] || clean;
  } else if (clean.includes("archive.org/embed/")) {
    clean = clean.split("archive.org/embed/")[1]?.split("/")[0]?.split("?")[0] || clean;
  } else if (clean.includes("archive.org/download/")) {
    clean = clean.split("archive.org/download/")[1]?.split("/")[0]?.split("?")[0] || clean;
  }
  if (clean.toLowerCase().includes("caverna") && (clean.includes(".mp4") || clean.includes("Amanha"))) {
    clean = "caverna-do-dragao-completo-ptbr-paixaoflix";
  }
  return clean.replace(/[^a-zA-Z0-9_.-]/g, "");
}

// ============================================================================
// TÍTULOS VIEW (GERENCIAMENTO RESPONSIVO)
// ============================================================================
function TitulosView({
  shows,
  totalCount,
  searchQuery,
  setSearchQuery,
  selectedCategoryFilter,
  setSelectedCategoryFilter,
  deleteShow,
  updateShow,
  setActiveTab,
  initialEditingSlug,
}: {
  shows: Show[];
  totalCount: number;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCategoryFilter: string;
  setSelectedCategoryFilter: (cat: string) => void;
  deleteShow: (slug: string) => Promise<ShowStorageResult> | void;
  updateShow: (slug: string, data: Partial<Show>) => Promise<ShowStorageResult> | void;
  setActiveTab: (tab: AdminTab) => void;
  initialEditingSlug?: string | null;
}) {
  const [editingSlug, setEditingSlug] = useState<string | null>(initialEditingSlug || null);
  const [editData, setEditData] = useState<Partial<Show>>({});
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [quickFilter, setQuickFilter] = useState<"todos" | "frageis" | "ano_invalido" | "duplicados">("todos");
  const [isTmdbModalOpen, setIsTmdbModalOpen] = useState(false);

  // Auto-inicia edição se initialEditingSlug for fornecido
  useEffect(() => {
    if (initialEditingSlug) {
      const target = shows.find((s) => s.slug === initialEditingSlug);
      if (target) {
        startEdit(target);
      }
    }
  }, [initialEditingSlug, shows]);

  // Identificação de possíveis títulos duplicados
  const duplicateSlugs = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of shows) {
      const clean = normalizeTitle(s.title).toLowerCase();
      counts[clean] = (counts[clean] || 0) + 1;
    }
    const dupSet = new Set<string>();
    for (const s of shows) {
      if (counts[normalizeTitle(s.title).toLowerCase()] > 1) {
        dupSet.add(s.slug);
      }
    }
    return dupSet;
  }, [shows]);

  const displayedShows = useMemo(() => {
    return shows.filter((s) => {
      if (quickFilter === "frageis") {
        return isFragilePoster(s.poster);
      }
      if (quickFilter === "ano_invalido") {
        return !s.year || s.year === "Clássico" || !/\b(19\d\d|20\d\d)\b/.test(s.year);
      }
      if (quickFilter === "duplicados") {
        return duplicateSlugs.has(s.slug);
      }
      return true;
    });
  }, [shows, quickFilter, duplicateSlugs]);

  const startEdit = (show: Show) => {
    setEditingSlug(show.slug);
    setEditData({
      title: show.title,
      poster: show.poster,
      category: show.category,
      synopsis: show.synopsis,
      year: show.year,
      archiveId: show.archiveId || "",
      episodes: show.episodes || [],
    });
  };

  const saveEdit = async (slug: string) => {
    setIsSavingEdit(true);
    try {
      const cleanArchive = sanitizeArchiveId(editData.archiveId);
      const res = await updateShow(slug, {
        ...editData,
        archiveId: cleanArchive || undefined,
      });

      if (res && !res.success) {
        toast.error(res.error || "Erro ao atualizar título na nuvem.");
        return;
      }

      toast.success("Título atualizado com sucesso!");
      setEditingSlug(null);
      setEditData({});
    } catch (err: any) {
      toast.error(err?.message || "Erro inesperado ao salvar alterações.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const cancelEdit = () => {
    setEditingSlug(null);
    setEditData({});
  };

  const confirmDelete = async (slug: string) => {
    setIsDeleting(true);
    try {
      const res = await deleteShow(slug);
      if (res && !res.success) {
        toast.error(res.error || "Erro ao excluir título da nuvem.");
        return;
      }
      toast.success("Título excluído com sucesso!");
      setConfirmDeleteSlug(null);
    } catch (err: any) {
      toast.error(err?.message || "Erro inesperado ao excluir título.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Search & Category Filter Bar */}
      <div className="rounded-2xl border border-white/10 bg-card/90 p-4 sm:p-5 shadow-card space-y-3.5">
        {/* Filtros Rápidos de Diagnóstico */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-secondary/30 border border-white/5 overflow-x-auto text-xs font-bold [scrollbar-width:none]">
          <button
            onClick={() => setQuickFilter("todos")}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              quickFilter === "todos"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Todos ({shows.length})
          </button>
          <button
            onClick={() => setQuickFilter("frageis")}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-1.5 transition-all ${
              quickFilter === "frageis"
                ? "bg-amber-500 text-black shadow-sm"
                : "text-amber-400/80 hover:text-amber-300"
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            Capas Frágeis ({shows.filter((s) => isFragilePoster(s.poster)).length})
          </button>
          <button
            onClick={() => setQuickFilter("ano_invalido")}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              quickFilter === "ano_invalido"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Ano Inválido / Clássico
          </button>
          <button
            onClick={() => setQuickFilter("duplicados")}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              quickFilter === "duplicados"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Possíveis Duplicados ({duplicateSlugs.size})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative w-full sm:max-w-md">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, ano ou archive..."
              className="h-12 w-full rounded-xl border border-white/10 bg-secondary/40 pl-11 pr-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>

          <div className="flex items-center gap-3 justify-between sm:justify-end">
            <span className="text-sm text-muted-foreground font-semibold">
              <strong className="text-foreground text-base">{displayedShows.length}</strong> de{" "}
              <strong className="text-foreground text-base">{totalCount}</strong> títulos
            </span>

            <button
              onClick={() => setActiveTab("adicionar")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:bg-primary/90 transition-all shrink-0"
            >
              <Plus className="h-4 w-4" />
              Novo
            </button>
          </div>
        </div>

        {/* Filtro rápido de Categorias com scroll horizontal suave */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <button
            onClick={() => setSelectedCategoryFilter("todos")}
            className={`px-3.5 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              selectedCategoryFilter === "todos"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70"
            }`}
          >
            Todas Categorias ({totalCount})
          </button>
          {CATEGORIES.filter((c) => c.id !== "todos").map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategoryFilter(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
                selectedCategoryFilter === cat.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Títulos */}
      {displayedShows.length === 0 ? (
        <div className="text-center py-16 rounded-2xl border border-dashed border-border bg-secondary/10">
          <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground/40" />
          <p className="text-foreground font-bold text-lg">Nenhum título encontrado</p>
          <p className="text-sm text-muted-foreground mt-1">
            Tente buscar com outros termos ou limpe o filtro
          </p>
          {(searchQuery || selectedCategoryFilter !== "todos" || quickFilter !== "todos") && (
            <button
              onClick={() => {
                setSearchQuery("");
                setSelectedCategoryFilter("todos");
                setQuickFilter("todos");
              }}
              className="mt-4 px-5 py-2.5 rounded-xl bg-secondary text-foreground text-sm font-bold hover:bg-secondary/80 transition-all"
            >
              Limpar Filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {displayedShows.map((show) => {
            const isEditing = editingSlug === show.slug;
            const isConfirmingDelete = confirmDeleteSlug === show.slug;
            const categoryInfo = CATEGORIES.find((c) => c.id === show.category);

            return (
              <div
                key={show.slug}
                className="group rounded-2xl border border-white/10 bg-card/90 p-4 sm:p-5 shadow-sm transition-all hover:border-white/20"
              >
                {isEditing ? (
                  // ================= MODAL / FORMULÁRIO DE EDIÇÃO =================
                  <div className="space-y-4 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                      <span className="text-sm font-bold text-primary uppercase tracking-wider">
                        Editando: {show.title}
                      </span>
                      <span className="text-xs text-muted-foreground font-mono">
                        slug: {show.slug}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-sm font-bold text-foreground">
                            Título do Desenho
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsTmdbModalOpen(true)}
                            className="inline-flex items-center gap-1.5 text-xs text-amber-400 font-bold hover:text-amber-300 transition-colors"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Buscar no TMDB
                          </button>
                        </div>
                        <input
                          value={editData.title || ""}
                          onChange={(e) => setEditData({ ...editData, title: e.target.value })}
                          className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-foreground mb-1.5">
                          Ano
                        </label>
                        <input
                          value={editData.year || ""}
                          onChange={(e) => setEditData({ ...editData, year: e.target.value })}
                          className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-sm font-bold text-foreground mb-1.5">
                          Categoria / Prateleira
                        </label>
                        <select
                          value={editData.category || show.category}
                          onChange={(e) =>
                            setEditData({ ...editData, category: e.target.value as CategoryId })
                          }
                          className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        >
                          {CATEGORIES.filter((c) => c.id !== "todos").map((c) => (
                            <option key={c.id} value={c.id} className="bg-card text-foreground">
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-foreground mb-1.5">
                          ID do Internet Archive (para player)
                        </label>
                        <input
                          value={editData.archiveId || ""}
                          onChange={(e) => setEditData({ ...editData, archiveId: e.target.value })}
                          placeholder="Ex: caverna-do-dragao_202508"
                          className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-base text-foreground font-mono focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        />
                        {editData.archiveId && (
                          <ArchiveMetadataCounter archiveId={editData.archiveId} />
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-foreground mb-1.5">
                        URL da Imagem / Pôster
                      </label>
                      <input
                        value={editData.poster || ""}
                        onChange={(e) => setEditData({ ...editData, poster: e.target.value })}
                        className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-3.5 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-foreground mb-1.5">
                        Sinopse
                      </label>
                      <textarea
                        value={editData.synopsis || ""}
                        onChange={(e) => setEditData({ ...editData, synopsis: e.target.value })}
                        rows={3}
                        className="w-full rounded-xl border border-white/10 bg-secondary/40 px-3.5 py-2.5 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all resize-none"
                      />
                    </div>

                    {/* Gerenciador de Episódios e Links em Lote */}
                    <div>
                      <EpisodesBatchManager
                        episodes={editData.episodes || show.episodes || []}
                        onChange={(eps) => setEditData({ ...editData, episodes: eps })}
                        showTitle={editData.title || show.title}
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-2 border-t border-white/5">
                      <button
                        onClick={cancelEdit}
                        className="h-12 px-5 rounded-xl border border-border text-base font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => saveEdit(show.slug)}
                        className="h-12 px-6 rounded-xl bg-primary text-primary-foreground text-base font-bold hover:bg-primary/90 transition-colors shadow-md"
                      >
                        Salvar Alterações
                      </button>
                    </div>
                  </div>
                ) : (
                  // ================= MODO VISUALIZAÇÃO CARD (RESPONSIVO) =================
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {/* Header Mobile: Pôster + Título */}
                    <div className="flex items-start gap-3.5">
                      <div className="w-16 h-24 sm:w-16 sm:h-24 shrink-0 rounded-xl overflow-hidden bg-secondary border border-white/10 shadow-sm relative">
                        <img
                          src={show.poster}
                          alt={show.title}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://via.placeholder.com/800x1200/111827/ffffff?text=Sem+Poster";
                          }}
                        />
                      </div>

                      <div className="flex-1 min-w-0 sm:hidden">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-black/70 px-2 py-0.5 text-xs font-bold text-white border border-white/10">
                            {show.year}
                          </span>
                          <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
                            {categoryInfo?.label || show.category}
                          </span>
                        </div>
                        <h4 className="text-lg font-bold text-foreground mt-1 leading-snug">
                          {show.title}
                        </h4>
                        {show.archiveId && (
                          <p className="text-xs text-muted-foreground font-mono mt-1 truncate">
                            ID: {show.archiveId}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Informações Desktop */}
                    <div className="hidden sm:block flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-lg font-bold text-foreground truncate">
                          {show.title}
                        </h4>
                        <span className="rounded bg-black/70 px-2 py-0.5 text-xs font-bold text-white border border-white/10">
                          {show.year}
                        </span>
                        <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary border border-primary/20">
                          {categoryInfo?.label || show.category}
                        </span>
                      </div>

                      <p className="text-sm text-muted-foreground mt-1.5 line-clamp-2 leading-relaxed">
                        {show.synopsis}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-muted-foreground/80">
                        <span className="font-mono">slug: {show.slug}</span>
                        {show.archiveId && (
                          <span>
                            · Archive: <span className="font-mono text-foreground font-semibold">{show.archiveId}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Sinopse Mobile */}
                    <div className="sm:hidden">
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {show.synopsis}
                      </p>
                    </div>

                    {/* Ações (Touch-friendly para mobile) */}
                    <div className="flex items-center gap-2.5 justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-white/5">
                      <Link
                        to="/assistir/$slug"
                        params={{ slug: show.slug }}
                        className="h-11 px-3.5 rounded-xl border border-white/10 bg-secondary/50 text-sm font-bold text-muted-foreground hover:text-primary hover:border-primary/50 transition-all flex items-center gap-1.5 active:scale-95"
                        title="Assistir no site"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Ver</span>
                      </Link>

                      <button
                        onClick={() => startEdit(show)}
                        className="h-11 px-3.5 rounded-xl border border-white/10 bg-secondary/50 text-sm font-bold text-muted-foreground hover:text-blue-400 hover:border-blue-400/50 transition-all flex items-center gap-1.5 active:scale-95"
                        title="Editar título"
                      >
                        <Edit3 className="h-4 w-4" />
                        <span>Editar</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5 animate-in fade-in duration-200">
                          <button
                            onClick={() => confirmDelete(show.slug)}
                            className="h-11 px-3.5 rounded-xl bg-destructive text-destructive-foreground text-sm font-bold hover:bg-destructive/90 transition-all flex items-center gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Confirmar
                          </button>
                          <button
                            onClick={() => setConfirmDeleteSlug(null)}
                            className="h-11 px-3 rounded-xl border border-white/10 bg-secondary text-muted-foreground"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteSlug(show.slug)}
                          className="h-11 w-11 grid place-items-center rounded-xl border border-white/10 bg-secondary/50 text-muted-foreground hover:text-destructive hover:border-destructive/50 transition-all active:scale-95"
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Busca no TMDB para Edição */}
      <TmdbSearchModal
        isOpen={isTmdbModalOpen}
        onClose={() => setIsTmdbModalOpen(false)}
        initialQuery={editData.title || ""}
        onSelect={(data) => {
          setEditData((prev) => ({
            ...prev,
            title: data.title,
            poster: data.poster,
            year: data.year,
            synopsis: data.synopsis,
          }));
        }}
      />
    </div>
  );
}

// ============================================================================
// ADICIONAR VIEW (RESPONSIVO)
// ============================================================================
function AdicionarView({
  addShow,
  setActiveTab,
}: {
  addShow: (show: Show) => Promise<ShowStorageResult>;
  setActiveTab: (tab: AdminTab) => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [archiveId, setArchiveId] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [year, setYear] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [category, setCategory] = useState<CategoryId>("catalogo");
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [isTmdbModalOpen, setIsTmdbModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; isPermission?: boolean } | null>(null);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slug || slug === generateSlug(title)) {
      setSlug(generateSlug(val));
    }
  };

  const generateSlug = (text: string) => {
    return text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error("Por favor, preencha o Título do desenho!");
      return;
    }

    setIsSaving(true);
    setErrorInfo(null);
    setSuccess(false);

    try {
      const finalSlug = slug.trim() || generateSlug(title);
      const cleanArchive = sanitizeArchiveId(archiveId);

      const newShow: Show = {
        slug: finalSlug,
        title: title.trim(),
        year: year.trim() || "Clássico",
        category,
        poster:
          posterUrl.trim() ||
          "https://via.placeholder.com/800x1200/111827/ffffff?text=" + encodeURIComponent(title),
        synopsis:
          synopsis.trim() || "Desenho clássico adicionado através do painel de administração.",
        ...(cleanArchive ? { archiveId: cleanArchive } : {}),
        episodes: episodes,
      };

      const result = await addShow(newShow);

      if (result.success && result.cloudSynced) {
        setSuccess(true);
        setTitle("");
        setSlug("");
        setArchiveId("");
        setPosterUrl("");
        setYear("");
        setSynopsis("");
        setCategory("catalogo");
        setEpisodes([]);
        toast.success("Título gravado e publicado na nuvem com sucesso!");
        setTimeout(() => {
          setSuccess(false);
        }, 6000);
      } else {
        setErrorInfo({
          message: result.error || "Falha ao gravar no banco de dados em nuvem do Firebase.",
          isPermission: result.isPermissionError,
        });
        toast.error(
          result.isPermissionError
            ? "Permissão negada no Firebase Firestore!"
            : (result.error || "Erro ao salvar na nuvem.")
        );
      }
    } catch (err: any) {
      setErrorInfo({
        message: err?.message || "Ocorreu um erro inesperado ao salvar o título.",
      });
      toast.error("Erro inesperado ao salvar.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-2xl animate-in fade-in duration-300">
      {/* Alerta de Erro / Falha de Permissão no Firebase */}
      {errorInfo && (
        <div className="mb-6 rounded-2xl bg-destructive/15 border border-destructive/30 p-4 sm:p-5 animate-in fade-in slide-in-from-top-3 duration-300">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-destructive/20 text-destructive">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-base font-bold text-destructive">
                  {errorInfo.isPermission
                    ? "Permissão de Escrita Negada no Firebase Firestore"
                    : "Falha ao Salvar no Banco de Dados"}
                </p>
                <button
                  type="button"
                  onClick={() => setErrorInfo(null)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Fechar
                </button>
              </div>
              <p className="text-sm text-destructive-foreground/90">
                {errorInfo.message}
              </p>

              {errorInfo.isPermission && (
                <div className="mt-3 rounded-xl bg-background/70 border border-destructive/20 p-3.5 text-xs text-muted-foreground space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                    <span>Como autorizar este administrador no Firebase Console:</span>
                  </div>
                  <p>
                    O usuário autenticado atualmente é:{" "}
                    <strong className="text-foreground font-mono bg-secondary/80 px-1.5 py-0.5 rounded">
                      {user?.email || "seu e-mail"}
                    </strong>
                  </p>
                  <p>
                    As Regras de Segurança (Firestore Rules) do projeto rejeitaram a gravação porque este e-mail ainda não está incluído na regra de escrita no Console do Firebase.
                  </p>
                  <div className="p-2.5 rounded-lg bg-black/50 font-mono text-[11px] text-amber-300 overflow-x-auto">
                    allow write: if request.auth != null &amp;&amp; (request.auth.token.email in [&apos;priscillasantosp24@gmail.com&apos;, &apos;juniordrones1981@gmail.com&apos;, &apos;alisson.moreira.dias.2005@gmail.com&apos;]);
                  </div>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-destructive/20 hover:bg-destructive/30 text-destructive text-sm font-bold transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${isSaving ? "animate-spin" : ""}`} />
                  Tentar Gravar Novamente na Nuvem
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Alerta de Sucesso */}
      {success && (
        <div className="mb-6 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 sm:p-5 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-3 duration-300">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Check className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-bold text-emerald-400">
                Título gravado e sincronizado na nuvem com sucesso!
              </p>
              <p className="text-sm text-emerald-400/80 mt-0.5">
                Já está salvo no banco de dados Firestore e visível para todos os administradores e visitantes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("titulos")}
            className="text-sm font-bold text-emerald-400 hover:underline shrink-0"
          >
            Ver todos →
          </button>
        </div>
      )}

      <div className="rounded-3xl border border-white/10 bg-card/90 p-5 sm:p-7 shadow-card">
        <div className="mb-6 pb-4 border-b border-white/5">
          <h3 className="font-display text-xl font-bold text-foreground flex items-center gap-2">
            <Plus className="h-6 w-6 text-primary" />
            Adicionar Novo Título ao Catálogo
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Preencha os dados abaixo para publicar um desenho e sincronizar na nuvem
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-bold text-foreground">
                  Título do Desenho *
                </label>
                <button
                  type="button"
                  onClick={() => setIsTmdbModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-amber-400 font-bold hover:text-amber-300 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Buscar no TMDB
                </button>
              </div>
              <input
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Ex: As Aventuras de Jackie Chan"
                className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                required
                disabled={isSaving}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-foreground mb-1.5">
                Identificador URL (Slug)
              </label>
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="ex: jackie-chan-adventures"
                className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground font-mono placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                disabled={isSaving}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-bold text-foreground mb-1.5">
                Categoria / Prateleira *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all appearance-none cursor-pointer"
                disabled={isSaving}
              >
                {CATEGORIES.filter((c) => c.id !== "todos").map((c) => (
                  <option key={c.id} value={c.id} className="bg-card text-foreground">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold text-foreground mb-1.5">
                Ano de Lançamento
              </label>
              <input
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="Ex: 1995"
                className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                disabled={isSaving}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-foreground mb-1.5">
              ID do Internet Archive (para player automático)
            </label>
            <input
              value={archiveId}
              onChange={(e) => setArchiveId(e.target.value)}
              placeholder="Ex: caverna-do-dragao_202508 ou corrida-malucadublado"
              className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all font-mono"
              disabled={isSaving}
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Os episódios .mp4 desta coleção no archive.org serão carregados automaticamente no player de vídeo.
            </p>
            {archiveId && <ArchiveMetadataCounter archiveId={archiveId} />}
          </div>

          <div>
            <label className="block text-sm font-bold text-foreground mb-1.5">
              URL da Imagem / Pôster
            </label>
            <input
              value={posterUrl}
              onChange={(e) => setPosterUrl(e.target.value)}
              placeholder="https://exemplo.com/poster.jpg"
              className="w-full h-12 rounded-xl border border-white/10 bg-secondary/40 px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
              disabled={isSaving}
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-foreground mb-1.5">
              Sinopse do Desenho
            </label>
            <textarea
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="História do desenho..."
              rows={3}
              className="w-full rounded-xl border border-white/10 bg-secondary/40 px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-secondary/60 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all resize-none"
              disabled={isSaving}
            />
          </div>

          {posterUrl && (
            <div className="rounded-2xl border border-white/10 bg-secondary/30 p-3.5 flex items-center gap-3.5 animate-in fade-in duration-200">
              <img
                src={posterUrl}
                alt="Preview"
                className="w-16 h-24 rounded-xl object-cover border border-white/10 shadow-sm"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
              <div>
                <span className="text-xs uppercase font-bold text-primary tracking-wider">
                  Pré-visualização
                </span>
                <p className="text-base font-bold text-foreground">
                  {title || "Título do Desenho"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {year || "Ano"} · {CATEGORIES.find((c) => c.id === category)?.label}
                </p>
              </div>
            </div>
          )}

          {/* Gerenciador de Episódios em Lote */}
          <div>
            <EpisodesBatchManager
              episodes={episodes}
              onChange={setEpisodes}
              showTitle={title}
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-14 rounded-2xl bg-gradient-to-r from-primary to-amber-600 text-primary-foreground font-bold text-base shadow-[0_0_20px_rgba(217,119,6,0.3)] transition-all hover:shadow-[0_0_30px_rgba(217,119,6,0.5)] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Gravando e Sincronizando com a Nuvem...</span>
              </>
            ) : (
              <>
                <Plus className="h-5 w-5" />
                <span>Salvar e Publicar no Catálogo</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Modal de Busca no TMDB para Novo Cadastro */}
      <TmdbSearchModal
        isOpen={isTmdbModalOpen}
        onClose={() => setIsTmdbModalOpen(false)}
        initialQuery={title}
        onSelect={(data) => {
          setTitle(data.title);
          setSlug(generateSlug(data.title));
          setPosterUrl(data.poster);
          setYear(data.year);
          setSynopsis(data.synopsis);
        }}
      />
    </div>
  );
}

// ============================================================================
// CATEGORIAS VIEW (RESPONSIVO)
// ============================================================================
function CategoriasView({
  shows,
  onSelectCategory,
}: {
  shows: Show[];
  onSelectCategory: (catId: string) => void;
}) {
  const [categories, setCategories] = useState(CATEGORIES);
  const [isAdding, setIsAdding] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) {
        setCategories([...e.detail]);
      }
    };
    window.addEventListener("categories_updated", handleUpdate);
    return () => window.removeEventListener("categories_updated", handleUpdate);
  }, []);

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatLabel.trim()) return;
    const id = newCatLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    if (categories.some((c) => c.id === id)) {
      toast.error("Uma categoria com este nome já existe.");
      return;
    }
    const newCategory = {
      id,
      label: newCatLabel,
      shortLabel: newCatLabel,
      description: newCatDesc,
    };
    const newCategories = [...categories, newCategory];
    saveCategories(newCategories);
    setCategories(newCategories);
    setNewCatLabel("");
    setNewCatDesc("");
    setIsAdding(false);
    toast.success(`Categoria "${newCatLabel}" adicionada com sucesso!`);
  };

  const handleRemoveCategory = (idToRemove: string) => {
    if (confirm("Tem certeza que deseja remover esta categoria? Os títulos nela precisarão ser reatribuídos.")) {
      const newCategories = categories.filter((c) => c.id !== idToRemove);
      saveCategories(newCategories);
      setCategories(newCategories);
      toast.success("Categoria removida.");
    }
  };

  const defaultCategoryIds = ["todos", "catalogo", "classicos-tv-aberta", "series-tv-aberta", "desenhos-japoneses", "tokusatsu", "bau-hanna-barbera", "aventura-fantasia"];

  const categoryStats = useMemo(() => {
    return categories.filter((c) => c.id !== "todos").map((cat) => {
      const categoryShows = shows.filter((s) => s.category === cat.id);
      return { ...cat, count: categoryShows.length, shows: categoryShows };
    });
  }, [shows, categories]);

  const totalShows = shows.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-foreground">
            Categorias & Prateleiras
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Distribuição dos {totalShows} títulos pelas prateleiras do site
          </p>
        </div>
        <button
          onClick={() => setIsAdding(!isAdding)}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground transition-all hover:bg-primary/90 active:scale-95"
        >
          {isAdding ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          {isAdding ? "Cancelar" : "Nova Categoria"}
        </button>
      </div>

      {isAdding && (
        <form onSubmit={handleAddCategory} className="rounded-2xl border border-white/10 bg-card p-5 space-y-4">
          <h4 className="font-display text-base font-bold">Adicionar Nova Categoria</h4>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase">Nome da Categoria</label>
              <input
                type="text"
                value={newCatLabel}
                onChange={(e) => setNewCatLabel(e.target.value)}
                placeholder="Ex: Animações 3D"
                className="w-full h-11 rounded-xl border border-white/10 bg-secondary/50 px-4 text-sm text-foreground focus:border-primary/50 focus:bg-secondary focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase">Descrição</label>
              <textarea
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Breve descrição da prateleira..."
                className="w-full rounded-xl border border-white/10 bg-secondary/50 px-4 py-3 text-sm text-foreground focus:border-primary/50 focus:bg-secondary focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all resize-none h-20"
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-primary px-5 py-2.5 font-bold text-primary-foreground shadow-[0_0_15px_rgba(var(--primary-rgb),0.3)] hover:shadow-[0_0_25px_rgba(var(--primary-rgb),0.5)] transition-all flex items-center gap-2"
            >
              <Save className="h-4 w-4" />
              Salvar Categoria
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {categoryStats.map((cat) => {
          const percentage = totalShows > 0 ? Math.round((cat.count / totalShows) * 100) : 0;
          const isDefault = defaultCategoryIds.includes(cat.id);
          
          return (
            <div
              key={cat.id}
              className="group rounded-2xl border border-white/10 bg-card/90 p-5 shadow-sm transition-all hover:border-primary/30 hover:shadow-md flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-display text-lg font-bold text-foreground group-hover:text-primary transition-colors flex items-center gap-2">
                    {cat.label}
                    {!isDefault && <span className="text-[10px] uppercase bg-secondary px-1.5 py-0.5 rounded-sm text-muted-foreground font-semibold">Personalizada</span>}
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary border border-primary/20">
                      {cat.count} título{cat.count !== 1 ? "s" : ""}
                    </span>
                    {!isDefault && (
                      <button 
                        onClick={() => handleRemoveCategory(cat.id)}
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        title="Remover Categoria"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                  {cat.description}
                </p>
              </div>

              <div>
                {cat.shows.length > 0 && (
                  <div className="flex items-center gap-2 mb-3 overflow-hidden">
                    {cat.shows.slice(0, 5).map((s) => (
                      <div
                        key={s.slug}
                        className="w-10 h-14 rounded-lg bg-secondary overflow-hidden shrink-0 border border-white/10 shadow-sm"
                        title={s.title}
                      >
                        <img src={s.poster} alt={s.title} className="w-full h-full object-cover" />
                      </div>
                    ))}
                    {cat.shows.length > 5 && (
                      <span className="text-xs text-muted-foreground font-bold pl-1">
                        +{cat.shows.length - 5}
                      </span>
                    )}
                  </div>
                )}

                <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-amber-500 transition-all duration-500"
                    style={{ width: `${Math.max(percentage, 4)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between mt-2.5 text-xs sm:text-sm">
                  <span className="text-muted-foreground font-medium">{percentage}% do total</span>
                  <button
                    onClick={() => onSelectCategory(cat.id)}
                    className="font-bold text-primary hover:underline"
                  >
                    Ver títulos da prateleira →
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// ABA DE USUÁRIOS (GERENCIAMENTO DE SEGUIDORES E ADMINS)
// ============================================================================
function AdminUsersTab({
  users,
  loading,
  onRefresh,
  currentUser,
  onUserDeleted,
  onUserStatusChanged,
  onPaymentStatusChanged,
}: {
  users: UserProfile[];
  loading: boolean;
  onRefresh: () => void;
  currentUser?: any;
  onUserDeleted?: (uid: string) => void;
  onUserStatusChanged?: (uid: string, status: "ativo" | "inativo") => void;
  onPaymentStatusChanged?: (uid: string, paymentStatus: "ativo" | "pendente" | "cancelado") => void;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterTab, setFilterTab] = useState<"todos" | "ativos" | "pendentes" | "cancelados" | "admins">("todos");
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  // Separar usuários regulares de admins para contagem correta
  const regularUsers = users.filter((u) => u.role !== "admin" && !isAdminEmail(u.email));
  const adminUsers = users.filter((u) => u.role === "admin" || isAdminEmail(u.email));
  const activeSubscribers = regularUsers.filter((u) => u.paymentStatus === "ativo");
  const pendingSubscribers = regularUsers.filter((u) => u.paymentStatus === "pendente");
  const cancelledSubscribers = regularUsers.filter((u) => u.paymentStatus === "cancelado");

  // Filtro por tab
  const baseList = (() => {
    switch (filterTab) {
      case "ativos": return activeSubscribers;
      case "pendentes": return pendingSubscribers;
      case "cancelados": return cancelledSubscribers;
      case "admins": return adminUsers;
      default: return users;
    }
  })();

  // Filtragem por busca
  const filteredUsers = (() => {
    if (!searchTerm.trim()) return baseList;
    const term = searchTerm.toLowerCase();
    return baseList.filter(
      (u) =>
        u.email.toLowerCase().includes(term) ||
        u.name.toLowerCase().includes(term) ||
        (u.whatsapp || "").includes(term) ||
        (u.planName || "").toLowerCase().includes(term)
    );
  })();

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return "—";
    try {
      return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(isoStr));
    } catch {
      return isoStr;
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      await deleteUserProfile(userToDelete.uid);
      toast.success(`Usuário ${userToDelete.name || "selecionado"} excluído com sucesso!`);
      if (onUserDeleted) onUserDeleted(userToDelete.uid);
      setUserToDelete(null);
    } catch (err: any) {
      toast.error("Erro ao excluir usuário: " + (err?.message || "Tente novamente"));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleStatus = async (targetUser: UserProfile) => {
    const newStatus = targetUser.status === "ativo" ? "inativo" : "ativo";
    setUpdatingUid(targetUser.uid);
    try {
      await toggleUserStatus(targetUser.uid, newStatus);
      toast.success(newStatus === "ativo" ? `${targetUser.name} reativado!` : `${targetUser.name} desativado.`);
      if (onUserStatusChanged) onUserStatusChanged(targetUser.uid, newStatus);
    } catch (err: any) {
      toast.error("Erro ao alterar status: " + (err?.message || "Tente novamente"));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleChangePayment = async (targetUser: UserProfile, newPayment: "ativo" | "pendente" | "cancelado") => {
    setUpdatingUid(targetUser.uid);
    try {
      await updateUserPaymentStatus(targetUser.uid, newPayment, newPayment === "ativo" ? (targetUser.planName || "Mensal") : targetUser.planName);
      const msgs: Record<string, string> = {
        ativo: `Plano de ${targetUser.name} ativado! ✅`,
        pendente: `${targetUser.name} marcado como Pendente.`,
        cancelado: `Plano de ${targetUser.name} cancelado.`,
      };
      toast.success(msgs[newPayment]);
      if (onPaymentStatusChanged) onPaymentStatusChanged(targetUser.uid, newPayment);
    } catch (err: any) {
      toast.error("Erro ao atualizar plano: " + (err?.message || "Tente novamente"));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleActivateVip = async (targetUser: UserProfile, days: number, plan: "monthly" | "annual") => {
    setUpdatingUid(targetUser.uid);
    try {
      await activateUserVip(targetUser.uid, days, plan);
      toast.success(`VIP (${days} dias) ativado para ${targetUser.name}! 👑`);
      onRefresh();
    } catch (err: any) {
      toast.error("Erro ao ativar VIP: " + (err?.message || "Tente novamente"));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleRevokeVip = async (targetUser: UserProfile) => {
    if (!window.confirm(`Deseja revogar o status VIP de ${targetUser.name}?`)) return;
    setUpdatingUid(targetUser.uid);
    try {
      await revokeUserVip(targetUser.uid);
      toast.success(`VIP revogado para ${targetUser.name}.`);
      onRefresh();
    } catch (err: any) {
      toast.error("Erro ao revogar VIP: " + (err?.message || "Tente novamente"));
    } finally {
      setUpdatingUid(null);
    }
  };

  const paymentBadge = (status: UserProfile["paymentStatus"], role: string, email: string, isVip?: boolean, vipExpiresAt?: string) => {
    if (role === "admin" || isAdminEmail(email)) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-500/15 text-orange-400 border border-orange-500/30">
          <ShieldCheck className="h-3.5 w-3.5" /> Admin Master
        </span>
      );
    }
    if (isVip) {
      return (
        <div className="inline-flex flex-col items-center">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm">
            <Crown className="h-3 w-3" /> VIP Ativo
          </span>
          {vipExpiresAt && (
            <span className="text-[10px] text-muted-foreground mt-0.5">
              Até {new Date(vipExpiresAt).toLocaleDateString("pt-BR")}
            </span>
          )}
        </div>
      );
    }
    switch (status) {
      case "ativo":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <BadgeCheck className="h-3.5 w-3.5" /> Ativo
          </span>
        );
      case "cancelado":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/15 text-red-400 border border-red-500/30">
            <XCircle className="h-3.5 w-3.5" /> Cancelado
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">
            <Hourglass className="h-3.5 w-3.5" /> Pendente
          </span>
        );
    }
  };

  const tabDef: { id: typeof filterTab; label: string; count: number; color: string }[] = [
    { id: "todos", label: "Todos", count: users.length, color: "text-foreground" },
    { id: "ativos", label: "Ativos", count: activeSubscribers.length, color: "text-emerald-400" },
    { id: "pendentes", label: "Pendentes", count: pendingSubscribers.length, color: "text-yellow-400" },
    { id: "cancelados", label: "Cancelados", count: cancelledSubscribers.length, color: "text-red-400" },
    { id: "admins", label: "Admins", count: adminUsers.length, color: "text-orange-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-foreground flex items-center gap-2.5">
            <Users className="h-7 w-7 text-primary" />
            Gerenciar Usuários
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Assinantes, pendentes e administradores cadastrados na plataforma.
          </p>
        </div>

        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/10 bg-secondary/50 text-foreground hover:bg-secondary transition-all text-xs font-semibold active:scale-95 disabled:opacity-50 cursor-pointer"
          title="Recarregar dados do Firestore"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-primary" : ""}`} />
          <span>{loading ? "Atualizando..." : "Atualizar"}</span>
        </button>
      </div>

      {/* Cards de Métricas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Assinantes Ativos */}
        <div className="rounded-2xl border border-emerald-500/20 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Assinantes</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <BadgeCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-emerald-400">{activeSubscribers.length}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Com plano ativo</p>
        </div>

        {/* Pendentes */}
        <div className="rounded-2xl border border-yellow-500/20 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Pendentes</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-yellow-500/10 text-yellow-400">
              <Hourglass className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-yellow-400">{pendingSubscribers.length}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Sem pagamento</p>
        </div>

        {/* Cancelados */}
        <div className="rounded-2xl border border-red-500/20 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Cancelados</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-red-500/10 text-red-400">
              <XCircle className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-red-400">{cancelledSubscribers.length}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Plano cancelado</p>
        </div>

        {/* Admins */}
        <div className="rounded-2xl border border-orange-500/20 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Admins</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-orange-500/10 text-orange-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-orange-400">{adminUsers.length}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Acesso master</p>
        </div>
      </div>

      {/* Tabs de filtro */}
      <div className="flex items-center gap-1 flex-wrap">
        {tabDef.map((t) => (
          <button
            key={t.id}
            onClick={() => setFilterTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              filterTab === t.id
                ? "bg-primary text-black shadow-sm"
                : "bg-secondary/40 text-muted-foreground hover:text-foreground border border-white/5"
            }`}
          >
            {t.label}
            <span className={`text-[10px] font-black ${filterTab === t.id ? "text-black/70" : t.color}`}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Barra de Pesquisa */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por nome, e-mail, WhatsApp ou plano..."
          className="w-full h-11 rounded-2xl border border-white/10 bg-card pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
        />
      </div>

      {/* Tabela de Usuários */}
      <div className="rounded-2xl border border-white/10 bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/40 border-b border-border/60 text-[11px] uppercase font-bold text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5">Usuário</th>
                <th className="px-4 py-3.5">WhatsApp</th>
                <th className="px-4 py-3.5">Plano / Login</th>
                <th className="px-4 py-3.5">Último Acesso</th>
                <th className="px-4 py-3.5 text-center">Assinatura</th>
                <th className="px-4 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filteredUsers.length > 0 ? (
                filteredUsers.map((u) => {
                  const isAdminUser = u.role === "admin" || isAdminEmail(u.email);
                  const initial = (u.name || u.email || "U").charAt(0).toUpperCase();
                  const isMe =
                    (currentUser?.uid && currentUser.uid === u.uid) ||
                    (currentUser?.email && u.email && currentUser.email.toLowerCase() === u.email.toLowerCase());

                  return (
                    <tr key={u.uid} className="hover:bg-secondary/20 transition-colors">
                      {/* Usuário */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`grid h-10 w-10 place-items-center rounded-xl font-bold text-sm shrink-0 ${
                              isAdminUser
                                ? "bg-gradient-to-br from-red-500 to-orange-600 text-white shadow-md shadow-orange-500/20"
                                : u.paymentStatus === "ativo"
                                ? "bg-gradient-to-br from-emerald-600 to-teal-700 text-white"
                                : u.paymentStatus === "cancelado"
                                ? "bg-gradient-to-br from-red-900 to-red-800 text-red-300"
                                : "bg-secondary text-muted-foreground border border-white/5"
                            }`}
                          >
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-foreground truncate flex items-center gap-2 text-sm">
                              <span>{u.name}</span>
                              {isMe && (
                                <span className="text-[10px] font-black uppercase tracking-wider bg-primary/20 text-primary border border-primary/30 px-1.5 py-0.5 rounded">
                                  Você
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {u.email || <span className="italic text-muted-foreground/60">Sem e-mail</span>}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* WhatsApp */}
                      <td className="px-4 py-4">
                        {u.whatsapp ? (
                          <a
                            href={`https://wa.me/55${u.whatsapp.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-mono transition-colors"
                          >
                            <Phone className="h-3 w-3 shrink-0" />
                            {u.whatsapp}
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground/50 italic">—</span>
                        )}
                      </td>

                      {/* Plano / Login */}
                      <td className="px-4 py-4">
                        <div className="space-y-0.5">
                          {isAdminUser ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-500/15 text-orange-400 border border-orange-500/30">
                              <ShieldCheck className="h-3 w-3" /> Admin Master
                            </span>
                          ) : u.planName ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20">
                              <CreditCard className="h-3 w-3" /> {u.planName}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/60 italic">Sem plano</span>
                          )}
                          <div className="text-[10px] text-muted-foreground">
                            Cadastro: {formatDate(u.createdAt)}
                          </div>
                        </div>
                      </td>

                      {/* Último Acesso */}
                      <td className="px-4 py-4">
                        <div className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatDate(u.lastLogin)}
                        </div>
                      </td>

                      {/* Badge Assinatura / VIP */}
                      <td className="px-4 py-4 text-center">
                        {paymentBadge(u.paymentStatus, u.role, u.email, u.isVip, u.vipExpiresAt)}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {isMe ? (
                            <span className="text-[11px] font-semibold text-muted-foreground/60 px-2 py-1">
                              Protegido
                            </span>
                          ) : isAdminUser ? (
                            <span className="text-[11px] font-semibold text-orange-400/60 px-2 py-1">
                              Admin
                            </span>
                          ) : (
                            <>
                              {/* Botões de Ação VIP */}
                              {!u.isVip ? (
                                <>
                                  <button
                                    onClick={() => handleActivateVip(u, 30, "monthly")}
                                    disabled={updatingUid === u.uid}
                                    className="text-[10px] px-2 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                    title="Ativar VIP por 30 dias"
                                  >
                                    <Crown className="h-3 w-3" /> VIP 30d
                                  </button>
                                  <button
                                    onClick={() => handleActivateVip(u, 365, "annual")}
                                    disabled={updatingUid === u.uid}
                                    className="text-[10px] px-2 py-1 rounded-lg border border-amber-500/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 font-black transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                    title="Ativar VIP Anual (1 ano)"
                                  >
                                    <Crown className="h-3 w-3" /> 1 Ano
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    onClick={() => handleActivateVip(u, 30, "monthly")}
                                    disabled={updatingUid === u.uid}
                                    className="text-[10px] px-2 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 font-bold transition-all cursor-pointer disabled:opacity-50"
                                    title="Estender VIP por mais 30 dias"
                                  >
                                    +30d
                                  </button>
                                  <button
                                    onClick={() => handleRevokeVip(u)}
                                    disabled={updatingUid === u.uid}
                                    className="text-[10px] px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 font-bold transition-all cursor-pointer disabled:opacity-50"
                                    title="Revogar status VIP"
                                  >
                                    Revogar VIP
                                  </button>
                                </>
                              )}

                              {/* Desativar / Ativar conta */}
                              <button
                                onClick={() => handleToggleStatus(u)}
                                disabled={updatingUid === u.uid}
                                className={`text-[10px] px-2 py-1 rounded-lg border transition-all cursor-pointer disabled:opacity-50 ${
                                  u.status === "ativo"
                                    ? "border-white/10 bg-white/5 text-muted-foreground hover:bg-yellow-500/10 hover:text-yellow-400 hover:border-yellow-500/30"
                                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                                }`}
                                title={u.status === "ativo" ? "Desativar conta" : "Reativar conta"}
                              >
                                {u.status === "ativo" ? "Desativar" : "Ativar"}
                              </button>

                              {/* Excluir */}
                              <button
                                onClick={() => setUserToDelete(u)}
                                className="p-1 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/15 border border-transparent hover:border-red-500/30 transition-all cursor-pointer"
                                title="Excluir usuário"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    {loading ? (
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <span>Buscando usuários no Firestore...</span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Users className="h-8 w-8 text-muted-foreground/40" />
                        <p className="font-semibold text-foreground">Nenhum usuário encontrado</p>
                        <p className="text-xs text-muted-foreground">
                          {searchTerm ? `Sem resultados para "${searchTerm}"` : "Nenhum usuário cadastrado nesta categoria."}
                        </p>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Confirmação para Excluir Usuário */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[#121118] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-red-500/10 text-red-400 border border-red-500/20 shrink-0">
                <Trash2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">Excluir Usuário?</h3>
                <p className="text-xs text-muted-foreground">Essa ação removerá o registro do Firestore permanentemente.</p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Usuário:</span>
                <span className="font-bold text-foreground">{userToDelete.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">E-mail:</span>
                <span className="font-mono text-foreground">{userToDelete.email || "Sem e-mail cadastrado"}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Assinatura:</span>
                <span className="font-semibold capitalize text-primary">{userToDelete.paymentStatus}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setUserToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl border border-white/10 bg-secondary/50 hover:bg-secondary text-foreground text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-lg shadow-red-600/20 transition-all cursor-pointer disabled:opacity-50 active:scale-95"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Excluir Definitivamente</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// AUXILIAR: CONTADOR DE ARQUIVOS ARCHIVE.ORG
// ============================================================================
function ArchiveMetadataCounter({ archiveId }: { archiveId: string }) {
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!archiveId) {
      setCount(null);
      return;
    }

    const cleanId = sanitizeArchiveId(archiveId);
    if (!cleanId) return;

    setLoading(true);
    const timeout = setTimeout(() => {
      fetch(`https://archive.org/metadata/${cleanId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data && data.files) {
            const isVideoFile = (name: string) => {
              const lower = name.toLowerCase();
              return (
                lower.endsWith(".mp4") ||
                lower.endsWith(".mkv") ||
                lower.endsWith(".webm") ||
                lower.endsWith(".avi") ||
                lower.endsWith(".ogv") ||
                lower.endsWith(".m4v")
              );
            };

            const videoFiles = data.files.filter((f: any) => {
              if (!f?.name) return false;
              const lower = f.name.toLowerCase();
              if (
                lower.endsWith(".xml") ||
                lower.endsWith(".sqlite") ||
                lower.endsWith(".torrent") ||
                lower.endsWith(".png") ||
                lower.endsWith(".jpg") ||
                lower.endsWith(".json")
              ) {
                return false;
              }
              return (
                isVideoFile(f.name) ||
                f.format === "h.264" ||
                f.format === "MPEG4" ||
                f.format === "Matroska" ||
                f.format === "512Kb MPEG4" ||
                (f.format && f.format.toLowerCase().includes("video"))
              );
            });
            
            setCount(videoFiles.length);
          } else {
            setCount(0);
          }
        })
        .catch(() => setCount(0))
        .finally(() => setLoading(false));
    }, 800); // debounce de 800ms para não spammar API

    return () => clearTimeout(timeout);
  }, [archiveId]);

  if (loading) {
    return <p className="text-xs text-muted-foreground mt-2 animate-pulse flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin"/> Verificando acervo no archive.org...</p>;
  }

  if (count === null) return null;

  return (
    <p className={`text-xs mt-2 font-bold flex items-center gap-1.5 ${count > 0 ? "text-emerald-400" : "text-amber-500"}`}>
      {count > 0 ? (
        <><Check className="h-3.5 w-3.5" /> Encontrados {count} episódios/arquivos de vídeo no pacote.</>
      ) : (
        <><AlertTriangle className="h-3.5 w-3.5" /> Nenhum vídeo encontrado neste ID ou ID inválido.</>
      )}
    </p>
  );
}

// ============================================================================
// ABA DE MANUTENÇÃO: LINKS QUEBRADOS & HIGIENIZADOR DE CATÁLOGO EM 1 CLIQUE
// ============================================================================
interface BrokenLinkReport {
  id: string;
  slug: string;
  showTitle: string;
  episodeNumber: number;
  episodeTitle: string;
  reportedBy: string;
  reason?: string;
  createdAt: string;
  status: string;
}

function AdminMaintenanceTab({
  shows,
  onShowsUpdated,
  onFixReport,
  onReportsChanged,
}: {
  shows: Show[];
  onShowsUpdated: (shows: Show[]) => void;
  onFixReport?: (slug: string, episodeNumber?: number) => void;
  onReportsChanged?: () => void;
}) {
  const [reports, setReports] = useState<BrokenLinkReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [isSanitizing, setIsSanitizing] = useState(false);
  const [sanitizeProgress, setSanitizeProgress] = useState<string | null>(null);

  // Carrega lista de links quebrados do Firestore
  const loadReports = async () => {
    if (!db) {
      setLoadingReports(false);
      return;
    }
    setLoadingReports(true);
    try {
      const snap = await getDocs(collection(db, "broken_links"));
      if (!snap.empty) {
        const list: BrokenLinkReport[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            slug: data.slug || "",
            showTitle: data.showTitle || data.slug || "Sem título",
            episodeNumber: typeof data.episodeNumber === "number" ? data.episodeNumber : 1,
            episodeTitle: data.episodeTitle || `Episódio ${data.episodeNumber || 1}`,
            reportedBy: data.reportedBy || "Visitante",
            reason: data.reason || "Não especificado",
            createdAt: data.createdAt || new Date().toISOString(),
            status: data.status || "pendente",
          };
        });
        // Mais recentes primeiro
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setReports(list);
      } else {
        setReports([]);
      }
    } catch (err) {
      console.warn("Aviso ao carregar reportes:", err);
      toast.error("Erro ao carregar relatórios de links quebrados.");
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  // Excluir ou resolver reporte
  const handleDeleteReport = async (reportId: string) => {
    if (!db) return;
    try {
      await deleteDoc(doc(db, "broken_links", reportId));
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      toast.success("Reporte removido com sucesso!");
    } catch (err) {
      console.error("Erro ao deletar reporte:", err);
      toast.error("Erro ao remover o reporte.");
    }
  };

  // Higienizador do Catálogo em 1 Clique diretamente no Firestore
  const handleSanitizeCatalog = async () => {
    if (!db) {
      toast.error("Firebase Firestore não inicializado.");
      return;
    }

    const confirmed = window.confirm(
      "Deseja iniciar a higienização do acervo no Firestore? Os títulos serão padronizados em Title Case (ex: 'TORO E PANCHO' -> 'Toro e Pancho') e os anos serão extraídos para 4 dígitos."
    );
    if (!confirmed) return;

    setIsSanitizing(true);
    setSanitizeProgress("Buscando documentos do acervo no Firestore...");

    try {
      const snap = await getDocs(collection(db, "shows"));
      if (snap.empty) {
        toast.info("Nenhum documento encontrado na coleção shows.");
        setIsSanitizing(false);
        setSanitizeProgress(null);
        return;
      }

      let updatedCount = 0;
      let totalDocs = snap.docs.length;

      for (let i = 0; i < snap.docs.length; i++) {
        const d = snap.docs[i];
        const data = d.data();
        const currentTitle = data.title || "";
        const currentYear = data.year || "";

        const cleanTitle = normalizeTitle(currentTitle);
        const cleanYear = normalizeYear(currentYear).displayYear;

        const needsTitleFix = cleanTitle !== currentTitle && cleanTitle.length > 0;
        const needsYearFix = cleanYear !== currentYear && cleanYear.length > 0;

        if (needsTitleFix || needsYearFix) {
          const payload: Record<string, any> = {
            updatedAt: new Date().toISOString(),
          };
          if (needsTitleFix) payload.title = cleanTitle;
          if (needsYearFix) payload.year = cleanYear;

          await updateDoc(doc(db, "shows", d.id), payload);
          updatedCount++;
        }

        setSanitizeProgress(`Higienizando ${i + 1} de ${totalDocs} títulos...`);
      }

      // Limpa caches locais para que as alterações reflitam imediatamente
      if (typeof window !== "undefined") {
        localStorage.removeItem("nostalgiando_catalog_cache_v2");
        localStorage.removeItem("nostalgiando_all_shows");
      }

      // Recarrega catálogo
      const freshShows = await getAllShows(true);
      onShowsUpdated(freshShows);

      toast.success(
        `Higienização concluída! ${updatedCount} de ${totalDocs} títulos foram padronizados no Firestore.`
      );
      setSanitizeProgress(
        `Sucesso: ${updatedCount} títulos foram atualizados e padronizados no Firestore.`
      );
    } catch (err: any) {
      console.error("Erro na higienização do acervo:", err);
      toast.error("Erro ao higienizar acervo no Firestore: " + (err?.message || "Erro desconhecido"));
    } finally {
      setIsSanitizing(false);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header da Aba */}
      <div className="rounded-3xl border border-white/10 bg-card/80 backdrop-blur-xl p-6 sm:p-8 shadow-card">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="rounded-full bg-primary/20 px-3 py-0.5 text-xs font-black uppercase tracking-wider text-primary border border-primary/30">
                Manutenção do Acervo
              </span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Higienização & Links Quebrados
            </h2>
            <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
              Monitore episódios reportados por assinantes e padronize títulos e anos de todo o catálogo com 1 clique no Firestore.
            </p>
          </div>

          <button
            onClick={loadReports}
            className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-xs font-bold text-foreground border border-white/10 flex items-center gap-2 cursor-pointer transition-all active:scale-95"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingReports ? "animate-spin" : ""}`} />
            Atualizar Relatórios
          </button>
        </div>
      </div>

      {/* =================================================================
          SEÇÃO 1: HIGIENIZADOR EM 1 CLIQUE (DATA SANITIZER NO BANCO)
          ================================================================= */}
      <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-card via-card to-primary/5 p-6 sm:p-8 shadow-card">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <h3 className="font-display text-xl font-bold text-foreground">
                Padronização Automática em 1 Clique
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Varre todos os documentos da coleção <code className="text-primary font-mono bg-black/40 px-1.5 py-0.5 rounded">shows</code> no Firestore aplicando regras estritas de Title Case em português (preservando preposições e siglas como <em>X-Men</em> e <em>He-Man</em>) e extrai anos válidos de 4 dígitos.
            </p>

            {sanitizeProgress && (
              <div className="mt-3 p-3 rounded-2xl bg-secondary/60 border border-primary/30 text-xs text-primary font-semibold animate-pulse flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{sanitizeProgress}</span>
              </div>
            )}
          </div>

          <button
            onClick={handleSanitizeCatalog}
            disabled={isSanitizing}
            className="w-full md:w-auto min-h-[50px] px-7 py-3 rounded-2xl bg-gradient-to-r from-primary via-amber-500 to-amber-600 text-primary-foreground font-bold text-sm shadow-[0_0_20px_rgba(217,119,6,0.35)] hover:shadow-[0_0_30px_rgba(217,119,6,0.55)] transition-all hover:scale-102 active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {isSanitizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Higienizando Banco...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Padronizar Catálogo no Firestore</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* =================================================================
          SEÇÃO 2: RELATÓRIO DE LINKS QUEBRADOS (BROKEN LINKS)
          ================================================================= */}
      <div className="rounded-3xl border border-white/10 bg-card/90 backdrop-blur-xl p-6 sm:p-8 shadow-card">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-lg font-bold text-foreground">
                Episódios Reportados com Problema
              </h3>
              <p className="text-xs text-muted-foreground">
                {reports.length} {reports.length === 1 ? "reporte registrado" : "reportes registrados"}
              </p>
            </div>
          </div>
        </div>

        {loadingReports ? (
          <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs font-semibold">Carregando reportes de links...</p>
          </div>
        ) : reports.length === 0 ? (
          <div className="p-10 rounded-2xl border border-dashed border-white/10 text-center bg-secondary/20">
            <Check className="h-10 w-10 mx-auto text-emerald-400 mb-2 opacity-80" />
            <p className="text-sm font-bold text-foreground">Nenhum link quebrado reportado!</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Todos os episódios reportados foram resolvidos ou estão funcionando normalmente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-secondary/50 text-muted-foreground font-bold uppercase tracking-wider border-b border-white/10">
                <tr>
                  <th className="px-4 py-3">Desenho / Título</th>
                  <th className="px-4 py-3">Episódio</th>
                  <th className="px-4 py-3">Motivo</th>
                  <th className="px-4 py-3">Reportado por</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {reports.map((report) => (
                  <tr key={report.id} className="hover:bg-secondary/30 transition-colors">
                    <td className="px-4 py-3 font-bold text-foreground">
                      {report.showTitle}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      Ep. {report.episodeNumber} · {report.episodeTitle}
                    </td>
                    <td className="px-4 py-3 text-amber-300 font-medium">
                      {report.reason}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-[11px]">
                      {report.reportedBy}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(report.createdAt).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {onFixReport && (
                          <button
                            onClick={() => onFixReport(report.slug, report.episodeNumber)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 text-[11px] font-bold border border-amber-500/30 flex items-center gap-1 cursor-pointer transition-colors"
                            title="Abrir edição do desenho para substituir a URL"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Corrigir Link Agora</span>
                          </button>
                        )}

                        <Link
                          to="/assistir/$slug"
                          params={{ slug: report.slug }}
                          target="_blank"
                          className="px-3 py-1.5 rounded-lg bg-secondary/80 hover:bg-secondary text-foreground text-[11px] font-bold border border-white/10 flex items-center gap-1 cursor-pointer"
                          title="Abrir no player para testar"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Testar</span>
                        </Link>

                        <button
                          onClick={async () => {
                            await handleDeleteReport(report.id);
                            onReportsChanged?.();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[11px] font-bold border border-emerald-500/30 flex items-center gap-1 cursor-pointer transition-colors"
                          title="Marcar como resolvido e remover alerta"
                        >
                          <Check className="h-3 w-3" />
                          <span>Marcar como Resolvido</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


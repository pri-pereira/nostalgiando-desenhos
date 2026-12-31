import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import {
  auth,
  db,
  doc,
  onSnapshot,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from "./firebase";
import {
  createUserProfile,
  ensureUserProfile,
  isAdminEmail,
  checkIsAdmin,
  isVipActive,
  saveAdminTotpSecret,
  getAdminTotpSecret,
  resetAdminTotpSecret,
  USERS_COLLECTION,
  FREE_LIMIT_SECONDS,
  type UserProfile,
} from "./users";
import { verifyTotpCode } from "./totp";
import { ENABLE_ADMIN_2FA } from "./authConfig";

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isVip: boolean;
  is2FAVerified: boolean;
  is2FAEnabled: boolean;
  isLoading: boolean;
  isTotpConfigured: boolean;
  totpSecret: string | null;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  loginAsAdmin: (code: string) => boolean;
  verify2FA: (pinOrCode: string) => Promise<boolean>;
  confirmTotpSetup: (secret: string, code: string) => Promise<boolean>;
  resetTotp: () => Promise<void>;
  logoutAdmin: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

const ADMIN_KEY = "nostalgiando_admin_session";
const TWO_FA_SESSION_KEY = "nostalgiando_admin_2fa_ok";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isVip, setIsVip] = useState(false);
  const [is2FAVerified, setIs2FAVerified] = useState(!ENABLE_ADMIN_2FA);
  const [isTotpConfigured, setIsTotpConfigured] = useState(false);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUserProfile = async (firebaseUser: User | null) => {
    if (!firebaseUser?.uid || !firebaseUser.email) {
      setProfile(null);
      setIsVip(false);
      return;
    }
    try {
      const p = await ensureUserProfile(firebaseUser.uid, firebaseUser.email);
      setProfile(p);
      setIsVip(isVipActive(p));
    } catch (err) {
      console.warn("Aviso ao carregar perfil do usuário:", err);
    }
  };

  const refreshProfile = async () => {
    if (user) {
      await fetchUserProfile(user);
    }
  };

  // Observar estado de autenticação do Firebase
  useEffect(() => {
    if (!auth) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        fetchUserProfile(firebaseUser);
        const isMaster = await checkIsAdmin(firebaseUser.uid, firebaseUser.email);
        if (isMaster) {
          setIsAdmin(true);
          setIsVip(true);

          if (!ENABLE_ADMIN_2FA) {
            // Quando o 2FA está desabilitado temporariamente, libera o acesso direto
            setIs2FAVerified(true);
          } else {
            // Busca segredo TOTP do Firestore
            try {
              const secret = await getAdminTotpSecret(firebaseUser.uid);
              if (secret) {
                setTotpSecret(secret);
                setIsTotpConfigured(true);
              } else {
                setIsTotpConfigured(false);
              }
            } catch (err) {
              console.warn("Aviso ao carregar TOTP:", err);
            }
          }
        } else {
          setIsAdmin(false);
          setIs2FAVerified(false);
          setTotpSecret(null);
          setIsTotpConfigured(false);
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setIsVip(false);
        setIs2FAVerified(!ENABLE_ADMIN_2FA);
        setTotpSecret(null);
        setIsTotpConfigured(false);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Listener em tempo real do perfil do usuário no Firestore
  // Detecta instantaneamente quando o webhook do Asaas promove a conta para Vitalício
  useEffect(() => {
    if (!user?.uid || !db) return;

    const userDocRef = doc(db, USERS_COLLECTION, user.uid);
    const unsubProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const isMaster = isAdmin || data.role === "admin" || isAdminEmail(user.email);
        const normalizedPlan: "free" | "lifetime" | "admin" = isMaster
          ? "admin"
          : data.plan === "lifetime" || data.isVip === true
            ? "lifetime"
            : "free";

        const liveProfile: UserProfile = {
          uid: user.uid,
          email: (data.email || user.email || "").trim().toLowerCase(),
          name: data.name || user.email?.split("@")[0] || "Usuário",
          whatsapp: data.whatsapp || undefined,
          role: isMaster ? "admin" : "user",
          paymentStatus: (isMaster ? "ativo" : data.paymentStatus || "pendente") as
            | "ativo"
            | "pendente"
            | "cancelado",
          planName: isMaster
            ? "Admin Master"
            : normalizedPlan === "lifetime"
              ? "Vitalício (R$ 29,90)"
              : "Free (30 min)",
          planActivatedAt: data.planActivatedAt || undefined,
          isVip: isMaster ? true : normalizedPlan === "lifetime",
          plan: normalizedPlan,
          vipExpiresAt: null,
          freeWatchSecondsUsed:
            typeof data.freeWatchSecondsUsed === "number" ? data.freeWatchSecondsUsed : 0,
          freeLimitSeconds:
            typeof data.freeLimitSeconds === "number" ? data.freeLimitSeconds : FREE_LIMIT_SECONDS,
          lifetimePurchasedAt: data.lifetimePurchasedAt || undefined,
          createdAt: data.createdAt || new Date().toISOString(),
          lastLogin: data.lastLogin || new Date().toISOString(),
          status: (data.status as "ativo" | "inativo") || "ativo",
        };

        setProfile(liveProfile);
        setIsVip(isMaster || isVipActive(liveProfile));
      },
      (err) => {
        console.warn("Aviso no listener do perfil:", err);
      }
    );

    return () => unsubProfile();
  }, [user?.uid, user?.email, isAdmin]);

  const login = async (email: string, password: string) => {
    if (!auth) throw new Error("Firebase Auth não inicializado");
    if (ENABLE_ADMIN_2FA) {
      // Garante que o 2FA não fique pré-validado de logins anteriores
      setIs2FAVerified(false);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem(ADMIN_KEY);
        sessionStorage.removeItem(TWO_FA_SESSION_KEY);
      }
    } else {
      setIs2FAVerified(true);
    }

    const cred = await signInWithEmailAndPassword(auth, email, password);
    const userEmail = cred.user.email || email;
    const isMaster = isAdminEmail(userEmail);

    if (isMaster) {
      setIsAdmin(true);
      if (!ENABLE_ADMIN_2FA) {
        setIs2FAVerified(true);
        if (typeof window !== "undefined") {
          sessionStorage.setItem(TWO_FA_SESSION_KEY, "true");
        }
      } else {
        setIs2FAVerified(false); // Sempre exige o 2FA para o admin quando habilitado
        // Carrega o segredo TOTP do respectivo admin
        const secret = await getAdminTotpSecret(cred.user.uid);
        if (secret) {
          setTotpSecret(secret);
          setIsTotpConfigured(true);
        } else {
          setIsTotpConfigured(false);
        }
      }
    }

    // Garante que o perfil do usuário exista no Firestore
    ensureUserProfile(cred.user.uid, userEmail).catch(() => {});
  };

  const register = async (email: string, password: string) => {
    if (!auth) throw new Error("Firebase Auth não inicializado");
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const isMaster = isAdminEmail(cred.user.email);

    if (isMaster) {
      setIsAdmin(true);
    }

    // Cria documento oficial do seguidor no Firestore
    await createUserProfile(cred.user.uid, email);
  };

  const resetPassword = async (email: string) => {
    if (!auth) throw new Error("Firebase Auth não inicializado");
    const cleanEmail = email.trim().toLowerCase();
    await sendPasswordResetEmail(auth, cleanEmail);
  };

  /**
   * Valida o código do aplicativo Google Authenticator (TOTP)
   */
  const verify2FA = async (code: string): Promise<boolean> => {
    const clean = code.trim();

    // Valida pelo algoritmo RFC 6238 do Google Authenticator
    if (totpSecret) {
      const isValid = await verifyTotpCode(clean, totpSecret);
      if (isValid) {
        setIs2FAVerified(true);
        if (typeof window !== "undefined") {
          sessionStorage.setItem(TWO_FA_SESSION_KEY, "true");
        }
        return true;
      }
    }

    return false;
  };

  /**
   * Confirma a ativação inicial do 2FA escaneado via QR Code
   */
  const confirmTotpSetup = async (secret: string, code: string): Promise<boolean> => {
    const isValid = await verifyTotpCode(code, secret);
    if (!isValid) {
      return false;
    }

    if (user) {
      await saveAdminTotpSecret(user.uid, secret);
    }
    setTotpSecret(secret);
    setIsTotpConfigured(true);
    setIs2FAVerified(true);
    if (typeof window !== "undefined") {
      sessionStorage.setItem(TWO_FA_SESSION_KEY, "true");
    }
    return true;
  };

  /**
   * Permite reconfigurar o QR Code caso o admin queira
   */
  const resetTotp = async () => {
    if (user) {
      await resetAdminTotpSecret(user.uid);
    }
    setTotpSecret(null);
    setIsTotpConfigured(false);
    setIs2FAVerified(false);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(TWO_FA_SESSION_KEY);
    }
  };

  const logout = async () => {
    if (auth) {
      try {
        await firebaseSignOut(auth);
      } catch (err) {
        console.warn("Erro ao deslogar Firebase:", err);
      }
    }
    setUser(null);
    setIsAdmin(false);
    setIs2FAVerified(!ENABLE_ADMIN_2FA);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(ADMIN_KEY);
      sessionStorage.removeItem(TWO_FA_SESSION_KEY);
    }
  };

  const loginAsAdmin = (_code: string): boolean => {
    // Autenticação oficial de admin agora é exclusivamente via Firebase Auth + 2FA
    return false;
  };

  const logoutAdmin = () => {
    logout();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        isVip,
        is2FAVerified,
        is2FAEnabled: ENABLE_ADMIN_2FA,
        isLoading,
        isTotpConfigured,
        totpSecret,
        refreshProfile,
        login,
        register,
        resetPassword,
        logout,
        loginAsAdmin,
        verify2FA,
        confirmTotpSetup,
        resetTotp,
        logoutAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de um AuthProvider");
  }
  return context;
}

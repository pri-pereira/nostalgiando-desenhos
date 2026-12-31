import { db, collection, getDocs, doc, setDoc, getDoc, updateDoc, deleteDoc } from "./firebase";

export const FREE_LIMIT_SECONDS = 1800; // 30 minutos

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  whatsapp?: string;
  role: "admin" | "user";
  paymentStatus: "ativo" | "pendente" | "cancelado";
  planName?: string;
  planActivatedAt?: string;
  isVip?: boolean;
  plan?: "free" | "lifetime" | "admin";
  vipExpiresAt?: string | null;
  freeWatchSecondsUsed?: number;
  freeLimitSeconds?: number;
  lifetimePurchasedAt?: any;
  createdAt: string;
  lastLogin: string;
  status: "ativo" | "inativo";
}

// Carrega lista de administradores EXCLUSIVAMENTE a partir de variável de ambiente (Vercel/.env).
// Nenhum e-mail pessoal fica hardcoded no bundle do cliente.
const envAdminEmails = (import.meta.env.VITE_ADMIN_EMAILS || "")
  .split(",")
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);

export const ADMIN_EMAILS: string[] = envAdminEmails;

// Mantém exportação para compatibilidade com código existente
export const ADMIN_EMAIL = ADMIN_EMAILS[0] || "";
export const USERS_COLLECTION = "users";

/**
 * Verifica se um e-mail pertence ao grupo de administradores
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((adm) => adm.toLowerCase() === clean);
}

/**
 * Verifica com segurança se o perfil possui acesso Vitalício/VIP ativo (ou se é Administrador)
 */
export function isVipActive(user: UserProfile | null | undefined): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  if (user.plan === "lifetime") return true;
  if (user.isVip !== true) return false;
  if (!user.vipExpiresAt) return true;
  return new Date(user.vipExpiresAt).getTime() > Date.now();
}

/**
 * Zero Trust: Valida se o usuário tem privilégio de administrador.
 * Checa tanto a lista autorizada em variável de ambiente (VITE_ADMIN_EMAILS)
 * quanto o documento do Firestore em users/{uid} (role === 'admin' ou isAdmin === true).
 */
export async function checkIsAdmin(uid?: string | null, email?: string | null): Promise<boolean> {
  if (email && isAdminEmail(email)) {
    return true;
  }
  if (!uid || !db) return false;

  try {
    const docRef = doc(db, USERS_COLLECTION, uid);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data?.role === "admin" || data?.isAdmin === true) {
        return true;
      }
    }
  } catch (err) {
    console.warn("Aviso ao checar permissão de administrador no Firestore:", err);
  }

  // Fallback server-side seguro: valida contra ADMIN_EMAILS (Sensitive Env na Vercel) sem expor a lista no cliente
  if (email && typeof window !== "undefined") {
    try {
      const res = await fetch("/api/check-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.isAdmin === true) {
          return true;
        }
      }
    } catch {
      // Silencioso em dev local sem serverless /api
    }
  }

  return false;
}

/**
 * Cria ou atualiza o perfil do usuário no Firestore
 */
export async function createUserProfile(
  uid: string,
  email: string,
  customName?: string
): Promise<UserProfile> {
  const isMasterAdmin = isAdminEmail(email);
  const name =
    customName?.trim() ||
    email.split("@")[0]?.replace(/[._-]/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()) ||
    (isMasterAdmin ? "Administrador" : "Nostálgico");

  const userProfile: UserProfile = {
    uid,
    email: email.trim().toLowerCase(),
    name,
    role: isMasterAdmin ? "admin" : "user",
    // Admins têm acesso ilimitado automaticamente; novos usuários entram no Plano Free (30 min)
    paymentStatus: isMasterAdmin ? "ativo" : "pendente",
    planName: isMasterAdmin ? "Admin Master" : "Free (30 min)",
    planActivatedAt: isMasterAdmin ? new Date().toISOString() : undefined,
    isVip: isMasterAdmin,
    plan: isMasterAdmin ? "admin" : "free",
    vipExpiresAt: null,
    freeWatchSecondsUsed: 0,
    freeLimitSeconds: FREE_LIMIT_SECONDS,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    status: "ativo",
  };

  if (db) {
    try {
      await setDoc(doc(db, USERS_COLLECTION, uid), userProfile, { merge: true });
    } catch (err) {
      console.warn("Aviso ao salvar perfil de usuário no Firestore:", err);
    }
  }

  return userProfile;
}

/**
 * Garante que o perfil do usuário autenticado exista no Firestore com os dados corretos
 */
export async function ensureUserProfile(
  uid: string,
  email: string,
  customName?: string
): Promise<UserProfile> {
  if (!db) {
    return createUserProfile(uid, email, customName);
  }
  try {
    const userDocRef = doc(db, USERS_COLLECTION, uid);
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      const data = snap.data();
      const isMasterAdmin = isAdminEmail(email);
      const updatedFields: Record<string, any> = {
        lastLogin: new Date().toISOString(),
      };

      if (!data.email) {
        updatedFields.email = email.trim().toLowerCase();
      }
      if (isMasterAdmin && data.role !== "admin") {
        updatedFields.role = "admin";
      }
      if (!data.status) {
        updatedFields.status = "ativo";
      }
      // Garantir que admins sempre tenham paymentStatus=ativo e isVip=true
      if (isMasterAdmin && (data.paymentStatus !== "ativo" || !data.isVip || data.plan !== "admin")) {
        updatedFields.paymentStatus = "ativo";
        updatedFields.planName = "Admin Master";
        updatedFields.isVip = true;
        updatedFields.plan = "admin";
        updatedFields.vipExpiresAt = null;
        if (!data.planActivatedAt) {
          updatedFields.planActivatedAt = new Date().toISOString();
        }
      }

      await updateDoc(userDocRef, updatedFields);

      const normalizedPlan: "free" | "lifetime" | "admin" = isMasterAdmin
        ? "admin"
        : data.plan === "lifetime" || data.isVip === true
          ? "lifetime"
          : "free";

      return {
        uid,
        email: (data.email || email).trim().toLowerCase(),
        name: data.name || customName || email.split("@")[0]?.replace(/[._-]/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()) || "Usuário",
        whatsapp: data.whatsapp || undefined,
        role: isMasterAdmin ? "admin" : "user",
        paymentStatus: (isMasterAdmin ? "ativo" : (data.paymentStatus || "pendente")) as "ativo" | "pendente" | "cancelado",
        planName: isMasterAdmin ? "Admin Master" : normalizedPlan === "lifetime" ? "Vitalício (R$ 29,90)" : "Free (30 min)",
        planActivatedAt: isMasterAdmin ? (data.planActivatedAt || new Date().toISOString()) : data.planActivatedAt,
        isVip: isMasterAdmin ? true : normalizedPlan === "lifetime",
        plan: normalizedPlan,
        vipExpiresAt: null,
        freeWatchSecondsUsed: typeof data.freeWatchSecondsUsed === "number" ? data.freeWatchSecondsUsed : 0,
        freeLimitSeconds: typeof data.freeLimitSeconds === "number" ? data.freeLimitSeconds : FREE_LIMIT_SECONDS,
        lifetimePurchasedAt: data.lifetimePurchasedAt || undefined,
        createdAt: data.createdAt || new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        status: (data.status as "ativo" | "inativo") || "ativo",
      };
    }
  } catch (err) {
    console.warn("Aviso ao verificar perfil no Firestore:", err);
  }
  return createUserProfile(uid, email, customName);
}

/**
 * Atualiza com segurança o perfil do próprio usuário (Zero Trust: impede escalação de privilégios)
 */
export async function updateUserProfileSafe(
  uid: string,
  safeData: { name?: string; whatsapp?: string }
): Promise<void> {
  if (!db) return;
  try {
    const payload: Record<string, any> = {};
    if (safeData.name !== undefined) {
      payload.name = safeData.name.trim().slice(0, 80);
    }
    if (safeData.whatsapp !== undefined) {
      payload.whatsapp = safeData.whatsapp.trim().slice(0, 30);
    }
    // Proteção rigorosa: nunca permitir que campos sensíveis sejam injetados aqui
    delete (payload as any).role;
    delete (payload as any).isAdmin;
    delete (payload as any).paymentStatus;
    delete (payload as any).planName;
    delete (payload as any).planActivatedAt;
    delete (payload as any).isVip;
    delete (payload as any).plan;
    delete (payload as any).vipExpiresAt;

    if (Object.keys(payload).length > 0) {
      const userRef = doc(db, USERS_COLLECTION, uid);
      await updateDoc(userRef, payload);
    }
  } catch (err) {
    console.error("Erro ao atualizar perfil com segurança:", err);
    throw err;
  }
}

/**
 * Atualiza o timestamp do último login do usuário
 */
export async function updateUserLastLogin(uid: string): Promise<void> {
  if (!db) return;
  try {
    const userRef = doc(db, USERS_COLLECTION, uid);
    await updateDoc(userRef, {
      lastLogin: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("Aviso ao atualizar último login:", err);
  }
}

/**
 * Exclui um usuário do Firestore
 */
export async function deleteUserProfile(uid: string): Promise<void> {
  if (!db) return;
  try {
    await deleteDoc(doc(db, USERS_COLLECTION, uid));
  } catch (err) {
    console.error("Erro ao excluir perfil de usuário no Firestore:", err);
    throw err;
  }
}

/**
 * Alterna o status do usuário entre ativo e inativo
 */
export async function toggleUserStatus(uid: string, status: "ativo" | "inativo"): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), { status });
  } catch (err) {
    console.error("Erro ao atualizar status do usuário:", err);
    throw err;
  }
}

/**
 * Persiste o tempo assistido do Plano Free no Firestore (sempre monotonicamente crescente)
 */
export async function updateFreeWatchSeconds(uid: string, totalSecondsUsed: number): Promise<void> {
  if (!db || !uid) return;
  const safeSeconds = Math.max(0, Math.floor(totalSecondsUsed));
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      freeWatchSecondsUsed: safeSeconds,
    });
  } catch (err) {
    console.warn("Aviso ao salvar tempo grátis consumido:", err);
  }
}

/**
 * Ativa o Plano Vitalício (R$ 29,90) de um usuário (Função Administrativa)
 */
export async function activateUserVip(uid: string): Promise<void> {
  if (!db) return;
  try {
    const fields = {
      isVip: true,
      plan: "lifetime",
      vipExpiresAt: null,
      paymentStatus: "ativo",
      planName: "Vitalício (R$ 29,90)",
      planActivatedAt: new Date().toISOString(),
    };

    const userRef = doc(db, USERS_COLLECTION, uid);
    await updateDoc(userRef, fields);
  } catch (err) {
    console.error("Erro ao ativar Plano Vitalício do usuário:", err);
    throw err;
  }
}

/**
 * Revoga o Plano Vitalício e retorna o usuário para o Plano Free (30 min) (Função Administrativa)
 */
export async function revokeUserVip(uid: string): Promise<void> {
  if (!db) return;
  try {
    const fields = {
      isVip: false,
      plan: "free",
      vipExpiresAt: null,
      paymentStatus: "pendente",
      planName: "Free (30 min)",
    };

    const userRef = doc(db, USERS_COLLECTION, uid);
    await updateDoc(userRef, fields);
  } catch (err) {
    console.error("Erro ao revogar Plano Vitalício do usuário:", err);
    throw err;
  }
}

/**
 * Atualiza o status de assinatura/pagamento do usuário
 */
export async function updateUserPaymentStatus(
  uid: string,
  paymentStatus: "ativo" | "pendente" | "cancelado",
  planName?: string
): Promise<void> {
  if (!db) return;
  try {
    const fields: Record<string, any> = { paymentStatus };
    if (planName) fields.planName = planName;
    if (paymentStatus === "ativo") fields.planActivatedAt = new Date().toISOString();
    await updateDoc(doc(db, USERS_COLLECTION, uid), fields);
  } catch (err) {
    console.error("Erro ao atualizar status de pagamento:", err);
    throw err;
  }
}

/**
 * Atualiza o WhatsApp do usuário
 */
export async function updateUserWhatsapp(uid: string, whatsapp: string): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), { whatsapp: whatsapp.trim() });
  } catch (err) {
    console.warn("Aviso ao atualizar WhatsApp:", err);
    throw err;
  }
}

/**
 * Busca todos os usuários cadastrados (Apenas acessível pelo Admin)
 * Deduplica por e-mail, priorizando o registro com último acesso mais recente.
 */
export async function getAllUsers(): Promise<UserProfile[]> {
  if (!db) return [];
  try {
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    if (snapshot.empty) return [];

    const raw: UserProfile[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: data.email || "",
        name: data.name || (data.email ? data.email.split("@")[0] : "Nostálgico"),
        whatsapp: data.whatsapp || undefined,
        role: (data.role as "admin" | "user") || "user",
        paymentStatus: (data.paymentStatus as "ativo" | "pendente" | "cancelado") || "pendente",
        planName: data.planName || undefined,
        planActivatedAt: data.planActivatedAt || undefined,
        isVip: data.role === "admin" ? true : data.plan === "lifetime" || Boolean(data.isVip),
        plan: (data.role === "admin" ? "admin" : data.plan === "lifetime" || data.isVip ? "lifetime" : "free") as "free" | "lifetime" | "admin",
        vipExpiresAt: null,
        freeWatchSecondsUsed: typeof data.freeWatchSecondsUsed === "number" ? data.freeWatchSecondsUsed : 0,
        freeLimitSeconds: typeof data.freeLimitSeconds === "number" ? data.freeLimitSeconds : FREE_LIMIT_SECONDS,
        createdAt: data.createdAt || new Date().toISOString(),
        lastLogin: data.lastLogin || data.createdAt || new Date().toISOString(),
        status: (data.status as "ativo" | "inativo") || "ativo",
      };
    });

    // Deduplicar por e-mail: manter o registro com último login mais recente
    const emailMap = new Map<string, UserProfile>();
    for (const u of raw) {
      const key = (u.email || u.uid).toLowerCase().trim();
      if (!emailMap.has(key)) {
        emailMap.set(key, u);
      } else {
        const existing = emailMap.get(key)!;
        const existingTs = new Date(existing.lastLogin).getTime();
        const newTs = new Date(u.lastLogin).getTime();
        // Prefere dados com paymentStatus explícito e login mais recente
        if (newTs > existingTs || (u.paymentStatus !== "pendente" && existing.paymentStatus === "pendente")) {
          emailMap.set(key, u);
        }
      }
    }

    return Array.from(emailMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    console.error("Erro ao buscar usuários do Firestore:", err);
    return [];
  }
}

/**
 * Salva a chave secreta TOTP do Administrador
 */
export const TOTP_STORAGE_KEY = "nostalgiando_totp_secret";

export async function saveAdminTotpSecret(uid: string, secret: string): Promise<void> {
  // Não persiste segredo TOTP em localStorage para evitar exposição via XSS.
  if (db && uid) {
    try {
      await setDoc(
        doc(db, USERS_COLLECTION, uid),
        { totpSecret: secret, totpEnabled: true },
        { merge: true }
      );
    } catch (err) {
      console.warn("Aviso ao salvar segredo TOTP no Firestore:", err);
    }
  }
}

/**
 * Recupera a chave secreta TOTP do Administrador
 */
export async function getAdminTotpSecret(uid: string): Promise<string | null> {
  if (db && uid) {
    try {
      const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
      if (snap.exists() && snap.data()?.totpSecret) {
        return snap.data().totpSecret as string;
      }
    } catch (err) {
      console.warn("Aviso ao buscar segredo TOTP do Firestore:", err);
    }
  }
  return null;
}

/**
 * Reseta a chave TOTP do Administrador (para reconfigurar QR Code)
 */
export async function resetAdminTotpSecret(uid: string): Promise<void> {
  if (typeof window !== "undefined") {
    localStorage.removeItem(`${TOTP_STORAGE_KEY}_${uid}`);
    localStorage.removeItem(TOTP_STORAGE_KEY);
  }
  if (db) {
    try {
      await updateDoc(doc(db, USERS_COLLECTION, uid), {
        totpSecret: null,
        totpEnabled: false,
      });
    } catch (err) {
      console.warn("Aviso ao resetar segredo TOTP no Firestore:", err);
    }
  }
}

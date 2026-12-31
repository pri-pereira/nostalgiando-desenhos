/**
 * Serverless Function: POST /api/checkout-pix
 * Cria cobrança única via Pix no Asaas no valor fixo de R$ 29,90 (Plano Vitalício).
 *
 * Segurança:
 * - Valida Firebase ID Token (Authorization: Bearer <token>).
 * - Recusa se o usuário já for lifetime/admin.
 * - Preço fixo no servidor (R$ 29,90) — nunca confia em valor vindo do frontend.
 * - Registra pedido PENDING na coleção `payments` via firebase-admin.
 */

import { getAdminDb, FieldValue, verifyFirebaseToken } from "./_lib/firebaseAdmin.js";

const LIFETIME_PRICE = 29.9;
const LIFETIME_DESCRIPTION = "Nostalgiando Desenhos — Plano Vitalício (Acesso Ilimitado)";
const PENDING_REUSE_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minuto
const RATE_LIMIT_MAX_REQUESTS = 5;

// Rate limit simples em memória por UID (proteção contra rajadas na mesma instância)
const checkoutRateLimitMap = new Map();

function isRateLimited(uid) {
  const now = Date.now();
  const entry = checkoutRateLimitMap.get(uid);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    checkoutRateLimitMap.set(uid, { windowStart: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX_REQUESTS;
}

function sanitizeDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function isValidCpf(cpf) {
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

function isValidCpfOrCnpj(digits) {
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14 && !/^(\d)\1{13}$/.test(digits)) return true;
  return false;
}

function getTodayBrazilDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function asaasFetch(baseUrl, apiKey, path, options = {}) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const url = `${cleanBase}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      access_token: apiKey,
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstError = data?.errors?.[0]?.description || data?.message || `Erro Asaas (${res.status})`;
    const err = new Error(firstError);
    err.statusCode = res.status;
    throw err;
  }
  return data;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido" });
  }

  try {
    // 1. Autenticação obrigatória via Firebase ID Token
    const decodedToken = await verifyFirebaseToken(req);
    if (!decodedToken?.uid) {
      return res.status(401).json({ error: "Sessão inválida ou expirada. Faça login novamente." });
    }

    const uid = decodedToken.uid;
    const tokenEmail = (decodedToken.email || "").trim().toLowerCase();

    // 1.1 Rate limit por UID contra criação abusiva de cobranças
    if (isRateLimited(uid)) {
      return res.status(429).json({
        error: "Muitas tentativas em sequência. Aguarde 1 minuto e tente novamente.",
      });
    }

    // 2. Variáveis de ambiente do Asaas
    const asaasApiKey = process.env.ASAAS_API_KEY;
    const asaasApiUrl = process.env.ASAAS_API_URL || "https://api.asaas.com/v3";

    if (!asaasApiKey) {
      console.error("[CHECKOUT-PIX] ASAAS_API_KEY não configurada.");
      return res.status(500).json({ error: "Gateway de pagamento não configurado no servidor." });
    }

    // 3. Ler dados do corpo (apenas nome e cpfCnpj; preço é sempre fixo no servidor)
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const cpfCnpj = sanitizeDigits(body.cpfCnpj || body.cpf);

    if (!isValidCpfOrCnpj(cpfCnpj)) {
      return res.status(400).json({ error: "Informe um CPF válido para gerar o Pix." });
    }

    // 4. Verificar perfil do usuário no Firestore
    const db = getAdminDb();
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};

    if (userData.plan === "lifetime" || userData.role === "admin") {
      return res.status(400).json({
        error: "Sua conta já possui acesso Vitalício ilimitado.",
        alreadyLifetime: true,
      });
    }

    // 4.1 Reaproveitamento de cobrança PENDING recente (evita duplicação abusiva no Asaas)
    try {
      const pendingSnap = await db
        .collection("payments")
        .where("uid", "==", uid)
        .where("status", "==", "PENDING")
        .limit(5)
        .get();

      const nowMs = Date.now();
      for (const docSnap of pendingSnap.docs) {
        const pData = docSnap.data() || {};
        const createdMs = pData.createdAt?.toMillis ? pData.createdAt.toMillis() : 0;
        if (
          pData.asaasPaymentId &&
          pData.pixCopyPaste &&
          createdMs > 0 &&
          nowMs - createdMs < PENDING_REUSE_WINDOW_MS
        ) {
          let reusedQrImage = null;
          try {
            const existingQr = await asaasFetch(
              asaasApiUrl,
              asaasApiKey,
              `/payments/${encodeURIComponent(pData.asaasPaymentId)}/pixQrCode`,
              { method: "GET" }
            );
            if (existingQr?.encodedImage) {
              reusedQrImage = existingQr.encodedImage.startsWith("data:")
                ? existingQr.encodedImage
                : `data:image/png;base64,${existingQr.encodedImage}`;
            }
          } catch {
            // Se falhar ao recarregar a imagem, retorna ao menos o Copia e Cola
          }

          return res.status(200).json({
            paymentId: pData.asaasPaymentId,
            qrCodeImage: reusedQrImage,
            pixCopyPaste: pData.pixCopyPaste,
            expirationDate: pData.expirationDate || null,
            value: LIFETIME_PRICE,
            reused: true,
          });
        }
      }
    } catch (reuseErr) {
      console.warn("[CHECKOUT-PIX] Aviso ao checar cobrança pendente:", reuseErr?.message);
    }

    const customerEmail = (userData.email || tokenEmail || "").trim().toLowerCase();
    const customerName =
      (typeof body.name === "string" && body.name.trim()) ||
      userData.name ||
      decodedToken.name ||
      customerEmail.split("@")[0] ||
      "Assinante Nostalgiando";

    if (!customerEmail) {
      return res.status(400).json({ error: "E-mail do usuário não encontrado." });
    }

    // 5. Criar ou reutilizar customer no Asaas
    let asaasCustomerId = userData.asaasCustomerId || null;

    if (!asaasCustomerId) {
      const existing = await asaasFetch(
        asaasApiUrl,
        asaasApiKey,
        `/customers?cpfCnpj=${encodeURIComponent(cpfCnpj)}`,
        { method: "GET" }
      );

      if (Array.isArray(existing?.data) && existing.data.length > 0) {
        asaasCustomerId = existing.data[0].id;
      } else {
        const createdCustomer = await asaasFetch(asaasApiUrl, asaasApiKey, "/customers", {
          method: "POST",
          body: JSON.stringify({
            name: customerName.slice(0, 80),
            email: customerEmail,
            cpfCnpj,
            externalReference: uid,
            notificationDisabled: true,
          }),
        });
        asaasCustomerId = createdCustomer.id;
      }

      if (asaasCustomerId) {
        await userRef.set({ asaasCustomerId }, { merge: true });
      }
    }

    // 6. Criar cobrança única Pix de R$ 29,90 (valor fixo no backend)
    const dueDate = getTodayBrazilDate();
    const payment = await asaasFetch(asaasApiUrl, asaasApiKey, "/payments", {
      method: "POST",
      body: JSON.stringify({
        customer: asaasCustomerId,
        billingType: "PIX",
        value: LIFETIME_PRICE,
        dueDate,
        description: LIFETIME_DESCRIPTION,
        externalReference: uid,
      }),
    });

    if (!payment?.id) {
      throw new Error("Asaas não retornou o identificador da cobrança.");
    }

    // 7. Buscar QR Code e Copia e Cola
    const pixQr = await asaasFetch(
      asaasApiUrl,
      asaasApiKey,
      `/payments/${encodeURIComponent(payment.id)}/pixQrCode`,
      { method: "GET" }
    );

    const qrCodeImage = pixQr?.encodedImage
      ? pixQr.encodedImage.startsWith("data:")
        ? pixQr.encodedImage
        : `data:image/png;base64,${pixQr.encodedImage}`
      : null;
    const pixCopyPaste = pixQr?.payload || "";
    const expirationDate = pixQr?.expirationDate || null;

    if (!pixCopyPaste) {
      throw new Error("Não foi possível obter o código Pix Copia e Cola no Asaas.");
    }

    // 8. Registrar pedido pendente na coleção `payments` no Firestore
    await db.collection("payments").doc(payment.id).set({
      uid,
      email: customerEmail,
      asaasPaymentId: payment.id,
      asaasCustomerId,
      plan: "lifetime",
      value: LIFETIME_PRICE,
      status: "PENDING",
      pixCopyPaste,
      expirationDate,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return res.status(200).json({
      paymentId: payment.id,
      qrCodeImage,
      pixCopyPaste,
      expirationDate,
      value: LIFETIME_PRICE,
    });
  } catch (error) {
    console.error("[CHECKOUT-PIX ERROR]:", error?.message || error);
    const status = error?.statusCode && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500;
    return res.status(status).json({
      error: status < 500 ? error.message : "Não foi possível gerar a cobrança Pix. Tente novamente em instantes.",
    });
  }
}

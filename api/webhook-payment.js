/**
 * Serverless Function: POST /api/webhook-payment
 * Webhook seguro do Asaas para confirmação automática do Plano Vitalício (R$ 29,90).
 *
 * Segurança:
 * - Validação estrita do header `asaas-access-token` contra `process.env.ASAAS_WEBHOOK_TOKEN`
 *   usando `crypto.timingSafeEqual` ANTES de processar o body (Fail-Closed).
 * - Processa apenas eventos `PAYMENT_RECEIVED` e `PAYMENT_CONFIRMED`.
 * - Transação idempotente no Firestore: se já estiver PAID/CONFIRMED, retorna 200 OK sem duplicar.
 */

import crypto from "crypto";
import { getAdminDb, FieldValue } from "./_lib/firebaseAdmin.js";

function isTimingSafeMatch(receivedHeader, expectedSecret) {
  if (!receivedHeader || !expectedSecret) return false;
  try {
    const receivedBuffer = Buffer.from(String(receivedHeader), "utf8");
    const expectedBuffer = Buffer.from(String(expectedSecret), "utf8");
    if (receivedBuffer.length !== expectedBuffer.length) {
      return false;
    }
    return crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido" });
  }

  // 1. Validação Fail-Closed do token do Asaas ANTES de ler/processar o body
  const webhookSecret = process.env.ASAAS_WEBHOOK_TOKEN;
  const tokenHeader = req.headers["asaas-access-token"];

  if (!webhookSecret) {
    console.error("[WEBHOOK-PAYMENT] ASAAS_WEBHOOK_TOKEN não configurado no servidor.");
    return res.status(500).json({ error: "Configuração de segurança pendente no servidor." });
  }

  if (!tokenHeader || !isTimingSafeMatch(tokenHeader, webhookSecret)) {
    console.warn("[WEBHOOK-PAYMENT] Requisição rejeitada: asaas-access-token inválido ou ausente.");
    return res.status(401).json({ error: "Acesso não autorizado." });
  }

  try {
    const payload = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Payload inválido." });
    }

    const event = payload.event;
    const isConfirmedEvent = event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED";

    if (!isConfirmedEvent) {
      return res.status(200).json({ received: true, ignored: true, event: event || "unknown" });
    }

    const payment = payload.payment || {};
    const paymentId = payment.id;
    const externalReferenceUid = payment.externalReference;

    if (!paymentId) {
      return res.status(400).json({ error: "payment.id ausente no payload." });
    }

    const db = getAdminDb();
    const paymentRef = db.collection("payments").doc(paymentId);

    const txResult = await db.runTransaction(async (transaction) => {
      const paymentSnap = await transaction.get(paymentRef);
      const existingPayment = paymentSnap.exists ? paymentSnap.data() || {} : null;

      // Idempotência: se já foi confirmado/pago, não duplica ação
      if (
        existingPayment &&
        (existingPayment.status === "PAID" || existingPayment.status === "CONFIRMED")
      ) {
        return { alreadyProcessed: true, uid: existingPayment.uid || externalReferenceUid || null };
      }

      const targetUid = existingPayment?.uid || externalReferenceUid;
      if (!targetUid) {
        throw new Error("UID do usuário (externalReference) não encontrado para este pagamento.");
      }

      const userRef = db.collection("users").doc(targetUid);
      const nowIso = new Date().toISOString();

      transaction.set(
        paymentRef,
        {
          uid: targetUid,
          asaasPaymentId: paymentId,
          plan: "lifetime",
          value: typeof payment.value === "number" ? payment.value : 29.9,
          status: "PAID",
          asaasEvent: event,
          paidAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      transaction.set(
        userRef,
        {
          plan: "lifetime",
          isVip: true,
          vipExpiresAt: null,
          paymentStatus: "ativo",
          planName: "Vitalício (R$ 29,90)",
          planActivatedAt: nowIso,
          lifetimePurchasedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { alreadyProcessed: false, uid: targetUid };
    });

    console.log(
      `[WEBHOOK-PAYMENT] ${txResult.alreadyProcessed ? "Idempotente (já pago)" : "Vitalício ativado"} | paymentId=${paymentId} | uid=${txResult.uid}`
    );

    return res.status(200).json({
      received: true,
      paymentId,
      status: "PAID",
      alreadyProcessed: txResult.alreadyProcessed,
    });
  } catch (error) {
    console.error("[WEBHOOK-PAYMENT ERROR]:", error?.message || error);
    return res.status(500).json({ error: "Erro interno ao processar webhook de pagamento." });
  }
}

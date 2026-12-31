/**
 * Serverless Function: GET /api/payment-status?paymentId=...
 * Permite ao modal de Pix verificar se o pagamento já foi confirmado.
 *
 * Segurança:
 * - Valida Firebase ID Token.
 * - Previne IDOR: só retorna status se `payment.uid === token.uid`.
 */

import { getAdminDb, verifyFirebaseToken } from "./_lib/firebaseAdmin.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método não permitido" });
  }

  try {
    const decodedToken = await verifyFirebaseToken(req);
    if (!decodedToken?.uid) {
      return res.status(401).json({ error: "Não autenticado." });
    }

    const uid = decodedToken.uid;
    const paymentId = typeof req.query?.paymentId === "string" ? req.query.paymentId.trim() : "";

    if (!paymentId) {
      return res.status(400).json({ error: "Parâmetro paymentId é obrigatório." });
    }

    const db = getAdminDb();
    const [paymentSnap, userSnap] = await Promise.all([
      db.collection("payments").doc(paymentId).get(),
      db.collection("users").doc(uid).get(),
    ]);

    if (!paymentSnap.exists) {
      return res.status(404).json({ error: "Pagamento não encontrado." });
    }

    const paymentData = paymentSnap.data() || {};
    if (paymentData.uid !== uid) {
      return res.status(403).json({ error: "Acesso negado a este pagamento." });
    }

    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const isPaid = paymentData.status === "PAID" || paymentData.status === "CONFIRMED";
    const isLifetime = userData.plan === "lifetime" || userData.role === "admin" || isPaid;

    return res.status(200).json({
      paymentId,
      status: isPaid ? "PAID" : paymentData.status || "PENDING",
      isLifetime,
    });
  } catch (error) {
    console.error("[PAYMENT-STATUS ERROR]:", error?.message || error);
    return res.status(500).json({ error: "Erro ao consultar status do pagamento." });
  }
}

/**
 * Serverless Function para verificação segura de e-mail de Administrador.
 * Lê `process.env.ADMIN_EMAILS` exclusivamente no servidor (Vercel Sensitive Env),
 * sem jamais expor a lista de e-mails no bundle do cliente.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email) {
      return res.status(200).json({ isAdmin: false });
    }

    const rawList = process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || "";
    const adminEmails = rawList
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    const isAdmin = adminEmails.includes(email);
    return res.status(200).json({ isAdmin });
  } catch {
    return res.status(200).json({ isAdmin: false });
  }
}

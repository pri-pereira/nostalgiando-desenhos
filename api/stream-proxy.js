/**
 * Serverless Function: GET /api/stream-proxy?url=<encoded_url>
 * Proxy HLS seguro para contornar bloqueios de CORS e Mixed Content (http:// -> https://)
 * nos canais ao vivo (.m3u8 e segmentos .ts/.m4s).
 *
 * Segurança (Zero Trust):
 * - Proteção anti-SSRF: bloqueia IPs privados, loopback, link-local e metadados de nuvem.
 * - Restrito à origem do próprio site (evita abuso de banda por terceiros).
 * - Timeout de 12s para evitar travamento de função serverless.
 */

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
];

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || PRIVATE_HOST_PATTERNS.some((rx) => rx.test(host))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveProxyUrl(targetUrl, baseUrl) {
  try {
    const absolute = new URL(targetUrl, baseUrl).toString();
    return `/api/stream-proxy?url=${encodeURIComponent(absolute)}`;
  } catch {
    return targetUrl;
  }
}

function rewriteM3u8Manifest(manifestText, finalUpstreamUrl) {
  const lines = manifestText.replace(/\r\n/g, "\n").split("\n");
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Reescreve atributos URI="..." em tags como #EXT-X-KEY ou #EXT-X-MEDIA
      if (trimmed.startsWith("#")) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_match, uri) => {
            return `URI="${resolveProxyUrl(uri, finalUpstreamUrl)}"`;
          });
        }
        return line;
      }

      // Linha de segmento ou sub-playlist
      return resolveProxyUrl(trimmed, finalUpstreamUrl);
    })
    .join("\n");
}

function getAllowedOrigin(req) {
  const origin = req.headers?.origin || "";
  if (!origin) return null;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".vercel.app") ||
      host.includes("nostalgiando")
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

export default async function handler(req, res) {
  const allowedOrigin = getAllowedOrigin(req);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "Método não permitido" });
  }

  const rawUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
    return res.status(400).json({ error: "URL de stream inválida ou não permitida." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const upstream = await fetch(rawUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "*/*",
      },
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Servidor de origem respondeu com HTTP ${upstream.status}`,
      });
    }

    // Valida também a URL final após redirects (anti-SSRF pós-redirect)
    const finalUrl = upstream.url || rawUrl;
    if (!isSafeExternalUrl(finalUrl)) {
      return res.status(403).json({ error: "Destino de redirecionamento não permitido." });
    }

    const contentType = upstream.headers.get("content-type") || "";
    const isManifest =
      contentType.toLowerCase().includes("mpegurl") ||
      contentType.toLowerCase().includes("x-mpegurl") ||
      finalUrl.toLowerCase().includes(".m3u8") ||
      rawUrl.toLowerCase().includes(".m3u8");

    if (isManifest) {
      const text = await upstream.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = rewriteM3u8Manifest(text, finalUrl);
        res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, max-age=0");
        return res.status(200).send(rewritten);
      }
      res.setHeader("Content-Type", contentType || "text/plain; charset=utf-8");
      return res.status(200).send(text);
    }

    // Segmentos binários (.ts, .m4s, .aac, chaves)
    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.setHeader("Content-Type", contentType || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=30");
    return res.status(200).send(buffer);
  } catch (err) {
    if (err?.name === "AbortError") {
      return res.status(504).json({ error: "Timeout ao conectar no servidor do canal." });
    }
    return res.status(502).json({ error: "Falha ao obter sinal do canal." });
  } finally {
    clearTimeout(timeout);
  }
}

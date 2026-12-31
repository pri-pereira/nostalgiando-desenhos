import {
  db,
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  limit,
} from "./firebase";
import { normalizeSlug } from "./normalizeCatalog";

export type LiveStreamType = "hls" | "iframe";

export interface LiveChannel {
  id: string;
  slug: string;
  name: string;
  logo: string;
  logoUrl?: string;
  category: string;
  streamUrl: string;
  streamType: LiveStreamType;
  isActive: boolean;
  isVipOnly: boolean;
  order: number;
  epgLabel?: string;
  updatedAt?: string;
}

export interface ParsedM3uChannel {
  tempId: string;
  name: string;
  streamUrl: string;
  logoUrl: string;
  groupTitle: string;
  suggestedCategory: string;
  streamType: LiveStreamType;
}

export type StreamHealthStatus =
  | "idle"
  | "checking"
  | "online"
  | "offline"
  | "mixed-content"
  | "iframe";

export interface StreamHealthResult {
  status: StreamHealthStatus;
  reason?: string;
}

/**
 * Formata o nome do canal para exibição limpa ao usuário final no /ao-vivo,
 * removendo termos técnicos de bastidor como "[Geo-blocked]", "[Not 24/7]"
 * e resoluções como "(1080p)", "(720p)", "(480p)", "(HD)", "(SD)".
 */
export function formatChannelDisplayName(rawName: string): string {
  const cleaned = (rawName || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\(\s*(?:\d{3,4}p|hd|sd|fhd|uhd|4k)\s*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || (rawName || "Canal ao Vivo").trim();
}

/**
 * Retorna a URL do stream HLS roteada pelo proxy serverless (/api/stream-proxy)
 * para eliminar bloqueios de CORS e Mixed Content (http:// -> https://).
 */
export function getProxiedStreamUrl(streamUrl: string): string {
  const clean = (streamUrl || "").trim();
  if (!clean) return "";
  if (clean.startsWith("/api/stream-proxy")) return clean;
  return `/api/stream-proxy?url=${encodeURIComponent(clean)}`;
}

/**
 * Verifica no navegador se um stream HLS (.m3u8) realmente responde com manifesto válido
 * usando o proxy serverless (/api/stream-proxy) para contornar CORS e Mixed Content.
 */
export async function checkStreamHealth(
  streamUrl: string,
  streamType: LiveStreamType = "hls",
  timeoutMs = 8000
): Promise<StreamHealthResult> {
  const cleanUrl = (streamUrl || "").trim();
  if (!cleanUrl) {
    return { status: "offline", reason: "URL vazia" };
  }

  if (streamType === "iframe") {
    if (
      typeof window !== "undefined" &&
      window.location.protocol === "https:" &&
      cleanUrl.toLowerCase().startsWith("http://")
    ) {
      return { status: "mixed-content", reason: "HTTP inseguro (Mixed Content)" };
    }
    try {
      new URL(cleanUrl);
      return { status: "iframe", reason: "Iframe (teste visual)" };
    } catch {
      return { status: "offline", reason: "URL inválida" };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const targetUrl = getProxiedStreamUrl(cleanUrl);
    const res = await fetch(targetUrl, {
      method: "GET",
      signal: controller.signal,
    });

    if (!res.ok) {
      return { status: "offline", reason: `Erro HTTP ${res.status}` };
    }

    const text = await res.text();
    if (text.includes("#EXTM3U") || text.includes("#EXT-X-")) {
      return { status: "online", reason: "Sinal HLS válido (via Proxy)" };
    }

    return { status: "offline", reason: "Manifesto inválido" };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return { status: "offline", reason: "Timeout (sem resposta)" };
    }
    return { status: "offline", reason: "Offline ou bloqueado" };
  } finally {
    clearTimeout(timer);
  }
}

export const LIVE_CHANNELS_COLLECTION = "live_channels";
const LIVE_CHANNELS_STORAGE_KEY = "nostalgiando_live_channels_v1";

export const LIVE_CHANNEL_CATEGORIES = [
  "Todos",
  "Desenhos 24h",
  "Animes 24h",
  "Clássicos",
  "Tokusatsu",
  "Filmes Retrô",
] as const;

let cachedActiveChannels: { data: LiveChannel[]; timestamp: number } | null = null;
const LIVE_CACHE_TTL_MS = 2 * 60 * 1000;

/**
 * Retorna instantaneamente os canais ativos salvos em cache local (memória ou localStorage)
 * para abertura imediata de /ao-vivo sem esperar o Firestore (stale-while-revalidate).
 */
export function getCachedActiveLiveChannels(): LiveChannel[] {
  if (cachedActiveChannels?.data?.length) {
    return cachedActiveChannels.data;
  }
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LIVE_CHANNELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.data) && parsed.data.length > 0) {
      cachedActiveChannels = {
        data: parsed.data,
        timestamp: typeof parsed.timestamp === "number" ? parsed.timestamp : 0,
      };
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function persistActiveChannelsCache(list: LiveChannel[]) {
  const entry = { data: list, timestamp: Date.now() };
  cachedActiveChannels = entry;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LIVE_CHANNELS_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // ignore quota errors
    }
  }
}

function clearActiveChannelsCache() {
  cachedActiveChannels = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LIVE_CHANNELS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

function normalizeStreamType(rawType: unknown): LiveStreamType {
  if (rawType === "iframe" || rawType === "embed") return "iframe";
  return "hls";
}

function mapDocToChannel(id: string, data: Record<string, any>): LiveChannel {
  const logoVal = data["logoUrl"] || data["logo"] || "";
  return {
    id,
    slug: data["slug"] || id,
    name: data["name"] || "Canal Retrô",
    logo: logoVal,
    logoUrl: logoVal,
    category: data["category"] || "Desenhos 24h",
    streamUrl: data["streamUrl"] || "",
    streamType: normalizeStreamType(data["streamType"]),
    isActive: data["isActive"] !== false,
    isVipOnly: Boolean(data["isVipOnly"]),
    order: typeof data["order"] === "number" ? data["order"] : 99,
    epgLabel: data["epgLabel"] || "",
    ...(data["updatedAt"] ? { updatedAt: data["updatedAt"] } : {}),
  };
}

/**
 * Infere a categoria padrão do Nostalgiando a partir do nome ou group-title do .m3u
 */
function inferCategoryFromM3u(name: string, groupTitle: string): string {
  const haystack = `${name} ${groupTitle}`.toLowerCase();
  if (/\b(anime|animes|otaku|dragon ball|naruto|cavaleiros|one piece|yu-gi-oh|pokemon)\b/.test(haystack)) {
    return "Animes 24h";
  }
  if (/\b(tokusatsu|jaspion|changeman|jiraiya|power rangers|ultraman)\b/.test(haystack)) {
    return "Tokusatsu";
  }
  if (/\b(cl[aá]ssic|retr[oô]|anos 80|anos 90|hanna|tv globinho|bom dia|manchete|sbt)\b/.test(haystack)) {
    return "Clássicos";
  }
  if (/\b(filme|filmes|cinema|movie)\b/.test(haystack)) {
    return "Filmes Retrô";
  }
  return "Desenhos 24h";
}

/**
 * Faz o parse de um texto/arquivo .M3U ou .M3U8 (compatível com Saimo TV, iptv-org, etc.)
 */
export function parseM3uPlaylist(content: string): ParsedM3uChannel[] {
  const lines = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedM3uChannel[] = [];
  let pendingMeta: { name: string; logoUrl: string; groupTitle: string } | null = null;

  for (const line of lines) {
    if (line.startsWith("#EXTINF")) {
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(",");
      const rawName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : "";
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/i);
      const name = rawName || tvgNameMatch?.[1]?.trim() || "Canal sem nome";

      pendingMeta = {
        name,
        logoUrl: logoMatch?.[1]?.trim() || "",
        groupTitle: groupMatch?.[1]?.trim() || "",
      };
      continue;
    }

    if (line.startsWith("#")) {
      continue;
    }

    if (/^https?:\/\//i.test(line)) {
      const meta = pendingMeta || {
        name: `Canal ${results.length + 1}`,
        logoUrl: "",
        groupTitle: "",
      };
      const lowerUrl = line.toLowerCase();
      const isHls = lowerUrl.includes(".m3u8") || lowerUrl.includes("m3u8") || !lowerUrl.includes("embed");

      results.push({
        tempId: `${results.length}-${normalizeSlug(meta.name) || "ch"}`,
        name: meta.name,
        streamUrl: line,
        logoUrl: meta.logoUrl,
        groupTitle: meta.groupTitle,
        suggestedCategory: inferCategoryFromM3u(meta.name, meta.groupTitle),
        streamType: isHls ? "hls" : "iframe",
      });
      pendingMeta = null;
    }
  }

  return results;
}

/**
 * Busca apenas canais ativos para exibição pública em /ao-vivo (com limit para economia de reads).
 */
export async function fetchActiveLiveChannels(forceRefresh = false): Promise<LiveChannel[]> {
  if (typeof window === "undefined") return [];

  if (!forceRefresh && cachedActiveChannels && Date.now() - cachedActiveChannels.timestamp < LIVE_CACHE_TTL_MS) {
    return cachedActiveChannels.data;
  }

  if (!db) return [];

  try {
    const q = query(
      collection(db, LIVE_CHANNELS_COLLECTION),
      where("isActive", "==", true),
      limit(100)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapDocToChannel(d.id, d.data()))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

    persistActiveChannelsCache(list);
    return list;
  } catch (err) {
    console.warn("Aviso ao buscar canais ao vivo ativos:", err);
    return getCachedActiveLiveChannels();
  }
}

/**
 * Busca todos os canais (ativos e inativos) para gestão no painel /admin.
 */
export async function fetchAllLiveChannelsAdmin(): Promise<LiveChannel[]> {
  if (typeof window === "undefined" || !db) return [];

  try {
    const q = query(collection(db, LIVE_CHANNELS_COLLECTION), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToChannel(d.id, d.data()))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  } catch (err) {
    console.warn("Aviso ao buscar canais ao vivo no admin:", err);
    return [];
  }
}

/**
 * Cria ou atualiza um canal ao vivo no Firestore.
 */
export async function saveLiveChannel(
  channel: Omit<LiveChannel, "id"> & { id?: string }
): Promise<LiveChannel> {
  if (!db) throw new Error("Firestore não inicializado.");

  const slug = normalizeSlug(channel.slug || channel.name) || `canal-${Date.now()}`;
  const docId = channel.id || slug;
  const cleanLogo = (channel.logoUrl || channel.logo || "").trim();

  const payload: LiveChannel = {
    id: docId,
    slug,
    name: channel.name.trim(),
    logo: cleanLogo,
    logoUrl: cleanLogo,
    category: channel.category.trim() || "Desenhos 24h",
    streamUrl: channel.streamUrl.trim(),
    streamType: normalizeStreamType(channel.streamType),
    isActive: Boolean(channel.isActive),
    isVipOnly: Boolean(channel.isVipOnly),
    order: Number.isFinite(channel.order) ? channel.order : 0,
    epgLabel: (channel.epgLabel || "").trim(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, LIVE_CHANNELS_COLLECTION, docId), payload, { merge: true });
  clearActiveChannelsCache();
  return payload;
}

/**
 * Importa múltiplos canais em lote para o Firestore.
 */
export async function importLiveChannelsBatch(
  items: Array<{
    name: string;
    streamUrl: string;
    logoUrl?: string;
    category: string;
    streamType: LiveStreamType;
    isActive: boolean;
    epgLabel?: string;
  }>,
  startingOrder = 1
): Promise<number> {
  if (!db) throw new Error("Firestore não inicializado.");
  let count = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !item.name.trim() || !item.streamUrl.trim()) continue;
    await saveLiveChannel({
      slug: normalizeSlug(item.name) || `canal-${Date.now()}-${i}`,
      name: item.name,
      logo: item.logoUrl || "",
      logoUrl: item.logoUrl || "",
      category: item.category || "Desenhos 24h",
      streamUrl: item.streamUrl,
      streamType: item.streamType || "hls",
      isActive: item.isActive,
      isVipOnly: false,
      order: startingOrder + i,
      epgLabel: item.epgLabel || "",
    });
    count++;
  }

  clearActiveChannelsCache();
  return count;
}

/**
 * Remove um canal ao vivo pelo ID.
 */
export async function deleteLiveChannel(channelId: string): Promise<void> {
  if (!db) throw new Error("Firestore não inicializado.");
  await deleteDoc(doc(db, LIVE_CHANNELS_COLLECTION, channelId));
  clearActiveChannelsCache();
}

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

export type LiveStreamType = "hls" | "embed" | "mp4";

export interface LiveChannel {
  id: string;
  slug: string;
  name: string;
  logo: string;
  category: string;
  streamUrl: string;
  streamType: LiveStreamType;
  isActive: boolean;
  isVipOnly: boolean;
  order: number;
  epgLabel?: string;
  updatedAt?: string;
}

export const LIVE_CHANNELS_COLLECTION = "live_channels";

export const LIVE_CHANNEL_CATEGORIES = [
  "Todos",
  "Desenhos 24h",
  "Animes",
  "Tokusatsu",
  "Clássicos TV",
  "Filmes Retrô",
] as const;

let cachedActiveChannels: { data: LiveChannel[]; timestamp: number } | null = null;
const LIVE_CACHE_TTL_MS = 2 * 60 * 1000;

function mapDocToChannel(id: string, data: Record<string, any>): LiveChannel {
  const rawType = data["streamType"];
  return {
    id,
    slug: data["slug"] || id,
    name: data["name"] || "Canal Retrô",
    logo: data["logo"] || "",
    category: data["category"] || "Desenhos 24h",
    streamUrl: data["streamUrl"] || "",
    streamType: (["hls", "embed", "mp4"].includes(rawType) ? rawType : "hls") as LiveStreamType,
    isActive: data["isActive"] !== false,
    isVipOnly: Boolean(data["isVipOnly"]),
    order: typeof data["order"] === "number" ? data["order"] : 99,
    epgLabel: data["epgLabel"] || "",
    ...(data["updatedAt"] ? { updatedAt: data["updatedAt"] } : {}),
  };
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
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapDocToChannel(d.id, d.data()))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

    cachedActiveChannels = { data: list, timestamp: Date.now() };
    return list;
  } catch (err) {
    console.warn("Aviso ao buscar canais ao vivo ativos:", err);
    return cachedActiveChannels?.data || [];
  }
}

/**
 * Busca todos os canais (ativos e inativos) para gestão no painel /admin.
 */
export async function fetchAllLiveChannelsAdmin(): Promise<LiveChannel[]> {
  if (typeof window === "undefined" || !db) return [];

  try {
    const q = query(collection(db, LIVE_CHANNELS_COLLECTION), limit(100));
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

  const payload: LiveChannel = {
    id: docId,
    slug,
    name: channel.name.trim(),
    logo: channel.logo.trim(),
    category: channel.category.trim() || "Desenhos 24h",
    streamUrl: channel.streamUrl.trim(),
    streamType: channel.streamType,
    isActive: Boolean(channel.isActive),
    isVipOnly: Boolean(channel.isVipOnly),
    order: Number.isFinite(channel.order) ? channel.order : 0,
    epgLabel: (channel.epgLabel || "").trim(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, LIVE_CHANNELS_COLLECTION, docId), payload, { merge: true });
  cachedActiveChannels = null;
  return payload;
}

/**
 * Remove um canal ao vivo pelo ID.
 */
export async function deleteLiveChannel(channelId: string): Promise<void> {
  if (!db) throw new Error("Firestore não inicializado.");
  await deleteDoc(doc(db, LIVE_CHANNELS_COLLECTION, channelId));
  cachedActiveChannels = null;
}

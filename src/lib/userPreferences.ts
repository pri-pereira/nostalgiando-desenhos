import {
  db,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  limit,
  getAggregateFromServer,
  average,
  count,
} from "./firebase";

const LOCAL_FAVORITES_KEY = "nostalgiando_favorites";
const LOCAL_RATINGS_KEY = "nostalgiando_ratings";
const RATING_CACHE_TTL_MS = 5 * 60 * 1000;
const averageRatingCache = new Map<string, { value: number; timestamp: number }>();

// --- Favoritos --- //

export const getFavoriteShows = async (userId?: string): Promise<string[]> => {
  if (typeof window === "undefined") return [];

  // Se logado e com DB, tenta buscar da nuvem
  if (userId && db) {
    try {
      const favCol = query(collection(db, "users", userId, "favorites"), limit(100));
      const snapshot = await getDocs(favCol);
      if (!snapshot.empty) {
        return snapshot.docs.map(doc => doc.id);
      }
    } catch (e) {
      console.warn("Aviso ao buscar favoritos do Firestore (usando local fallback):", e);
    }
  }

  // Fallback para LocalStorage
  try {
    const saved = localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.error("Erro ao ler favoritos do LocalStorage:", e);
  }
  return [];
};

export const toggleFavoriteShow = async (slug: string, isFavorite: boolean, userId?: string): Promise<void> => {
  if (typeof window === "undefined") return;

  // Atualiza no LocalStorage sempre
  try {
    const current = localStorage.getItem(LOCAL_FAVORITES_KEY);
    let favs: string[] = current ? JSON.parse(current) : [];
    
    if (isFavorite) {
      if (!favs.includes(slug)) favs.push(slug);
    } else {
      favs = favs.filter(f => f !== slug);
    }
    localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(favs));
    window.dispatchEvent(new CustomEvent("favorites_updated", { detail: favs }));
  } catch (e) {
    console.error("Erro ao atualizar favoritos no LocalStorage:", e);
  }

  // Atualiza no Firestore se logado
  if (userId && db) {
    try {
      const favRef = doc(db, "users", userId, "favorites", slug);
      if (isFavorite) {
        await setDoc(favRef, { slug, savedAt: new Date().toISOString() });
      } else {
        await deleteDoc(favRef);
      }
    } catch (e) {
      console.warn("Erro ao atualizar favorito no Firestore:", e);
    }
  }
};

// --- Avaliações (Estrelas) --- //

export const getShowRating = async (slug: string, userId?: string): Promise<number | null> => {
  if (typeof window === "undefined") return null;

  // Tenta do Firestore
  if (userId && db) {
    try {
      const ratingRef = doc(db, "shows", slug, "ratings", userId);
      const snap = await getDoc(ratingRef);
      if (snap.exists()) {
        return snap.data().rating;
      }
    } catch (e) {
      console.warn("Aviso ao buscar avaliação do Firestore:", e);
    }
  }

  // Tenta do LocalStorage
  try {
    const current = localStorage.getItem(LOCAL_RATINGS_KEY);
    if (current) {
      const ratings = JSON.parse(current);
      if (ratings[slug]) return ratings[slug];
    }
  } catch (e) {
    console.error("Erro ao ler avaliações locais:", e);
  }

  return null;
};

export const getShowAverageRating = async (slug: string, forceRefresh = false): Promise<number> => {
  if (typeof window === "undefined") return 0;

  if (!forceRefresh) {
    const cached = averageRatingCache.get(slug);
    if (cached && Date.now() - cached.timestamp < RATING_CACHE_TTL_MS) {
      return cached.value;
    }
  }

  let avg = 0;
  let totalCount = 0;

  // Aggregation query server-side do Firestore (evita ler todos os docs de ratings)
  if (db) {
    try {
      const ratingsRef = collection(db, "shows", slug, "ratings");
      const aggSnap = await getAggregateFromServer(ratingsRef, {
        avgRating: average("rating"),
        totalCount: count(),
      });
      const data = aggSnap.data();
      totalCount = Number(data.totalCount || 0);
      avg = totalCount > 0 && typeof data.avgRating === "number" ? data.avgRating : 0;
    } catch (e) {
      console.warn("Aviso ao buscar média agregada do Firestore:", e);
    }
  }

  // Fallback local se não houver avaliações na nuvem
  if (totalCount === 0) {
    try {
      const current = localStorage.getItem(LOCAL_RATINGS_KEY);
      if (current) {
        const ratings = JSON.parse(current);
        if (typeof ratings[slug] === "number") {
          avg = ratings[slug];
          totalCount = 1;
        }
      }
    } catch {}
  }

  const result = totalCount > 0 ? avg : 0;
  averageRatingCache.set(slug, { value: result, timestamp: Date.now() });
  return result;
};

export const rateShow = async (slug: string, rating: number, userId?: string): Promise<void> => {
  if (typeof window === "undefined") return;

  // Salva no LocalStorage
  try {
    const current = localStorage.getItem(LOCAL_RATINGS_KEY);
    const ratings = current ? JSON.parse(current) : {};
    ratings[slug] = rating;
    localStorage.setItem(LOCAL_RATINGS_KEY, JSON.stringify(ratings));
    window.dispatchEvent(new CustomEvent("ratings_updated", { detail: { slug, rating } }));
  } catch (e) {
    console.error("Erro ao salvar avaliação local:", e);
  }

  // Salva no Firestore se logado
  if (userId && db) {
    try {
      const ratingRef = doc(db, "shows", slug, "ratings", userId);
      await setDoc(ratingRef, { 
        rating, 
        userId, 
        updatedAt: new Date().toISOString() 
      }, { merge: true });
    } catch (e) {
      console.warn("Erro ao salvar avaliação no Firestore:", e);
    }
  }
};

import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/authContext";
import {
  db,
  collection,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  type QueryDocumentSnapshot,
  type DocumentData,
} from "@/lib/firebase";
import { Send, Trash2, MessageSquare, AlertCircle, Loader2 } from "lucide-react";
import { Link } from "@tanstack/react-router";

const COMMENTS_PAGE_SIZE = 20;

interface Comment {
  id: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  text: string;
  createdAt: any;
}

interface CommentsSectionProps {
  slug: string;
}

// Utilitário para formatar texto e destacar @menções
const formatMentions = (text: string) => {
  if (!text) return null;
  const words = text.split(/(\s+)/); // divide preservando os espaços
  return words.map((word, i) => {
    if (word.startsWith("@") && word.length > 1) {
      return (
        <span key={i} className="text-primary font-semibold hover:underline cursor-pointer">
          {word}
        </span>
      );
    }
    return <span key={i}>{word}</span>;
  });
};

// Utilitário para tempo relativo (ex: "há 2 horas")
const timeAgo = (dateStr: string) => {
  if (!dateStr) return "Agora mesmo";
  const date = new Date(dateStr);
  const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
  let interval = seconds / 31536000;
  if (interval > 1) return Math.floor(interval) + " anos atrás";
  interval = seconds / 2592000;
  if (interval > 1) return Math.floor(interval) + " meses atrás";
  interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + " dias atrás";
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + " horas atrás";
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + " minutos atrás";
  return "Agora mesmo";
};

export const CommentsSection: React.FC<CommentsSectionProps> = ({ slug }) => {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mapDocToComment = (docSnap: QueryDocumentSnapshot<DocumentData>): Comment => {
    const data = docSnap.data() as Record<string, any>;
    const rawCreatedAt = data["createdAt"];
    return {
      id: docSnap.id,
      userId: data["userId"],
      userName: data["userName"] || "Usuário Anônimo",
      userPhoto: data["userPhoto"],
      text: data["text"],
      createdAt: rawCreatedAt?.toDate ? rawCreatedAt.toDate().toISOString() : rawCreatedAt,
    };
  };

  const loadComments = useCallback(
    async (cursor?: QueryDocumentSnapshot<DocumentData> | null) => {
      if (!db || !slug) return;
      const isNextPage = Boolean(cursor);
      if (isNextPage) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }

      try {
        const baseConstraints = [orderBy("createdAt", "desc"), limit(COMMENTS_PAGE_SIZE + 1)];
        const q = cursor
          ? query(collection(db, "shows", slug, "comments"), orderBy("createdAt", "desc"), startAfter(cursor), limit(COMMENTS_PAGE_SIZE + 1))
          : query(collection(db, "shows", slug, "comments"), ...baseConstraints);

        const snapshot = await getDocs(q);
        const docs = snapshot.docs;
        const pageHasMore = docs.length > COMMENTS_PAGE_SIZE;
        const pageDocs = pageHasMore ? docs.slice(0, COMMENTS_PAGE_SIZE) : docs;
        const mapped = pageDocs.map(mapDocToComment);

        setHasMore(pageHasMore);
        const last = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] ?? null : null;
        setLastDoc(last);
        setComments((prev) => (isNextPage ? [...prev, ...mapped] : mapped));
      } catch (err) {
        console.error("Erro ao carregar comentários:", err);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    setComments([]);
    setLastDoc(null);
    setHasMore(false);
    loadComments(null);
  }, [loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError("Você precisa fazer login para comentar.");
      return;
    }
    if (!newComment.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const trimmed = newComment.trim();
      const userName = user.displayName || user.email?.split("@")[0] || "Usuário";
      const docRef = await addDoc(collection(db, "shows", slug, "comments"), {
        userId: user.uid,
        userName,
        userPhoto: user.photoURL || null,
        text: trimmed,
        createdAt: serverTimestamp(),
      });
      const newItem: Comment = {
        id: docRef.id,
        userId: user.uid,
        userName,
        text: trimmed,
        createdAt: new Date().toISOString(),
        ...(user.photoURL ? { userPhoto: user.photoURL } : {}),
      };
      setComments((prev) => [newItem, ...prev]);
      setNewComment("");
    } catch (err: any) {
      console.error("Erro ao postar comentário:", err);
      setError("Não foi possível enviar o comentário. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!window.confirm("Deseja mesmo apagar este comentário?")) return;
    try {
      await deleteDoc(doc(db, "shows", slug, "comments", commentId));
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      console.error("Erro ao excluir comentário:", err);
      alert("Erro ao excluir comentário. Você tem permissão?");
    }
  };

  return (
    <div className="w-full mt-6 bg-card border border-border/50 rounded-3xl p-5 sm:p-6 shadow-card">
      <div className="flex items-center gap-2 mb-6">
        <MessageSquare className="h-5 w-5 text-primary" />
        <h3 className="font-display text-xl font-bold text-foreground">
          Comentários <span className="text-muted-foreground text-sm font-normal">({comments.length})</span>
        </h3>
      </div>

      {/* Caixa de Entrada de Novo Comentário */}
      <div className="mb-8">
        {!user ? (
          <div className="bg-secondary/30 rounded-2xl p-6 text-center border border-border/50">
            <AlertCircle className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground mb-4">Entre na sua conta para participar da conversa e deixar sua opinião.</p>
            <Link to="/login" className="inline-flex h-9 items-center justify-center rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground">
              Fazer Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex gap-3 sm:gap-4 items-start">
            <div className="w-10 h-10 rounded-full bg-secondary/80 shrink-0 overflow-hidden border border-border/50">
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || ""} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-bold text-muted-foreground text-sm uppercase">
                  {user.email?.charAt(0) || "U"}
                </div>
              )}
            </div>
            <div className="flex-1">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Adicione um comentário... (Use @ para marcar alguém)"
                className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary min-h-[80px] resize-y placeholder:text-muted-foreground/50 transition-all"
                disabled={isSubmitting}
              />
              {error && <p className="text-xs text-rose-500 mt-2">{error}</p>}
              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={!newComment.trim() || isSubmitting}
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center gap-2 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isSubmitting ? "Enviando..." : "Comentar"}
                </button>
              </div>
            </div>
          </form>
        )}

        {isLoading && comments.length === 0 && (
          <div className="flex items-center justify-center py-6 text-muted-foreground text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando comentários...
          </div>
        )}

        {hasMore && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => loadComments(lastDoc)}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-secondary/70 px-5 py-2.5 text-xs font-bold text-foreground hover:bg-secondary transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando...
                </>
              ) : (
                "Carregar mais comentários"
              )}
            </button>
          </div>
        )}
      </div>

      {/* Lista de Comentários */}
      <div className="flex flex-col gap-5 sm:gap-6">
        {comments.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">Nenhum comentário ainda. Seja o primeiro!</p>
        ) : (
          comments.map((comment) => {
            // Verifica se o usuário é o dono do comentário (ou é admin de forma simplificada: o firebase barrou deleções proibidas, mas não mostra botão se não for dono). 
            // Para admin, deixaremos a UI apagar se bater erro de permissão no server.
            const isOwner = user?.uid === comment.userId;
            
            return (
              <div key={comment.id} className="flex gap-3 sm:gap-4 animate-in fade-in duration-300">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-secondary/80 shrink-0 overflow-hidden border border-border/50">
                  {comment.userPhoto ? (
                    <img src={comment.userPhoto} alt={comment.userName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-bold text-muted-foreground text-sm uppercase">
                      {comment.userName.charAt(0)}
                    </div>
                  )}
                </div>
                
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-sm text-foreground">{comment.userName}</span>
                    <span className="text-xs text-muted-foreground">• {timeAgo(comment.createdAt)}</span>
                  </div>
                  
                  <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed break-words">
                    {formatMentions(comment.text)}
                  </p>
                  
                  <div className="mt-2 flex items-center gap-4">
                    {/* Botão de Responder fake (Placeholder para UX) */}
                    <button className="text-xs font-bold text-muted-foreground hover:text-foreground transition-colors">
                      Responder
                    </button>
                    
                    {isOwner && (
                      <button 
                        onClick={() => handleDelete(comment.id)}
                        className="text-xs font-bold text-rose-500/70 hover:text-rose-500 transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" /> Excluir
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {isLoading && comments.length === 0 && (
          <div className="flex items-center justify-center py-6 text-muted-foreground text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando comentários...
          </div>
        )}

        {hasMore && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => loadComments(lastDoc)}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-secondary/70 px-5 py-2.5 text-xs font-bold text-foreground hover:bg-secondary transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando...
                </>
              ) : (
                "Carregar mais comentários"
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// Tipos da comunidade como o servidor devolve (server/community.ts)
export interface CommunityAuthor {
  name: string;
  avatar: string | null;
  level: number;
}

export interface FeedPost {
  id: string;
  category: string;
  title: string;
  excerpt: string;
  thumb: string | null;
  hasPhoto: boolean;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isMine: boolean;
  status: "visible" | "hidden" | "removed";
  createdAt: string;
  editedAt: string | null;
  author: CommunityAuthor;
}

export interface PostDetail extends FeedPost {
  body: string;
  photo: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface CommunityComment {
  id: string;
  parentId: string | null;
  body: string | null;
  removed: boolean;
  status: string;
  likeCount: number;
  likedByMe: boolean;
  isMine: boolean;
  canDelete: boolean;
  createdAt: string;
  editedAt: string | null;
  author: CommunityAuthor;
  replies?: CommunityComment[];
}

export interface CommunityMe {
  accepted: boolean;
  banned: boolean;
  isAdmin: boolean;
}

export interface QueueItem {
  type: "post" | "comment";
  id: string;
  postId: string;
  status: string;
  title: string | null;
  text: string;
  createdAt: string;
  author: CommunityAuthor;
  reports: number;
  reasons: Record<string, number>;
  notes: string[];
}

// Tópico aberto para edição (a tela de edição lê daqui, sem novo download)
let editing: PostDetail | null = null;
export const setEditingPost = (p: PostDetail | null) => {
  editing = p;
};
export const getEditingPost = () => editing;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

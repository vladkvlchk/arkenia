/** What people say about a campaign, and who may take it away. */

import type { Address } from "./types.js";

export const COMMENT_MAX = 500;

/** As whom somebody took a comment away: who wrote it, who runs the campaign, or who looks after the site. */
export type Remover = "author" | "creator" | "moderator";

export interface Comment {
  id: number;
  campaign: Address;
  author: Address;
  body: string;
  /** The comment that began this thread. Missing on that comment itself: a thread has one level. */
  threadId?: number;
  /** The comment that this one answers. */
  replyToId?: number;
  likes: number;
  createdAt: Date;
  /** The words of a comment that was taken away are kept, and shown to nobody. */
  removedAs?: Remover;
}

/** As whom an account may take this comment away, or null when it may not. */
export function removerOf(
  comment: Pick<Comment, "author">,
  account: Address,
  creator: Address,
  moderators: readonly Address[]
): Remover | null {
  if (account === comment.author) return "author";
  if (account === creator) return "creator";
  return moderators.includes(account) ? "moderator" : null;
}

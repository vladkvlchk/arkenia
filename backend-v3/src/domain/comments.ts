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

/** Characters without a look of their own. Some turn the text around them, the others only pass for words. */
const UNSEEN = /(?!\n)[\p{Cc}\p{Cs}\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu;
const HAS_WORDS = /[^\s\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** What somebody typed, as it is kept: "" if there is nothing in it to read. */
export function readableText(typed: string): string {
  const text = typed
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/\t/g, " ")
    .replace(UNSEEN, "")
    .replace(/[^\S\n]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return HAS_WORDS.test(text) ? text : "";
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

import type { Campaign } from "@/entities/campaign";
import { truncateAddress } from "@/shared/lib/format";
import { sessions } from "@/lib/session";
import type { CommentDto, RemovedCommentDto } from "@/lib/api/client";

type Address = `0x${string}`;

export type AnyComment = CommentDto | RemovedCommentDto;

/** What a comment has to know of the campaign that it is about. */
export type CommentedCampaign = Pick<Campaign, "address" | "name" | "coverUrl" | "creator">;

/** As whom somebody can take a comment away. */
export type Remover = RemovedCommentDto["removedBy"];

export const isSame = (a: string, b: string | undefined): boolean => a.toLowerCase() === b?.toLowerCase();

/** The creator speaks for the campaign. Of everybody else only the address is known. */
export const nameOf = (author: Address, campaign: CommentedCampaign): string =>
  isSame(author, campaign.creator.address) ? campaign.name : truncateAddress(author);

/** The same rule as the server's, which has the last word. */
export function removerOf(comment: CommentDto, campaign: CommentedCampaign, viewer?: Address): Remover | undefined {
  if (!viewer) return undefined;
  if (isSame(comment.author, viewer)) return "author";
  if (isSame(campaign.creator.address, viewer)) return "creator";
  return sessions.isModerator(viewer) ? "moderator" : undefined;
}

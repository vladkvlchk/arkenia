/**
 * The log of a campaign's details: every version its creator signed, and what each one changed.
 * Believers decide on the strength of these words, so they can see when the words were changed.
 */

import { LINK_KINDS, type LinkKind } from "./links.js";
import type { Address, Details, DetailsLogLine, SignedMessage } from "./types.js";

export type DetailsField = "name" | "description" | LinkKind | "cover";

/** One version: the text under one signature, together with the cover it named. */
export interface DetailsChange {
  id: number;
  /** When the server took the text. The cover may have followed later. */
  savedAt: Date;
  issuedAt: Date;
  signer?: Address;
  /** What everyone saw until then; null for the first version. */
  before: Details | null;
  after: Details;
  /** Empty for a version that was signed, but changed nothing that can be seen. */
  changed: DetailsField[];
  proof?: SignedMessage;
}

/** Which of the details are not the same. */
export function changedFields(before: Details | null, after: Details): DetailsField[] {
  const changed: DetailsField[] = [];
  if (before?.name !== after.name) changed.push("name");
  if ((before?.description ?? "") !== after.description) changed.push("description");
  changed.push(...LINK_KINDS.filter((kind) => before?.links[kind] !== after.links[kind]));
  if (before?.coverUrl !== after.coverUrl) changed.push("cover");
  return changed;
}

/**
 * What each version changed, newest first. `lines` come oldest first. If they are not the whole log
 * (`complete` is false), nothing is known of what came before the oldest version, so that one only
 * says what the next one replaced.
 */
export function detailsChanges(lines: DetailsLogLine[], complete: boolean): DetailsChange[] {
  const changes: DetailsChange[] = [];
  let before: Details | null = null;

  for (const line of lines) {
    const after = detailsOf(line);
    const last = changes.at(-1);
    if (last && last.issuedAt.getTime() === line.issuedAt.getTime()) {
      // The same version again: its cover has arrived.
      last.after = after;
      last.changed = changedFields(last.before, after);
    } else {
      changes.push({
        id: line.id,
        savedAt: line.at,
        issuedAt: line.issuedAt,
        ...(line.signer ? { signer: line.signer } : {}),
        before,
        after,
        changed: changedFields(before, after),
        ...(line.proof ? { proof: line.proof } : {}),
      });
    }
    before = after;
  }
  return (complete ? changes : changes.slice(1)).reverse();
}

function detailsOf({ name, description, links, coverUrl }: Details): Details {
  return { name, description, links, ...(coverUrl ? { coverUrl } : {}) };
}

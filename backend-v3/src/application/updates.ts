/**
 * Updates of a campaign. People leave their money in because of these words, so each update is signed by the creator,
 * and stays as it was: nobody can change it or take it away, the creator included. A correction is another update.
 */

import { DomainError } from "../domain/errors.js";
import { readableText } from "../domain/text.js";
import type { Address, Hex } from "../domain/types.js";
import { UPDATE_MAX, type Update } from "../domain/updates.js";
import { chainAnswer } from "./chain-answer.js";
import { AUTH_MAX_AGE_MS, AUTH_MAX_AHEAD_MS, readIssuedAt } from "./issued-at.js";
import type { CampaignQueryStore, Logger, PersonalSignVerifier, UpdateStore } from "./ports.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Signing costs nothing and every update stays for good, so without a limit one script could fill the disk. */
export const UPDATES_PER_DAY = 10;

export interface PostUpdateInput {
  campaign: Address;
  body: string;
  issuedAt: string;
  signature: Hex;
}

/**
 * The exact text the creator signs. The words are the last of it: they may have lines of their own, and behind them
 * those could pass for something else.
 */
export function updateMessage(input: Omit<PostUpdateInput, "signature"> & { chainId: number }): string {
  return [
    "Arkenia campaign update",
    `chainId: ${input.chainId}`,
    `campaign: ${input.campaign.toLowerCase()}`,
    `issuedAt: ${input.issuedAt}`,
    "",
    input.body,
  ].join("\n");
}

export class Updates {
  constructor(
    private readonly campaigns: CampaignQueryStore,
    private readonly updates: UpdateStore,
    private readonly verifier: PersonalSignVerifier,
    private readonly chainId: number,
    private readonly log: Logger
  ) {}

  /** Newest first. `next` is there when there are older ones: the `before` that gives them. */
  async list(campaign: Address, limit: number, before?: number): Promise<{ updates: Update[]; next?: number }> {
    const creator = await this.creatorOf(campaign);
    const found = await this.updates.list(campaign, creator, limit + 1, before);
    const updates = found.slice(0, limit);
    const last = updates.at(-1);
    return { updates, ...(last && found.length > limit ? { next: last.id } : {}) };
  }

  async post(input: PostUpdateInput): Promise<Update> {
    const { campaign, signature } = input;
    const body = readableText(input.body);
    if (body === "" || body.length > UPDATE_MAX) {
      throw new DomainError("invalid_update", `an update has 1 to ${UPDATE_MAX} characters`);
    }
    // The proof keeps the words as they were signed, and Postgres cannot store this one.
    if (input.body.includes("\0")) {
      throw new DomainError("invalid_update", "the text contains a character that cannot be stored");
    }
    const issuedAt = readIssuedAt(input.issuedAt);
    const signer = await this.creatorOf(campaign);
    const message = updateMessage({ ...input, chainId: this.chainId });
    if (!(await chainAnswer(this.verifier.verify(signer, message, signature)))) {
      throw new DomainError("not_creator", "the signature is not from the campaign's creator");
    }

    const update = { campaign, signer, body, createdAt: new Date(), issuedAt, proof: { message, signature } };
    const { posted, isNew } = await this.updates.oneAtATime(campaign, async (updates) => {
      // The answer to the first attempt was lost. Whether it was signed again or not, nobody says this twice.
      const same = await updates.findSame(update, new Date(Date.now() - AUTH_MAX_AGE_MS - AUTH_MAX_AHEAD_MS));
      if (same) return { posted: same, isNew: false };

      const today = await updates.countSince(campaign, new Date(Date.now() - DAY_MS));
      if (today >= UPDATES_PER_DAY) {
        throw new DomainError("too_many_updates", `a campaign can have at most ${UPDATES_PER_DAY} updates a day`);
      }
      const added = await updates.add(update);
      if (!added) throw new DomainError("superseded", "there is another update from this very moment: sign again");
      return { posted: added, isNew: true };
    });
    if (isNew) this.log.info({ campaign, signer, update: posted.id }, "campaign update posted");
    return posted;
  }

  /** Updates wait for the index: before that, a re-org could hand the campaign's address to another creator. */
  private async creatorOf(address: Address): Promise<Address> {
    const campaign = await this.campaigns.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    return campaign.creator;
  }
}

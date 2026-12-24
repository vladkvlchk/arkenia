/**
 * Campaign details (name, description, links, cover) live off-chain by design: the contract stores
 * none of them. Only the campaign's creator may write them, so every write carries the creator's
 * signature over exactly what will be published.
 *
 * Text and cover travel separately. The signature names the cover by its hash, the text is stored
 * at once, and the image may arrive at any time after that: bytes that match the signed hash need
 * no further proof. A storage outage can delay a cover, but can neither lose it nor hold up the
 * text.
 */

import { createHash } from "node:crypto";
import { parseCoverChoice, sniffCoverType, type CoverChoice } from "../domain/cover.js";
import { changedFields, detailsChanges, type DetailsChange } from "../domain/details-log.js";
import { DomainError } from "../domain/errors.js";
import { isLink, LINK_KINDS, type Links } from "../domain/links.js";
import type { Address, CampaignMetadata, Hex, StoredMetadata } from "../domain/types.js";
import type {
  CampaignQueryStore,
  CampaignRegistry,
  FileStore,
  Logger,
  MetadataStore,
  PersonalSignVerifier,
} from "./ports.js";

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 500;

/**
 * How old a signature may be. This only limits how long an unused signature stays valid; it is the
 * watermark (`issuedAt` of the stored version) that stops an old message from replacing a newer
 * one. A day lets the creator's browser keep trying through an outage without asking again.
 */
export const AUTH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * How far ahead of ours the signer's clock may be. Kept short: a version stamped in the future
 * would block every later update until that moment.
 */
export const AUTH_MAX_AHEAD_MS = 10 * 60 * 1000;

/**
 * How many versions of its details a campaign may have within a day. Every version stays in the log
 * for good, and signing costs nothing, so without a limit one script could fill the disk.
 */
export const VERSIONS_PER_DAY = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

interface SignedDetails {
  chainId: number;
  campaign: Address;
  name: string;
  description: string;
  issuedAt: string;
}

/**
 * The exact text the creator signs. `chainId` and `campaign` stop a signature from being used for
 * another network or campaign. `cover` is the hash of the image, `keep` or `none`, so the creator
 * approves the picture as well as the words. It has its own first line, so a signature over this
 * text can never pass as one over the older text below, or the other way round.
 *
 * Clients that predate links sign the text without them. That is not the same as no links: what is
 * stored stays. The lines stand before the description because it is the only part that may have
 * lines of its own: behind it, a description could pass for links.
 */
export function detailsMessage(input: SignedDetails & { cover: string; links?: Links }): string {
  const { links } = input;
  return [
    "Arkenia campaign details",
    `chainId: ${input.chainId}`,
    `campaign: ${input.campaign.toLowerCase()}`,
    `name: ${input.name}`,
    ...(links ? LINK_KINDS.map((kind) => `${kind}: ${links[kind] ?? "none"}`) : []),
    `description: ${input.description}`,
    `cover: ${input.cover}`,
    `issuedAt: ${input.issuedAt}`,
  ].join("\n");
}

/** The text signed by clients that predate signed covers. Accepted until those are gone. */
export function metadataMessage(input: SignedDetails): string {
  return [
    "Arkenia campaign metadata",
    `chainId: ${input.chainId}`,
    `campaign: ${input.campaign.toLowerCase()}`,
    `name: ${input.name}`,
    `description: ${input.description}`,
    `issuedAt: ${input.issuedAt}`,
  ].join("\n");
}

/** Checks cover images and puts them into storage. */
export class CoverUploads {
  constructor(
    private readonly files: FileStore,
    private readonly maxBytes: number
  ) {}

  /** Stores the image and returns its public URL. */
  async store(campaign: Address, bytes: Buffer): Promise<string> {
    if (bytes.byteLength > this.maxBytes) {
      throw new DomainError("cover_too_large", `the cover is larger than ${this.maxBytes} bytes`);
    }
    const type = sniffCoverType(bytes);
    if (!type) throw new DomainError("unsupported_cover_type", "the cover must be a PNG, JPEG or WebP image");
    if (!this.files.enabled) {
      throw new DomainError("storage_unconfigured", "cover storage is not configured on this server");
    }
    try {
      return await this.files.putCover(campaign, bytes, type);
    } catch (cause) {
      throw new DomainError("storage_unavailable", "the cover could not be stored, try again later", { cause });
    }
  }
}

export interface PutMetadataInput {
  campaign: Address;
  name: string;
  description: string;
  issuedAt: string;
  signature: Hex;
  /** All of them: one that is not here is removed. Missing from clients that predate them. */
  links?: Links;
  /** The signed `cover` line. Missing from clients that predate it. */
  cover?: string;
  /** The image inside the same request: how those older clients send it. */
  inlineCover?: Buffer;
}

export class PutMetadata {
  constructor(
    private readonly campaigns: CampaignQueryStore,
    private readonly registry: CampaignRegistry,
    private readonly metadata: MetadataStore,
    private readonly verifier: PersonalSignVerifier,
    private readonly uploads: CoverUploads,
    private readonly chainId: number,
    private readonly log: Logger
  ) {}

  async execute(input: PutMetadataInput): Promise<StoredMetadata> {
    const { name, description } = readText(input);
    checkLinks(input.links);
    const choice = readCoverChoice(input.cover);
    const issuedAt = readIssuedAt(input.issuedAt);

    const creator = await this.creatorOf(input.campaign);
    const message = this.signedText({ ...input, name, description });
    if (!(await chainAnswer(this.verifier.verify(creator, message, input.signature)))) {
      throw new DomainError("not_creator", "the signature is not from the campaign's creator");
    }

    // Details signed by someone who is not the creator belong to a campaign that a re-org removed
    // and another one replaced at the same address. They carry no weight here.
    const found = await this.metadata.get(input.campaign);
    const stored = found && isSignedBy(found, creator) ? found : null;

    if (stored && stored.issuedAt.getTime() >= issuedAt.getTime()) {
      const same =
        stored.issuedAt.getTime() === issuedAt.getTime() &&
        stored.name === name &&
        stored.description === description &&
        LINK_KINDS.every((kind) => !input.links || stored.links[kind] === input.links[kind]) &&
        coverApplied(stored, choice);
      // The answer to the first attempt was lost on its way back. Nothing is left to do.
      if (same) return stored;
      throw new DomainError("superseded", "a newer version of these details is already stored");
    }

    const today = await this.metadata.countVersions(input.campaign, new Date(Date.now() - DAY_MS));
    if (today >= VERSIONS_PER_DAY) {
      throw new DomainError("too_many_changes", `details can change at most ${VERSIONS_PER_DAY} times a day`);
    }

    const next: StoredMetadata = {
      campaign: input.campaign,
      name,
      description,
      links: input.links ?? stored?.links ?? {},
      ...(await this.nextCover(stored, choice, input)),
      updatedAt: new Date(),
      issuedAt,
      signer: creator,
    };
    if (!(await this.metadata.put(next, { message, signature: input.signature }))) {
      throw new DomainError("superseded", "a newer version of these details is already stored");
    }
    this.log.info(
      {
        campaign: next.campaign,
        signer: creator,
        issuedAt: input.issuedAt,
        changed: changedFields(stored, next),
        awaitsCover: next.pendingCoverDigest !== undefined,
      },
      "campaign details changed"
    );
    return next;
  }

  /**
   * The index knows most campaigns. A campaign created seconds ago is read from the chain instead,
   * so its name does not have to wait for the indexer.
   */
  private async creatorOf(campaign: Address): Promise<Address> {
    const indexed = await this.campaigns.getCampaign(campaign);
    if (indexed) return indexed.creator;
    const creator = await chainAnswer(this.registry.creatorOf(campaign));
    if (!creator) throw new DomainError("unknown_campaign", `the factory has no campaign ${campaign}`);
    return creator;
  }

  /** What the creator must have signed for this request to be theirs. */
  private signedText(input: PutMetadataInput): string {
    const signed = { ...input, chainId: this.chainId };
    return input.cover === undefined ? metadataMessage(signed) : detailsMessage({ ...signed, cover: input.cover });
  }

  private async nextCover(
    stored: StoredMetadata | null,
    choice: CoverChoice,
    input: PutMetadataInput
  ): Promise<CoverState> {
    if (input.cover === undefined && input.inlineCover) {
      const coverUrl = await this.uploads.store(input.campaign, input.inlineCover);
      return { coverUrl, coverDigest: sha256(input.inlineCover) };
    }
    const current = coverState(stored);
    switch (choice.kind) {
      case "none":
        return {};
      case "keep":
        return current;
      case "set":
        // The same image is already public. Otherwise the old cover stays up until the new one is in.
        return { ...current, pendingCoverDigest: choice.digest === current.coverDigest ? undefined : choice.digest };
    }
  }
}

/**
 * Takes the image for a hash the creator has already signed. There is nothing else to check: bytes
 * with that hash are exactly what was approved, whoever sends them and however late.
 */
export class PutCover {
  constructor(
    private readonly metadata: MetadataStore,
    private readonly uploads: CoverUploads,
    private readonly log: Logger
  ) {}

  async execute(campaign: Address, bytes: Buffer): Promise<StoredMetadata> {
    const digest = sha256(bytes);
    const stored = await this.metadata.get(campaign);
    if (stored?.coverDigest === digest) return stored; // a repeat: the first answer was lost
    if (stored?.pendingCoverDigest !== digest) throw mismatch();

    const coverUrl = await this.uploads.store(campaign, bytes);
    const attached = await this.metadata.attachCover(campaign, digest, coverUrl);
    if (attached) this.log.info({ campaign, digest, coverUrl }, "campaign cover changed");
    const after = await this.metadata.get(campaign);
    if (after && (attached || after.coverDigest === digest)) return after;
    throw mismatch(); // the creator signed a different cover while this one was uploading
  }
}

/** The details to show for one campaign, with a name made from the address when none are stored. */
export class GetMetadata {
  constructor(
    private readonly campaigns: CampaignQueryStore,
    private readonly metadata: MetadataStore
  ) {}

  async execute(campaign: Address): Promise<CampaignMetadata> {
    const [stored, indexed] = await Promise.all([
      this.metadata.get(campaign),
      this.campaigns.getCampaign(campaign),
    ]);
    return visibleDetails(campaign, stored, indexed?.creator);
  }
}

/** What has happened to the details of one campaign, newest first. */
export class GetDetailsHistory {
  constructor(
    private readonly campaigns: CampaignQueryStore,
    private readonly metadata: MetadataStore
  ) {}

  /** `complete` is false when there are older versions than these. */
  async execute(campaign: Address, limit: number): Promise<{ changes: DetailsChange[]; complete: boolean }> {
    const [lines, indexed] = await Promise.all([
      this.metadata.readLog(campaign, limit + 1),
      this.campaigns.getCampaign(campaign),
    ]);
    const complete = lines.length <= limit;
    const byCreator = indexed ? lines.filter((line) => isSignedBy(line, indexed.creator)) : lines;
    return { changes: detailsChanges(byCreator, complete), complete };
  }
}

/**
 * What everyone may see. Stored details count only while their signer is the campaign's creator:
 * details are accepted before the campaign's block is final, and if that block is dropped, another
 * creator's campaign can end up at the same address.
 */
export function visibleDetails(
  campaign: Address,
  stored: StoredMetadata | null,
  creator: Address | undefined
): CampaignMetadata {
  if (stored && (!creator || isSignedBy(stored, creator))) return stored;
  const short = `${campaign.slice(0, 6)}…${campaign.slice(-4)}`;
  return { campaign, name: `Campaign ${short}`, description: "", links: {}, updatedAt: new Date(0) };
}

// ─────────────────────────── helpers ───────────────────────────

type CoverState = Pick<StoredMetadata, "coverUrl" | "coverDigest" | "pendingCoverDigest">;

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

const mismatch = () => new DomainError("cover_mismatch", "this image is not the cover the creator signed");

function isSignedBy({ signer }: Pick<StoredMetadata, "signer">, creator: Address): boolean {
  // Rows from before the signer was recorded were only ever accepted from the creator.
  return !signer || signer.toLowerCase() === creator.toLowerCase();
}

function coverState(stored: StoredMetadata | null): CoverState {
  return {
    coverUrl: stored?.coverUrl,
    coverDigest: stored?.coverDigest,
    pendingCoverDigest: stored?.pendingCoverDigest,
  };
}

function coverApplied(stored: StoredMetadata, choice: CoverChoice): boolean {
  switch (choice.kind) {
    case "keep":
      return true;
    case "none":
      return !stored.coverUrl && !stored.pendingCoverDigest;
    case "set":
      return choice.digest === stored.coverDigest || choice.digest === stored.pendingCoverDigest;
  }
}

function readText(input: { name: string; description: string }): { name: string; description: string } {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length === 0 || name.length > NAME_MAX) {
    throw new DomainError("invalid_metadata", `the name must be 1 to ${NAME_MAX} characters long`);
  }
  // A line break here could make one signed text readable as two different name/description pairs.
  if (/[\r\n]/.test(name)) throw new DomainError("invalid_metadata", "the name must be a single line");
  if (description.length > DESCRIPTION_MAX) {
    throw new DomainError("invalid_metadata", `the description must be at most ${DESCRIPTION_MAX} characters long`);
  }
  // Postgres cannot store NUL. Left to the database, it is a 500 that a client retries for ever.
  if (name.includes("\0") || description.includes("\0")) {
    throw new DomainError("invalid_metadata", "the text contains a character that cannot be stored");
  }
  return { name, description };
}

function checkLinks(links: Links = {}): void {
  for (const kind of LINK_KINDS) {
    const link = links[kind];
    if (link !== undefined && !isLink(kind, link)) {
      throw new DomainError("invalid_metadata", `the ${kind} link is not an address of that kind`);
    }
  }
}

function readCoverChoice(line: string | undefined): CoverChoice {
  if (line === undefined) return { kind: "keep" };
  const choice = parseCoverChoice(line);
  if (!choice) throw new DomainError("invalid_metadata", "cover must be keep, none or sha256:<64 hex digits>");
  return choice;
}

function readIssuedAt(value: string): Date {
  const issuedAt = new Date(value);
  const age = Date.now() - issuedAt.getTime();
  if (Number.isNaN(age)) throw new DomainError("stale_auth", "issuedAt must be an ISO-8601 time");
  if (age > AUTH_MAX_AGE_MS || age < -AUTH_MAX_AHEAD_MS) {
    throw new DomainError("stale_auth", "the signature is too old, or stamped in the future: sign again");
  }
  return issuedAt;
}

/** Tells "the chain did not answer" apart from "the chain said no". */
async function chainAnswer<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (cause) {
    throw new DomainError("chain_unavailable", "the chain cannot be read right now, try again later", { cause });
  }
}

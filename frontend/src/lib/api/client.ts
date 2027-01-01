/**
 * Typed client for the V3 backend (backend-v3, mounted at /api/v3/*). One generic `request`
 * helper; every endpoint returns the same DTO shapes the presentational entities already use,
 * so wiring changes no displayed value. Failures throw ApiError — the react-query hooks that
 * call these degrade gracefully to on-chain reads.
 */
import { API_V3_URL } from "@/shared/config";
import type { ActivityItem, Campaign, Cohort } from "@/entities/campaign";
import { LINK_KINDS, type LinkKind, type Links } from "@/entities/campaign/links";

type Addr = `0x${string}`;

/** What an account has in one campaign. Profile-only, not a presentational entity. */
export interface AccountPosition {
  campaignAddress: Addr;
  campaignName: string;
  status: "open" | "returning";
  refundable: number;
  accrued: number;
  totalClaimable: number;
  cohorts: { index: number; shares: number; claimable: number }[];
}

/** GET /accounts/:address/positions */
export interface AccountPositions {
  positions: AccountPosition[];
  /** All the profit the account has ever taken out. A server that is not up to date does not say. */
  claimed?: number;
}

/** An account that has money in a campaign now. */
export interface HolderDto {
  account: Addr;
  /** In the pool. */
  refundable: number;
  /** At work, in all rounds together. */
  shares: number;
  claimable: number;
  claimed: number;
  /** Of all the money in the campaign, from 0 to 1. */
  part: number;
}

/** GET /campaigns/:address/holders */
export interface HoldersDto {
  /** The largest ones, the largest first. */
  holders: HolderDto[];
  total: number;
  /** How many of all have money in the pool. The next round takes a part of it from each. */
  inPool: number;
}

export interface CommentDto {
  id: string;
  createdAt: string;
  author: Addr;
  /** Has money in the campaign now. */
  byHolder: boolean;
  byCreator: boolean;
  body: string;
  likes: number;
  /** By the account that asks. */
  liked: boolean;
  /** Of a reply: what it answers. */
  replyTo?: { id: string; author: Addr };
  removedBy?: undefined;
}

/** What is left of a comment that was taken away. */
export interface RemovedCommentDto {
  id: string;
  createdAt: string;
  removedBy: "author" | "creator" | "moderator";
}

/** A comment and the first of its replies, oldest first. */
export type ThreadDto = (CommentDto | RemovedCommentDto) & {
  replies: (CommentDto | RemovedCommentDto)[];
  replyCount: number;
};

export type CommentSort = "newest" | "oldest" | "top";

/** Which comments somebody reads, and who that is. */
interface CommentReader {
  holdersOnly: boolean;
  account?: Addr;
}

/** GET /campaigns/:address/comments */
export interface CommentsDto {
  comments: ThreadDto[];
  /** Comments and replies of the campaign, whatever was asked for. */
  total: number;
  /** The cursor of the next page, if there is one. */
  next?: string;
}

/** GET /comments/:id/replies */
export interface RepliesDto {
  replies: (CommentDto | RemovedCommentDto)[];
  next?: string;
}

/** What the creator has told the investors. Nobody can change it later. */
export interface UpdateDto {
  id: string;
  createdAt: string;
  body: string;
}

/** GET /campaigns/:address/updates */
export interface UpdatesDto {
  /** Newest first. */
  updates: UpdateDto[];
  /** What to ask for the page after this one with, if there is one. */
  next?: string;
}

export interface SignedUpdate {
  body: string;
  issuedAt: string;
  signature: Addr;
}

/** What a wallet gets for signing in. The token writes comments, and can do nothing else. */
export interface SessionDto {
  token: string;
  account: Addr;
  expiresAt: string;
  /** Looks after the site: may take away any comment. */
  moderator: boolean;
}

/** The signed order struct a taker feeds verbatim to CampaignV4.fillOrder. */
export interface SignedOrderDto {
  maker: Addr;
  isSell: boolean;
  cohortId: string;
  shareAmount: string;
  usdcAmount: string;
  nonce: string;
  deadline: string;
  accRay: string;
}

export interface ApiOrder {
  id: string;
  campaignAddress: Addr;
  cohortIndex: number;
  side: "bid" | "ask";
  price: number;
  size: number;
  filled: number;
  remaining: number;
  status: string;
  maker: Addr;
  placedAt: string;
  deadline: string;
  fill: { order: SignedOrderDto; signature: Addr };
}

export interface ApiTrade {
  id: string;
  side: "bid" | "ask";
  price: number;
  size: number;
  at: string;
  cohortIndex: number;
  maker: Addr;
  taker: Addr;
  txHash: Addr;
}

export interface ApiOrderBook {
  book: {
    campaignAddress: Addr;
    cohortIndex?: number;
    bids: { price: number; size: number }[];
    asks: { price: number; size: number }[];
    lastPrice?: number;
  };
  orders: ApiOrder[];
  trades: ApiTrade[];
}

export interface CampaignMetadataDto {
  campaignAddress: Addr;
  name: string;
  description: string;
  /** Empty for none. A server that does not know links does not say. */
  links?: Links;
  coverUrl?: string;
  /** ISO-8601; epoch (1970) marks a derived fallback, not a stored record. */
  updatedAt: string;
  /** When the stored version was signed. The next version has to be signed later than this. */
  issuedAt?: string;
  /** The creator has signed a cover whose image has not reached the server yet. */
  coverPending?: boolean;
}

export type DetailsField = "name" | "description" | LinkKind | "cover";

interface DetailsSnapshot {
  name: string;
  description: string;
  links?: Links;
  coverUrl?: string;
}

/** One version of a campaign's details, as the creator signed it. */
export interface DetailsChangeDto {
  id: string;
  savedAt: string;
  /** Empty when the version changed nothing that can be seen, such as the same text signed twice. */
  changed: DetailsField[];
  /** What it replaced; null for the first version. */
  before: DetailsSnapshot | null;
  after: DetailsSnapshot;
}

/** Name, description, links and the choice of cover, signed by the campaign's creator. */
export interface SignedDetails {
  name: string;
  description: string;
  /** All of them: one that is not here is removed. Without any of this, the stored ones stay. */
  links?: Links;
  /** `sha256:<hex>` of the image, `keep` or `none`. */
  cover: string;
  issuedAt: string;
  signature: Addr;
}

/** Backend `Campaign` carries one extra field beyond the presentational entity. */
export type ApiCampaign = Campaign & { lifetimeDeposited?: number };
/** Activity rows carry their source campaign address. */
export type ApiActivityItem = ActivityItem & { campaignAddress: Addr };

/** Every failed request ends up as one of these, whatever went wrong. `status` is 0 if nothing answered. */
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    /** It was only a question, so nothing can have changed on the server, whatever became of it. */
    public isRead = false
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Without a limit, a server that accepts a connection and then says nothing holds a request, and
// whatever is drawn from it, for as long as the browser likes.
const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 15_000;
/** Long enough for 5 MB over a slow phone connection. */
const UPLOAD_TIMEOUT_MS = 180_000;

/** How to ask: how long to wait, and on our own server also for how long an answer is kept. */
export type ReadInit = RequestInit & { timeout?: number };

async function request<T>(path: string, init: ReadInit = {}): Promise<T> {
  const { timeout = init.method ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS, ...rest } = init;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  const failed = (code: string, message: string, status = 0) => new ApiError(code, message, status, !init.method);
  const unanswered = () =>
    abort.signal.aborted
      ? failed("timeout", "The server did not answer in time")
      : failed("network_error", "The server could not be reached");

  try {
    let res: Response;
    try {
      res = await fetch(`${API_V3_URL}${path}`, {
        ...rest,
        // A content type on a request without a body would make the browser ask the server for
        // permission first (a CORS preflight), doubling every read.
        headers: {
          ...(typeof rest.body === "string" ? { "content-type": "application/json" } : {}),
          ...(rest.headers ?? {}),
        },
        signal: abort.signal,
      });
    } catch {
      throw unanswered();
    }

    let body: unknown = null;
    try {
      body = await res.json();
    } catch (e) {
      // Not JSON is dealt with below. Anything else means the connection broke halfway.
      if (!(e instanceof SyntaxError)) throw unanswered();
    }

    if (!res.ok) {
      const err = (body as { error?: { code?: string; message?: string } } | null)?.error ?? {};
      throw failed(err.code ?? `http_${res.status}`, err.message ?? res.statusText, res.status);
    }
    // A login page of a public network answers 200 with HTML.
    if (body === null) throw failed("bad_response", "The answer did not come from our server", res.status);
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The exact string the creator personal-signs to change a campaign's details. Must match backend-v3
 * `detailsMessage()` byte for byte, with name and description trimmed on both sides.
 */
export function buildDetailsMessage(
  input: { chainId: number; campaign: Addr } & Omit<SignedDetails, "signature">
): string {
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

/**
 * The exact string the creator personal-signs to post an update. Must match backend-v3 `updateMessage()` byte for
 * byte. The words come last, because they may have lines of their own.
 */
export function buildUpdateMessage(input: { chainId: number; campaign: Addr } & Omit<SignedUpdate, "signature">): string {
  return [
    "Arkenia campaign update",
    `chainId: ${input.chainId}`,
    `campaign: ${input.campaign.toLowerCase()}`,
    `issuedAt: ${input.issuedAt}`,
    "",
    input.body,
  ].join("\n");
}

/** "?a=1&b=2", of what is given. */
function query(params: Record<string, string | number | undefined>): string {
  const given = Object.entries(params).flatMap(([key, value]) => (value === undefined ? [] : [[key, `${value}`]]));
  return given.length > 0 ? `?${new URLSearchParams(given)}` : "";
}

const readBy = ({ holdersOnly, account }: CommentReader) => ({ holders: holdersOnly ? "only" : undefined, account });

const signedIn = (token: string) => ({ authorization: `Bearer ${token}` });

const COMMENTS_LIMIT = 10;
/** As many as the server gives at once: whoever wants more replies than the first ones wants them all. */
const REPLIES_LIMIT = 50;

export const api = {
  listCampaigns: () => request<{ campaigns: ApiCampaign[] }>(`/campaigns`).then((r) => r.campaigns),
  getCampaign: (address: Addr, account?: Addr) =>
    request<{ campaign: ApiCampaign; cohorts: Cohort[] }>(
      `/campaigns/${address}${account ? `?account=${account}` : ""}`
    ),
  campaignActivity: (address: Addr, limit = 50) =>
    request<{ activity: ApiActivityItem[] }>(
      `/campaigns/${address}/activity?limit=${limit}`
    ).then((r) => r.activity),
  campaignHolders: (address: Addr, limit: number) =>
    request<HoldersDto>(`/campaigns/${address}/holders?limit=${limit}`),
  accountPositions: (address: Addr) => request<AccountPositions>(`/accounts/${address}/positions`),
  /** The live ones that it has placed, in all campaigns. */
  accountOrders: (address: Addr) =>
    request<{ orders: ApiOrder[] }>(`/accounts/${address}/orders`).then((r) => r.orders),
  accountActivity: (address: Addr, limit = 50) =>
    request<{ activity: ApiActivityItem[] }>(
      `/accounts/${address}/activity?limit=${limit}&include=orders`
    ).then((r) => r.activity),
  orderBook: (address: Addr, cohort?: number) =>
    request<ApiOrderBook>(`/campaigns/${address}/orders${cohort ? `?cohort=${cohort}` : ""}`),
  metadata: (address: Addr, init?: ReadInit) =>
    request<{ metadata: CampaignMetadataDto }>(`/campaigns/${address}/metadata`, init).then(
      (r) => r.metadata
    ),
  /** Newest first. `complete` is false when there are older versions than these. */
  detailsHistory: (address: Addr) =>
    request<{ history: DetailsChangeDto[]; complete: boolean }>(`/campaigns/${address}/metadata/history`),
  submitOrder: (address: Addr, order: SignedOrderDto, signature: Addr) =>
    request<{ order: ApiOrder }>(`/campaigns/${address}/orders`, {
      method: "POST",
      body: JSON.stringify({ order, signature }),
    }).then((r) => r.order),
  /** The stored details plus the server's clock, for stamping the next version of them. */
  detailsForSigning: (address: Addr, timeout: number) =>
    request<{ metadata: CampaignMetadataDto; serverTime?: string }>(`/campaigns/${address}/metadata`, {
      timeout,
    }),
  /** Publishes the words and the links. Safe to repeat: the same signed request is never an error. */
  saveDetails: (address: Addr, details: SignedDetails) =>
    request<{ metadata: CampaignMetadataDto }>(`/campaigns/${address}/metadata`, {
      method: "PUT",
      body: JSON.stringify(details),
    }).then((r) => r.metadata),
  /** Publishes the image whose hash the creator has signed. Safe to repeat, and needs no signature. */
  uploadCover: (address: Addr, bytes: ArrayBuffer, type: string) =>
    request<{ metadata: CampaignMetadataDto }>(`/campaigns/${address}/cover`, {
      method: "PUT",
      body: bytes,
      headers: { "content-type": type },
      timeout: UPLOAD_TIMEOUT_MS,
    }).then((r) => r.metadata),
  comments: (address: Addr, { sort, cursor, ...reader }: CommentReader & { sort: CommentSort; cursor?: string }) =>
    request<CommentsDto>(
      `/campaigns/${address}/comments${query({ limit: COMMENTS_LIMIT, sort, ...readBy(reader), cursor })}`
    ),
  /** All the replies to a comment, page by page. `after` is the last one of the page before. */
  replies: (id: string, { after, ...reader }: CommentReader & { after?: string }) =>
    request<RepliesDto>(`/comments/${id}/replies${query({ limit: REPLIES_LIMIT, ...readBy(reader), after })}`),
  updates: (address: Addr, before?: string) => request<UpdatesDto>(`/campaigns/${address}/updates${query({ before })}`),
  /** Safe to repeat for a day: the same words are the same update. */
  postUpdate: (address: Addr, update: SignedUpdate) =>
    request<{ update: UpdateDto }>(`/campaigns/${address}/updates`, {
      method: "POST",
      body: JSON.stringify(update),
    }).then((r) => r.update),
  signIn: (message: string, signature: Addr) =>
    request<SessionDto>("/session", { method: "POST", body: JSON.stringify({ message, signature }) }),
  signOut: (token: string) => request<unknown>("/session", { method: "DELETE", headers: signedIn(token) }),
  /** Safe to repeat for a while: the same words in the same place are the same comment. */
  postComment: (token: string, address: Addr, body: string, replyTo?: string) =>
    request<{ comment: CommentDto }>(`/campaigns/${address}/comments`, {
      method: "POST",
      body: JSON.stringify({ body, replyTo }),
      headers: signedIn(token),
    }).then((r) => r.comment),
  removeComment: (token: string, id: string) =>
    request<{ removedBy: string }>(`/comments/${id}`, { method: "DELETE", headers: signedIn(token) }),
  likeComment: (token: string, id: string, liked: boolean) =>
    request<{ likes: number; liked: boolean }>(`/comments/${id}/like`, {
      method: liked ? "PUT" : "DELETE",
      headers: signedIn(token),
    }),
};

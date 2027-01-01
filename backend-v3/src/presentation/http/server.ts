/**
 * HTTP presentation — a Fastify server assembled from injected use cases.
 * Versioned under /api/v3. Request/response shapes are documented in README.md;
 * DTOs conform to the frontend's presentational types.
 */

import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import { ZodError } from "zod";
import type { Comments } from "../../application/comments.js";
import type { GetAccountOrders, GetOrderBook, SubmitOrder } from "../../application/orders.js";
import type { GetDetailsHistory, GetMetadata, PutCover, PutMetadata } from "../../application/metadata.js";
import type { Queries } from "../../application/queries.js";
import type { Logger } from "../../application/ports.js";
import type { Sessions } from "../../application/sessions.js";
import type { Updates } from "../../application/updates.js";
import { DomainError, type DomainErrorCode } from "../../domain/errors.js";
import { makeDto } from "./dto.js";
import { registerAccountRoutes } from "./routes/accounts.js";
import { registerCampaignRoutes } from "./routes/campaigns.js";
import { registerCommentRoutes } from "./routes/comments.js";
import { registerMetadataRoutes } from "./routes/metadata.js";
import { registerOrderRoutes } from "./routes/orders.js";
import { registerSessionRoutes } from "./routes/session.js";
import { registerUpdateRoutes } from "./routes/updates.js";

export interface HttpDeps {
  queries: Queries;
  submitOrder: SubmitOrder;
  getOrderBook: GetOrderBook;
  getAccountOrders: GetAccountOrders;
  putMetadata: PutMetadata;
  putCover: PutCover;
  getMetadata: GetMetadata;
  getDetailsHistory: GetDetailsHistory;
  sessions: Sessions;
  comments: Comments;
  updates: Updates;
  /** Ops probe: whether uploaded covers have somewhere to go. */
  coverStorage: boolean;
  /** Ops probe: last indexed block (null before the first batch). */
  indexerStatus: () => Promise<{ lastIndexedBlock: bigint | null }>;
  chainId: number;
  tokenDecimals: number;
  maxCoverBytes: number;
  /** The sites that may use this API from a browser. Null: any site. */
  origins: readonly string[] | null;
  log: Logger;
}

const STATUS_BY_CODE: Record<DomainErrorCode, number> = {
  invalid_maker: 400,
  invalid_amount: 400,
  unknown_cohort: 400,
  too_many_shares: 400,
  unknown_campaign: 404,
  order_expired: 400,
  stale_order: 409,
  unknown_payout: 409,
  nonce_invalidated: 409,
  duplicate_order: 409,
  duplicate_nonce: 409,
  invalid_signature: 401,
  not_creator: 403,
  stale_auth: 401,
  superseded: 409,
  too_many_changes: 429,
  invalid_metadata: 400,
  invalid_sign_in: 400,
  signed_out: 401,
  invalid_comment: 400,
  unknown_comment: 404,
  not_allowed: 403,
  too_many_comments: 429,
  invalid_update: 400,
  too_many_updates: 429,
  too_many_requests: 429,
  cover_mismatch: 409,
  cover_too_large: 413,
  unsupported_cover_type: 415,
  storage_unconfigured: 503,
  storage_unavailable: 503,
  chain_unavailable: 503,
};

/** How long a browser may remember that a cross-origin request is allowed. */
const PREFLIGHT_MAX_AGE_S = 24 * 60 * 60;

export function buildServer(deps: HttpDeps): FastifyInstance {
  // nginx is on this machine and says who asks. From anywhere else, nobody is believed about that.
  const app = Fastify({ logger: false, bodyLimit: 1024 * 1024, trustProxy: "loopback" });
  const dto = makeDto(deps.tokenDecimals);

  void app.register(cors, {
    origin: deps.origins ? [...deps.origins] : true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    maxAge: PREFLIGHT_MAX_AGE_S,
  });
  void app.register(multipart, {
    limits: { fileSize: deps.maxCoverBytes, files: 1, fields: 8 },
  });
  // Only for the routes that name a limit. It is counted by address: enough for IPv4, but whoever has IPv6 has
  // a whole network of addresses.
  void app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new DomainError("too_many_requests", "too many requests, try again in a minute"),
  });

  app.setErrorHandler((err, req, reply) => {
    // What was refused, and why: the other half of the log of changes.
    const refused = (code: string, message: string) => {
      if (req.method !== "GET") deps.log.warn({ code, method: req.method, url: req.url }, `refused: ${message}`);
    };
    if (err instanceof DomainError) {
      const status = STATUS_BY_CODE[err.code];
      if (status >= 500 && err.cause) deps.log.error({ err: err.cause, url: req.url, code: err.code }, err.message);
      else refused(err.code, err.message);
      return reply.status(status).send({ error: { code: err.code, message: err.message } });
    }
    if (err instanceof ZodError) {
      refused("invalid_request", err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "));
      return reply.status(400).send({
        error: { code: "invalid_request", message: "request validation failed", issues: err.issues },
      });
    }
    // fastify-generated errors (body too large, bad json, …) carry a statusCode
    const status = "statusCode" in err && typeof err.statusCode === "number" ? err.statusCode : 500;
    if (status >= 500) deps.log.error({ err, url: req.url }, "unhandled error");
    else refused("bad_request", err.message);
    return reply.status(status).send({
      error: { code: status >= 500 ? "internal" : "bad_request", message: status >= 500 ? "internal error" : err.message },
    });
  });

  app.get("/api/v3/health", async () => {
    const status = await deps.indexerStatus();
    return {
      ok: true,
      chainId: deps.chainId,
      lastIndexedBlock: status.lastIndexedBlock?.toString() ?? null,
      coverStorage: deps.coverStorage,
    };
  });

  registerCampaignRoutes(app, deps, dto);
  registerAccountRoutes(app, deps, dto);
  registerOrderRoutes(app, deps, dto);
  registerMetadataRoutes(app, deps, dto);
  // In a scope of their own, which begins only when the limits are there.
  void app.register(async (scope) => {
    registerSessionRoutes(scope, deps);
    registerCommentRoutes(scope, deps, dto);
    registerUpdateRoutes(scope, deps, dto);
  });

  return app;
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/** Validates and lowercases a path address param; 400s otherwise. */
export function addressParam(value: string, reply: FastifyReply): `0x${string}` | null {
  if (!ADDRESS_RE.test(value)) {
    void reply
      .status(400)
      .send({ error: { code: "invalid_address", message: "expected a 0x-prefixed 20-byte address" } });
    return null;
  }
  return value.toLowerCase() as `0x${string}`;
}

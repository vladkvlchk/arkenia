import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { COMMENT_MAX } from "../../../domain/comments.js";
import type { Address } from "../../../domain/types.js";
import type { Dto } from "../dto.js";
import { addressParam, type HttpDeps } from "../server.js";
import { bearer } from "./session.js";

const id = z.coerce.number().int().positive().safe();

const reader = z.object({
  /** Whose likes to point out. */
  account: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/)
    .transform((a) => a.toLowerCase() as Address)
    .optional(),
  holders: z.literal("only").optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const threadsQuery = reader.extend({
  sort: z.enum(["newest", "oldest", "top"]).default("newest"),
  cursor: z
    .string()
    .regex(/^\d{1,9}\.\d{1,15}$/)
    .optional(),
});
const repliesQuery = reader.extend({ after: id.optional() });

const commentBody = z.object({
  // The use case counts the characters that are left. This only stops what cannot be a comment.
  body: z.string().max(4 * COMMENT_MAX),
  replyTo: id.optional(),
});

interface Of<Param extends string> {
  Params: Record<Param, string>;
  Querystring: Record<string, string>;
}

export function registerCommentRoutes(app: FastifyInstance, deps: HttpDeps, dto: Dto): void {
  const limit = { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } };
  const signedIn = (req: FastifyRequest) => deps.sessions.accountOf(bearer(req));

  app.get<Of<"address">>("/api/v3/campaigns/:address/comments", async (req, reply) => {
    const address = addressParam(req.params.address, reply);
    if (!address) return;
    const query = threadsQuery.parse(req.query);
    const { threads, total, next } = await deps.comments.threads(address, {
      order: query.sort,
      limit: query.limit,
      cursor: query.cursor,
      holdersOnly: query.holders === "only",
      viewer: query.account,
    });
    return { comments: threads.map(dto.thread), total, ...(next ? { next } : {}) };
  });

  app.get<Of<"id">>("/api/v3/comments/:id/replies", async (req) => {
    const query = repliesQuery.parse(req.query);
    const { replies, next } = await deps.comments.replies(id.parse(req.params.id), {
      limit: query.limit,
      after: query.after,
      holdersOnly: query.holders === "only",
      viewer: query.account,
    });
    return { replies: replies.map(dto.comment), ...(next ? { next: String(next) } : {}) };
  });

  app.post<Of<"address">>("/api/v3/campaigns/:address/comments", limit, async (req, reply) => {
    const address = addressParam(req.params.address, reply);
    if (!address) return;
    const author = await signedIn(req);
    const { body, replyTo } = commentBody.parse(req.body);
    const comment = await deps.comments.post(address, author, body, replyTo);
    return reply.status(201).send({ comment: dto.comment(comment) });
  });

  app.delete<Of<"id">>("/api/v3/comments/:id", limit, async (req) => {
    const account = await signedIn(req);
    return { removedBy: await deps.comments.remove(id.parse(req.params.id), account) };
  });

  for (const [method, liked] of [
    ["PUT", true],
    ["DELETE", false],
  ] as const) {
    app.route<Of<"id">>({
      method,
      url: "/api/v3/comments/:id/like",
      ...limit,
      handler: async (req) => {
        const account = await signedIn(req);
        return { likes: await deps.comments.like(id.parse(req.params.id), account, liked), liked };
      },
    });
  }
}

import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Hex } from "../../../domain/types.js";
import type { HttpDeps } from "../server.js";

const signInBody = z.object({
  message: z.string().max(2000),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

/** The token that came with a request, as `Authorization: Bearer <token>`. */
export function bearer(req: FastifyRequest): string | undefined {
  return /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
}

export function registerSessionRoutes(app: FastifyInstance, deps: HttpDeps): void {
  // Checking the signature of a contract wallet asks the chain, and our access to it is not free.
  const limit = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.post("/api/v3/session", limit, async (req, reply) => {
    const { message, signature } = signInBody.parse(req.body);
    const { token, account, expiresAt } = await deps.sessions.open(message, signature.toLowerCase() as Hex);
    return reply.status(201).send({
      token,
      account,
      expiresAt: expiresAt.toISOString(),
      // Said to nobody but that account: its site then offers to remove what others have written.
      moderator: deps.comments.isModerator(account),
    });
  });

  /** Signs out. A token that is not known, or no longer, is as good as signed out. */
  app.delete("/api/v3/session", async (req) => {
    const token = bearer(req);
    if (token) await deps.sessions.close(token);
    return { signedOut: true };
  });
}

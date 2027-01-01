import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Hex } from "../../../domain/types.js";
import { UPDATE_MAX } from "../../../domain/updates.js";
import type { Dto } from "../dto.js";
import { addressParam, type HttpDeps } from "../server.js";

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.coerce.number().int().positive().safe().optional(),
});

const updateBody = z.object({
  // The use case counts the characters that are left. This only stops what cannot be an update.
  body: z.string().max(4 * UPDATE_MAX),
  issuedAt: z.string().datetime(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

interface OfCampaign {
  Params: { address: string };
  Querystring: Record<string, string>;
}

export function registerUpdateRoutes(app: FastifyInstance, deps: HttpDeps, dto: Dto): void {
  // Checking the signature of a contract wallet asks the chain, and our access to it is not free.
  const limit = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.get<OfCampaign>("/api/v3/campaigns/:address/updates", async (req, reply) => {
    const address = addressParam(req.params.address, reply);
    if (!address) return;
    const query = listQuery.parse(req.query);
    const { updates, next } = await deps.updates.list(address, query.limit, query.before);
    return { updates: updates.map(dto.update), ...(next ? { next: String(next) } : {}) };
  });

  app.post<OfCampaign>("/api/v3/campaigns/:address/updates", limit, async (req, reply) => {
    const address = addressParam(req.params.address, reply);
    if (!address) return;
    const { signature, ...signed } = updateBody.parse(req.body);
    const update = await deps.updates.post({
      ...signed,
      campaign: address,
      signature: signature.toLowerCase() as Hex,
    });
    return reply.status(201).send({ update: dto.update(update) });
  });
}

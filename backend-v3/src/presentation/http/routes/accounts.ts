import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Dto } from "../dto.js";
import { addressParam, type HttpDeps } from "../server.js";

const activityQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  include: z.literal("orders").optional(),
});

export function registerAccountRoutes(app: FastifyInstance, deps: HttpDeps, dto: Dto): void {
  app.get<{ Params: { address: string } }>(
    "/api/v3/accounts/:address/positions",
    async (req, reply) => {
      const address = addressParam(req.params.address, reply);
      if (!address) return;
      const [positions, claimed] = await Promise.all([
        deps.queries.accountPositions(address),
        deps.queries.accountClaimed(address),
      ]);
      return { positions: positions.map(dto.position), claimed: dto.amount(claimed) };
    }
  );

  app.get<{ Params: { address: string } }>("/api/v3/accounts/:address/orders", async (req, reply) => {
    const address = addressParam(req.params.address, reply);
    if (!address) return;
    const orders = await deps.getAccountOrders.execute(address);
    return { orders: orders.map(dto.order) };
  });

  app.get<{ Params: { address: string }; Querystring: Record<string, string> }>(
    "/api/v3/accounts/:address/activity",
    async (req, reply) => {
      const address = addressParam(req.params.address, reply);
      if (!address) return;
      const { limit, include } = activityQuery.parse(req.query);
      const items = await deps.queries.accountActivity(address, limit, { withOrders: include === "orders" });
      return { activity: items.map(dto.activity) };
    }
  );
}

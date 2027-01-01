import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { OrderStore } from "../../../application/ports.js";
import type { Address, Hex, StoredOrder, TradeEntry } from "../../../domain/types.js";
import type { DbHandle } from "../client.js";
import * as t from "../schema.js";

type OrderRow = typeof t.orders.$inferSelect;
type TradeRow = typeof t.trades.$inferSelect;

export function rowToOrder(row: OrderRow): StoredOrder {
  return {
    orderHash: row.orderHash as Hex,
    campaign: row.campaign as Address,
    maker: row.maker as Address,
    isSell: row.isSell,
    cohortId: BigInt(row.cohortId),
    shareAmount: row.shareAmount,
    usdcAmount: row.usdcAmount,
    nonce: row.nonce,
    deadline: row.deadline,
    accRay: row.accRay,
    signature: row.signature as Hex,
    status: row.status as StoredOrder["status"],
    filledShares: row.filledShares,
    createdAt: row.createdAt,
  };
}

function rowToTrade(row: TradeRow): TradeEntry {
  return {
    ...row,
    campaign: row.campaign as Address,
    orderHash: row.orderHash as Hex,
    maker: row.maker as Address,
    taker: row.taker as Address,
    txHash: row.txHash as Hex,
  };
}

export class DrizzleOrderStore implements OrderStore {
  constructor(private readonly db: DbHandle) {}

  async insertOrder(order: StoredOrder): Promise<void> {
    await this.db.insert(t.orders).values({
      campaign: order.campaign,
      orderHash: order.orderHash,
      maker: order.maker,
      isSell: order.isSell,
      cohortId: Number(order.cohortId),
      shareAmount: order.shareAmount,
      usdcAmount: order.usdcAmount,
      nonce: order.nonce,
      deadline: order.deadline,
      accRay: order.accRay,
      signature: order.signature,
      status: order.status,
      filledShares: order.filledShares,
      createdAt: order.createdAt,
    });
  }

  async hasOrder(campaign: Address, orderHash: Hex): Promise<boolean> {
    const rows = await this.db
      .select({ orderHash: t.orders.orderHash })
      .from(t.orders)
      .where(and(eq(t.orders.campaign, campaign), eq(t.orders.orderHash, orderHash)))
      .limit(1);
    return rows.length > 0;
  }

  async listOpenOrders(campaign: Address, cohortId?: number): Promise<StoredOrder[]> {
    return this.listOpen(
      and(eq(t.orders.campaign, campaign), cohortId === undefined ? undefined : eq(t.orders.cohortId, cohortId))
    );
  }

  async listOpenOrdersOf(maker: Address): Promise<StoredOrder[]> {
    return this.listOpen(eq(t.orders.maker, maker));
  }

  /**
   * The counter of an order is compared with the indexed one each time, and a payout does not write a status instead:
   * an order that is being stored at that very moment would be missed, and stay in the book until it expires.
   */
  private async listOpen(which: SQL | undefined): Promise<StoredOrder[]> {
    const rows = await this.db
      .select({ order: t.orders })
      .from(t.orders)
      .innerJoin(t.campaigns, eq(t.campaigns.address, t.orders.campaign))
      .innerJoin(t.cohorts, and(eq(t.cohorts.campaign, t.orders.campaign), eq(t.cohorts.cohortId, t.orders.cohortId)))
      .where(
        and(
          which,
          eq(t.orders.status, "open"),
          eq(t.orders.accRay, sql`${t.cohorts.accRay} + ${t.campaigns.globalAccRay}`)
        )
      )
      .orderBy(desc(t.orders.createdAt));
    return rows.map(({ order }) => rowToOrder(order));
  }

  async listOrdersOf(maker: Address, limit: number): Promise<StoredOrder[]> {
    const rows = await this.db
      .select()
      .from(t.orders)
      .where(eq(t.orders.maker, maker))
      .orderBy(desc(t.orders.createdAt))
      .limit(limit);
    return rows.map(rowToOrder);
  }

  async listOpenNonces(campaign: Address, maker: Address): Promise<bigint[]> {
    const rows = await this.db
      .select({ nonce: t.orders.nonce })
      .from(t.orders)
      .where(
        and(eq(t.orders.campaign, campaign), eq(t.orders.maker, maker), eq(t.orders.status, "open"))
      );
    return rows.map((r) => r.nonce);
  }

  async getMinValidNonce(campaign: Address, maker: Address): Promise<bigint> {
    const rows = await this.db
      .select({ minValidNonce: t.makerNonces.minValidNonce })
      .from(t.makerNonces)
      .where(and(eq(t.makerNonces.campaign, campaign), eq(t.makerNonces.maker, maker)));
    return rows[0]?.minValidNonce ?? 0n;
  }

  async listTrades(campaign: Address, cohortId: number | undefined, limit: number): Promise<TradeEntry[]> {
    const where =
      cohortId !== undefined
        ? and(eq(t.trades.campaign, campaign), eq(t.trades.cohortId, cohortId))
        : eq(t.trades.campaign, campaign);
    const rows = await this.db
      .select()
      .from(t.trades)
      .where(where)
      .orderBy(desc(t.trades.at))
      .limit(limit);
    return rows.map(rowToTrade);
  }

  async listTradesOf(account: Address, limit: number): Promise<TradeEntry[]> {
    const rows = await this.db
      .select()
      .from(t.trades)
      .where(or(eq(t.trades.maker, account), eq(t.trades.taker, account)))
      .orderBy(desc(t.trades.at))
      .limit(limit);
    return rows.map(rowToTrade);
  }
}

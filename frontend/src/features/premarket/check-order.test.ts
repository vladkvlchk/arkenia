import { describe, expect, it } from "vitest";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderSide } from "@/entities/market";
import { checkOrder, type OrderLimits } from "./check-order";
import { ME, order, OTHER } from "./test-helpers";

/**
 * Once signed and published, anyone can fill an order at exactly the numbers it carries. Nothing stands behind it
 * that would ask again, so whatever cannot be filled, or gives something away, has to be stopped here.
 */
const check = (side: OrderSide, price: string, shares: string, limits: Partial<OrderLimits> = {}) =>
  checkOrder(
    { side, price, shares },
    { maker: ME, held: 500, supply: 10_000, balance: 1_000_000_000n, orders: [], ...limits }
  );

describe("checkOrder", () => {
  it("signs the total for all shares, in base units", () => {
    expect(check("bid", "1.2", "100")).toMatchObject({
      shareAmount: 100_000_000n,
      usdcAmount: 120_000_000n,
      total: 120,
      valid: true,
    });
  });

  // As floats, these are 114.99999999999999 and 8.049999999999999.
  it("signs exactly the price that was typed", () => {
    expect(check("ask", "1.15", "100")).toMatchObject({ usdcAmount: 115_000_000n, total: 115 });
    expect(check("bid", "1.15", "7")).toMatchObject({ usdcAmount: 8_050_000n, total: 8.05 });
  });

  it.each([
    ["", "100"],
    ["1.2", ""],
    ["0", "100"],
    ["1.2", "0"],
  ])("is not valid with the price %j and %j shares", (price, shares) => {
    expect(check("bid", price, shares).valid).toBe(false);
  });

  /**
   * 0.001 and 0.0004 both fit into six decimals, and their product, 4e-7, does not: on the chain it is zero. An
   * order like that hands over shares for nothing, to anyone.
   */
  it("refuses what is nothing in base units", () => {
    expect(check("ask", "0.001", "0.0004").valid).toBe(false);
    expect(check("ask", "1000000", "0.0000004").valid).toBe(false);
  });
});

describe("checkOrder to sell", () => {
  it("sells no more than the maker holds", () => {
    expect(check("ask", "1.2", "500")).toMatchObject({ sharesError: undefined, valid: true, max: 500 });
    expect(check("ask", "1.2", "500.000001")).toMatchObject({
      sharesError: "You hold 500 shares in this round",
      valid: false,
    });
  });

  it("does not hold an ask to shares that have not been read yet", () => {
    expect(check("ask", "1", "600", { held: undefined })).toMatchObject({ valid: true, max: undefined });
  });

  it("needs no money", () => {
    expect(check("ask", "1", "60", { balance: 0n })).toMatchObject({ totalError: undefined, valid: true });
  });
});

describe("checkOrder to buy", () => {
  /** A round never grows, so a bid can only ever get what other people hold. */
  it("buys no more than everybody else holds", () => {
    expect(check("bid", "1", "600", { held: 0, supply: 600 }).valid).toBe(true);
    expect(check("bid", "0.05", "5000", { held: 9.999999, supply: 10 })).toMatchObject({
      sharesError: "Others hold only 0.000001 shares in this round",
      valid: false,
    });
    expect(check("bid", "1", "1", { held: 10, supply: 10 }).sharesError).toBe("Nobody else holds shares in this round");
  });

  // 6.8 − 3.2 is 3.5999999999999996 for a computer.
  it("accepts exactly what the others hold", () => {
    expect(check("bid", "1", "3.6", { held: 3.2, supply: 6.8 })).toMatchObject({ valid: true, max: 3.6 });
  });

  /** A fill takes the money from the maker's wallet. Whoever tries to fill a bid without money pays for a failure. */
  it("buys no more than the wallet can pay for", () => {
    expect(check("bid", "1", "60", { balance: 50_000_000n })).toMatchObject({
      totalError: `You have only 50 ${TOKEN_SYMBOL}`,
      valid: false,
    });
    expect(check("bid", "1", "60", { balance: 0n }).totalError).toBe(`You have no ${TOKEN_SYMBOL}`);
  });

  it("offers as the most what others hold, or what the money buys at this price", () => {
    const limits = { held: 0, supply: 400, balance: 50_000_000n };
    expect(check("bid", "", "", limits).max).toBe(400);
    expect(check("bid", "0.5", "", limits).max).toBe(100);
  });

  it("does not hold a bid to a balance that has not been read yet", () => {
    expect(check("bid", "1", "60", { balance: undefined })).toMatchObject({ valid: true, max: 9500 });
  });

  // Without a wallet nobody knows what they have. The button asks for one.
  it("claims nothing about somebody without a wallet", () => {
    const nobody = { maker: undefined, held: undefined, balance: undefined };
    expect(check("ask", "1", "60", nobody).valid).toBe(true);
    expect(check("bid", "1", "60", { ...nobody, supply: 10 }).sharesError).toBeUndefined();
  });
});

/**
 * Orders here never fill each other: a bid at or above an ask only waits beside it. Against the maker's own ask that
 * is a gift to whoever trades between the two. Somebody else's ask can be bought right away instead.
 */
describe("checkOrder across the book", () => {
  it("refuses a bid at the maker's own ask or above it", () => {
    const orders = [order({ side: "ask", price: 1.1, maker: ME })];

    expect(check("bid", "1.1", "1", { orders })).toMatchObject({
      priceError: expect.stringContaining("You already sell at 1.10. Bid lower, or cancel that ask first."),
      valid: false,
    });
    expect(check("bid", "1.09", "1", { orders })).toMatchObject({ priceError: undefined, valid: true });
  });

  it("refuses an ask at the maker's own bid or below it", () => {
    const orders = [order({ side: "bid", price: 0.05, maker: ME })];

    expect(check("ask", "0.05", "1", { orders })).toMatchObject({
      priceError: expect.stringContaining("You already buy at 0.05. Ask higher, or cancel that bid first."),
      valid: false,
    });
    expect(check("ask", "0.06", "1", { orders }).valid).toBe(true);
  });

  // The chain and the wallet may write one address in two ways.
  it("knows the maker's own order in any case of its letters", () => {
    const orders = [order({ side: "ask", price: 1.1, maker: ME.toUpperCase().replace("0X", "0x") as typeof ME })];

    expect(check("bid", "2", "1", { orders }).priceError).toBeDefined();
  });

  it("points to the best order of somebody else, and among equals to the oldest", () => {
    const later = order({ id: "later", side: "ask", price: 1.1, placedAt: "2026-09-03T00:00:00.000Z" });
    const first = order({ id: "first", side: "ask", price: 1.1, placedAt: "2026-09-02T00:00:00.000Z" });
    const dear = order({ id: "dear", side: "ask", price: 1.3, placedAt: "2026-09-01T00:00:00.000Z" });
    const orders = [dear, later, first];

    expect(check("bid", "1.5", "", { orders }).takeable?.id).toBe("first");
    expect(check("bid", "1.05", "", { orders }).takeable).toBeUndefined();

    const bids = [order({ id: "low", side: "bid", price: 0.7 }), order({ id: "high", side: "bid", price: 0.9 })];
    expect(check("ask", "0.8", "", { orders: bids }).takeable?.id).toBe("high");
  });

  // That order may be stale, or its maker without money. Refusing would let anyone freeze a side of the book with
  // one order at an absurd price.
  it("still lets an order rest beside one that could be taken", () => {
    expect(check("bid", "1.5", "1", { orders: [order({ side: "ask", price: 1.1, maker: OTHER })] }).valid).toBe(true);
  });
});

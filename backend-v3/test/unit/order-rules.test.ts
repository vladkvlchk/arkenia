import { createPublicClient, custom, decodeFunctionData, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "../../src/domain/errors.js";
import {
  assertSubmittable,
  isKeySignature,
  isLive,
  remainingShares,
} from "../../src/domain/order-rules.js";
import type { OrderIntent, StoredOrder } from "../../src/domain/types.js";
import {
  ORDER_TYPES,
  orderDomain,
  ViemOrderSignatureVerifier,
} from "../../src/infrastructure/chain/verifiers.js";

const CAMPAIGN = "0x00000000000000000000000000000000000000cc" as const;
const maker = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
);

const intent = (over: Partial<OrderIntent> = {}): OrderIntent => ({
  maker: maker.address.toLowerCase() as `0x${string}`,
  isSell: true,
  cohortId: 1n,
  shareAmount: 1_000_000n,
  usdcAmount: 1_200_000n,
  nonce: 0n,
  deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
  accRay: 0n,
  ...over,
});

const ctx = (over: Partial<Parameters<typeof assertSubmittable>[2]> = {}) => ({
  currentCohort: 3,
  cohortShares: 10_000_000n,
  accRay: 0n,
  minValidNonce: 0n,
  existingOrderHashes: new Set<string>(),
  openNoncesForMaker: new Set<bigint>(),
  now: new Date(),
  ...over,
});

const code = (fn: () => void): string => {
  try {
    fn();
    return "none";
  } catch (e) {
    return e instanceof DomainError ? e.code : "unexpected";
  }
};

describe("assertSubmittable", () => {
  it("accepts a well-formed order", () => {
    expect(code(() => assertSubmittable(intent(), "0xhash", ctx()))).toBe("none");
  });

  it("rejects what fillOrder would reject", () => {
    expect(code(() => assertSubmittable(intent({ shareAmount: 0n }), "0x1", ctx()))).toBe("invalid_amount");
    expect(code(() => assertSubmittable(intent({ usdcAmount: 0n }), "0x1", ctx()))).toBe("invalid_amount");
    expect(code(() => assertSubmittable(intent({ cohortId: 0n }), "0x1", ctx()))).toBe("unknown_cohort");
    expect(code(() => assertSubmittable(intent({ cohortId: 4n }), "0x1", ctx()))).toBe("unknown_cohort");
    expect(code(() => assertSubmittable(intent({ deadline: 1n }), "0x1", ctx()))).toBe("order_expired");
    expect(
      code(() => assertSubmittable(intent({ nonce: 1n }), "0x1", ctx({ minValidNonce: 2n })))
    ).toBe("nonce_invalidated");
  });

  // A cohort never grows: its supply is fixed when the creator withdraws. An order for more
  // can never fill beyond the supply, it only shows depth that is not there.
  it("rejects an order for more shares than the cohort has", () => {
    const supply = ctx({ cohortShares: 10_000_000n });
    expect(code(() => assertSubmittable(intent({ shareAmount: 10_000_000n }), "0x1", supply))).toBe("none");
    expect(code(() => assertSubmittable(intent({ shareAmount: 10_000_001n }), "0x1", supply))).toBe(
      "too_many_shares"
    );
    // Both sides: nobody can sell more than exists either.
    expect(
      code(() => assertSubmittable(intent({ isSell: false, shareAmount: 5_000_000_000n }), "0x1", supply))
    ).toBe("too_many_shares");
  });

  // A payout takes money out of what a share is worth. A price from before it is for something else.
  it("takes only an order that was signed for what the cohort has been paid until now", () => {
    const paid = ctx({ accRay: 7n });
    expect(code(() => assertSubmittable(intent({ accRay: 7n }), "0x1", paid))).toBe("none");
    expect(code(() => assertSubmittable(intent({ accRay: 6n }), "0x1", paid))).toBe("stale_order");
    expect(code(() => assertSubmittable(intent({ accRay: 8n }), "0x1", paid))).toBe("unknown_payout");
  });

  it("treats a cohort it has no supply for as unknown", () => {
    expect(code(() => assertSubmittable(intent(), "0x1", ctx({ cohortShares: null })))).toBe("unknown_cohort");
  });

  it("rejects duplicates by hash and by open nonce", () => {
    expect(
      code(() => assertSubmittable(intent(), "0xAB", ctx({ existingOrderHashes: new Set(["0xab"]) })))
    ).toBe("duplicate_order");
    expect(
      code(() => assertSubmittable(intent({ nonce: 7n }), "0x1", ctx({ openNoncesForMaker: new Set([7n]) })))
    ).toBe("duplicate_nonce");
  });
});

describe("isKeySignature", () => {
  it("knows a real signature of an ordinary wallet", async () => {
    const signature = await maker.signTypedData({
      domain: orderDomain(31337, CAMPAIGN),
      types: ORDER_TYPES,
      primaryType: "Order",
      message: intent(),
    });
    expect(isKeySignature(signature)).toBe(true);
  });

  it("knows the shapes in which the contract would not take one", () => {
    expect(isKeySignature("0x1234")).toBe(false); // wrong length
    expect(isKeySignature(`0x${"11".repeat(32)}${"ff".repeat(32)}1b`)).toBe(false); // s > half order
    expect(isKeySignature(`0x${"11".repeat(32)}${"22".repeat(32)}00`)).toBe(false); // v = 0
    expect(isKeySignature(`0x${"zz".repeat(65)}`)).toBe(false);
  });
});

describe("ViemOrderSignatureVerifier", () => {
  /** What the network says to a call: the data, or an error as an RPC server sends it. */
  let answer: () => unknown = () => "0x";
  const request = vi.fn(async ({ method }: { method: string; params?: unknown }) => {
    expect(method).toBe("eth_call");
    return answer();
  });
  const client = createPublicClient({ transport: custom({ request }, { retryCount: 0 }) });
  const verifier = new ViemOrderSignatureVerifier(31337, client);
  afterEach(() => {
    answer = () => "0x";
    request.mockClear();
  });

  it("verifies the maker's signature and rejects tampering", async () => {
    const order = intent();
    const signature = (await maker.signTypedData({
      domain: orderDomain(31337, CAMPAIGN),
      types: ORDER_TYPES,
      primaryType: "Order",
      message: order,
    })) as `0x${string}`;

    expect(await verifier.verifyOrder(CAMPAIGN, order, signature)).toBe(true);
    // different price → different digest → recovery mismatch
    expect(await verifier.verifyOrder(CAMPAIGN, { ...order, usdcAmount: 2_000_000n }, signature)).toBe(false);
    // an order from before a payout cannot be passed off as one from after it
    expect(await verifier.verifyOrder(CAMPAIGN, { ...order, accRay: 1n }, signature)).toBe(false);
    // same order signed for another campaign must not verify here
    expect(
      await verifier.verifyOrder("0x00000000000000000000000000000000000000dd", order, signature)
    ).toBe(false);
  });

  it("does not bother the network with the signature of an ordinary wallet", async () => {
    const order = intent();
    const signature = await maker.signTypedData({
      domain: orderDomain(31337, CAMPAIGN),
      types: ORDER_TYPES,
      primaryType: "Order",
      message: order,
    });
    await verifier.verifyOrder(CAMPAIGN, order, signature);
    expect(request).not.toHaveBeenCalled();
  });

  // A Safe or a Coinbase Smart Wallet has no key. The contract asks it, so the server asks the same.
  describe("with a contract wallet", () => {
    const WALLET = "0x00000000000000000000000000000000000000aa" as const;
    const YES = `0x1626ba7e${"0".repeat(56)}`;
    const order = intent({ maker: WALLET });
    const signature = `0x${"ab".repeat(300)}` as const;
    const verify = (says: () => unknown, sent: `0x${string}` = signature) => {
      answer = says;
      return new ViemOrderSignatureVerifier(31337, client).verifyOrder(CAMPAIGN, order, sent);
    };
    const fail = (error: object) => () => {
      throw Object.assign(new Error("rpc"), error);
    };

    it("asks it in the words of the contract", async () => {
      expect(await verify(() => YES)).toBe(true);

      const [{ from, to, data }] = request.mock.lastCall![0].params as [{ from: string; to: string; data: `0x${string}` }];
      const abi = parseAbi(["function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)"]);
      expect([from, to]).toEqual([CAMPAIGN, WALLET]);
      expect(decodeFunctionData({ abi, data }).args).toEqual([verifier.hashOrder(CAMPAIGN, order), signature]);
    });

    it("takes only the whole word for a yes", async () => {
      expect(await verify(() => `${YES}${"ff".repeat(32)}`)).toBe(true);
      expect(await verify(() => "0x")).toBe(false); // no code there
      expect(await verify(() => "0x1626ba7e")).toBe(false);
      expect(await verify(() => `0x1626ba7e${"ab".repeat(28)}`)).toBe(false);
      expect(await verify(() => `0xffffffff${"0".repeat(56)}`)).toBe(false);
    });

    it("takes a wallet that reverts for a no", async () => {
      expect(await verify(fail({ code: 3, message: "execution reverted", data: YES }))).toBe(false);
      expect(await verify(fail({ code: -32000, message: "execution reverted" }))).toBe(false);
    });

    // "Cannot check" is not "wrong". The person would be told to sign again, for nothing.
    it("does not take a silent network for a no", async () => {
      await expect(verify(fail({ message: "fetch failed" }))).rejects.toThrow();
      await expect(verify(fail({ code: -32005, message: "request limit reached" }))).rejects.toThrow();
    });

    it("stops asking when somebody sends one after another", async () => {
      answer = () => "0x";
      const flooded = new ViemOrderSignatureVerifier(31337, client);
      for (let i = 0; i < 60; i++) await flooded.verifyOrder(CAMPAIGN, intent({ maker: WALLET, nonce: BigInt(i) }), signature);
      await expect(flooded.verifyOrder(CAMPAIGN, order, signature)).rejects.toThrow("too many");
      expect(request).toHaveBeenCalledTimes(60);

      vi.useFakeTimers({ now: Date.now() + 61_000 });
      expect(await flooded.verifyOrder(CAMPAIGN, order, signature)).toBe(false);
      vi.useRealTimers();
    });
  });

  it("hashOrder is deterministic and campaign-scoped", () => {
    const order = intent();
    expect(verifier.hashOrder(CAMPAIGN, order)).toBe(verifier.hashOrder(CAMPAIGN, order));
    expect(verifier.hashOrder(CAMPAIGN, order)).not.toBe(
      verifier.hashOrder("0x00000000000000000000000000000000000000dd", order)
    );
  });
});

describe("book liveness", () => {
  const stored = (over: Partial<StoredOrder> = {}): StoredOrder => ({
    ...intent(),
    orderHash: "0x01",
    campaign: CAMPAIGN,
    signature: "0x",
    status: "open",
    filledShares: 0n,
    createdAt: new Date(),
    ...over,
  });

  it("tracks remaining and liveness through fills/expiry", () => {
    expect(remainingShares(stored())).toBe(1_000_000n);
    expect(remainingShares(stored({ filledShares: 400_000n }))).toBe(600_000n);
    expect(isLive(stored(), new Date())).toBe(true);
    expect(isLive(stored({ filledShares: 1_000_000n }), new Date())).toBe(false);
    expect(isLive(stored({ status: "cancelled" }), new Date())).toBe(false);
    expect(isLive(stored({ deadline: 1n }), new Date())).toBe(false);
  });
});

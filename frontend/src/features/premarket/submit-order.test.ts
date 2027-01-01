import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { submitOrder } from "./submit-order";
import { CAMPAIGN, ME } from "./test-helpers";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api: { submitOrder: send },
}));

const order = {
  maker: ME,
  isSell: false,
  cohortId: 2n,
  shareAmount: 100n,
  usdcAmount: 120n,
  nonce: 1n,
  deadline: 2n,
  accRay: 3n,
};
const refused = (code: string, status = 409) => new ApiError(code, "…", status);
const stored = { id: "order-1" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("submitOrder", () => {
  it.each(["unknown_payout", "unknown_cohort", "unknown_campaign"])(
    "sends the same order again while the server says %s",
    async (code) => {
      send.mockRejectedValueOnce(refused(code)).mockRejectedValueOnce(refused(code)).mockResolvedValue(stored);
      const onWait = vi.fn();
      const result = submitOrder(CAMPAIGN, order, "0xsignature", onWait);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(await result).toBe(stored);
      expect(send).toHaveBeenCalledTimes(3);
      expect(new Set(send.mock.calls.map((call) => JSON.stringify(call))).size).toBe(1);
      expect(onWait).toHaveBeenCalledTimes(1);
    }
  );

  it("gives up after a minute, with what the server has said", async () => {
    send.mockRejectedValue(refused("unknown_payout"));
    const result = submitOrder(CAMPAIGN, order, "0xsignature").catch((error) => error);
    await vi.advanceTimersByTimeAsync(70_000);

    expect(await result).toMatchObject({ code: "unknown_payout" });
  });

  // Another payout has ended the order meanwhile. Or nobody knows if it arrived.
  it.each([refused("stale_order"), refused("duplicate_order"), refused("network", 0)])(
    "does not repeat what the server has refused for good: %s",
    async (error) => {
      send.mockRejectedValue(error);
      const onWait = vi.fn();

      await expect(submitOrder(CAMPAIGN, order, "0xsignature", onWait)).rejects.toBe(error);
      expect(send).toHaveBeenCalledTimes(1);
      expect(onWait).not.toHaveBeenCalled();
    }
  );
});

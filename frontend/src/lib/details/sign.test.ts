import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDetailsMessage } from "../api/client";
import { signDetails } from "./sign";
import { createDetailsStore, type DetailsStore } from "./store";
import { CREATOR, CAMPAIGN, CHAIN_ID, COVER, DETAILS, fakeDisk, offline } from "./test-helpers";

const NOW = Date.parse("2026-12-02T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

describe("signing details", () => {
  let store: DetailsStore;
  let id: string;
  const detailsForSigning = vi.fn();
  const signMessage = vi.fn();
  const sign = () => signDetails({ store, server: { detailsForSigning }, signMessage }, id);

  /** The server's answer: what it holds, and what time it is there. */
  const serverSays = (storedAt?: number, time = NOW) =>
    detailsForSigning.mockResolvedValue({
      metadata: storedAt === undefined ? {} : { issuedAt: iso(storedAt) },
      serverTime: iso(time),
    });

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.clearAllMocks();
    serverSays();
    signMessage.mockResolvedValue("0xsigned");
    store = createDetailsStore(fakeDisk().tab(), CHAIN_ID);
    id = store.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 }).id;
  });
  afterEach(() => void vi.useRealTimers());

  it("signs exactly what will be published, with the campaign's own wallet", async () => {
    expect(await sign()).toBe("signed");

    expect(signMessage).toHaveBeenCalledWith(
      CREATOR,
      buildDetailsMessage({
        chainId: CHAIN_ID,
        campaign: CAMPAIGN,
        name: "Aurora Compute",
        description: "GPU cycles.",
        cover: `sha256:${COVER.digest}`,
        issuedAt: iso(NOW),
      })
    );
    expect(store.get(id)).toMatchObject({ stage: "saving", signature: "0xsigned", issuedAt: iso(NOW) });
  });

  it("signs the links too, when there was a form to give them in", async () => {
    const links = { x: "https://x.com/aurora" };
    id = store.add({ ...DETAILS, links }, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 }).id;
    await sign();
    const [, message] = signMessage.mock.calls[0];
    expect(message.split("\n").slice(3, 7)).toEqual([
      "name: Aurora Compute",
      "website: none",
      "x: https://x.com/aurora",
      "discord: none",
    ]);
  });

  it("shows that the wallet is open while it is", async () => {
    let answer!: (signature: string) => void;
    signMessage.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const signing = sign();
    expect(store.get(id)?.prompting).toBe(true);

    await vi.advanceTimersByTimeAsync(0);
    answer("0xsigned");
    await signing;
    expect(store.get(id)?.prompting).toBe(false);
  });

  describe("the time it is stamped with", () => {
    // Out by an hour is common: the clock is right for another time zone.
    it("is the server's, when this computer's clock is wrong", async () => {
      serverSays(undefined, NOW - 60 * 60_000);
      await sign();
      expect(store.get(id)?.issuedAt).toBe(iso(NOW - 60 * 60_000));
    });

    it("is this computer's, when the server does not answer", async () => {
      detailsForSigning.mockRejectedValue(offline());
      expect(await sign()).toBe("signed");
      expect(store.get(id)?.issuedAt).toBe(iso(NOW));
    });

    it("comes after the stored version, even one from a clock that runs ahead", async () => {
      id = store.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: NOW + 5_000 }).id;
      serverSays(NOW + 5_000);
      await sign();
      expect(store.get(id)?.issuedAt).toBe(iso(NOW + 5_001));
    });

    // The first signature may still reach the server: two versions with one time cannot both count.
    it("comes after this record's own earlier signature", async () => {
      store.update(id, { stage: "signing", issuedAt: iso(NOW + 5_000), problem: "expired" });
      await sign();
      expect(store.get(id)?.issuedAt).toBe(iso(NOW + 5_001));
    });
  });

  // Signing now would put the older text back over the newer one.
  it("does not sign over a version that was published after this one was started", async () => {
    serverSays(NOW - 1_000);

    expect(await sign()).toBe("superseded");
    expect(signMessage).not.toHaveBeenCalled();
    expect(store.get(id)).toBeUndefined();
  });

  it("does sign over the version that this one was started from", async () => {
    id = store.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: NOW - 1_000 }).id;
    serverSays(NOW - 1_000);
    expect(await sign()).toBe("signed");
  });

  describe("when there is no signature", () => {
    it("keeps the details after a refusal", async () => {
      signMessage.mockRejectedValue(Object.assign(new Error("no"), { name: "UserRejectedRequestError", code: 4001 }));
      expect(await sign()).toBe("not-signed");
      expect(store.get(id)).toMatchObject({ stage: "signing", problem: "declined", prompting: false });
    });

    it.each(["ConnectorAccountNotFoundError", "ConnectorNotConnectedError"])(
      "names the wrong wallet on %s",
      async (name) => {
        signMessage.mockRejectedValue(Object.assign(new Error("no"), { name }));
        await sign();
        expect(store.get(id)).toMatchObject({ stage: "signing", problem: "wrong-wallet" });
      }
    );

    it("asks again as often as the person likes", async () => {
      signMessage.mockRejectedValueOnce(new Error("the wallet crashed"));
      await sign();
      expect(await sign()).toBe("signed");
    });
  });

  // The first window was lost behind another one, so the person asked again. Then both answered.
  it("a late refusal does not undo a signature", async () => {
    let refuse!: (e: Error) => void;
    signMessage.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    const first = sign();
    await vi.advanceTimersByTimeAsync(0);
    await sign();
    refuse(new Error("declined"));
    await first;

    expect(store.get(id)).toMatchObject({ stage: "saving", signature: "0xsigned" });
  });

  it("does nothing for details that need no signature", async () => {
    store.update(id, { stage: "saving", signature: "0xearlier" });
    expect(await sign()).toBe("not-signed");
    expect(signMessage).not.toHaveBeenCalled();
  });
});

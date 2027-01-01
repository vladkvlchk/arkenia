import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreationFailed } from "./machine";
import { createDetailsStore, type DetailsStore } from "./store";
import { startSync, type DetailsEvent } from "./sync";
import { CREATOR, apiError, CAMPAIGN, CHAIN_ID, COVER, DETAILS, fakeDisk, offline, settle, TX } from "./test-helpers";
import type { PendingDetails } from "./types";

/**
 * The promise to the creator: what they typed reaches the server, whatever happens on the way.
 * Each test below is one thing that does happen. The wallet never opens here; that is sign.test.ts.
 */
describe("the sync", () => {
  let disk: ReturnType<typeof fakeDisk>;
  let store: DetailsStore;
  let stop: () => void;
  let events: DetailsEvent[];

  const saveDetails = vi.fn();
  const uploadCover = vi.fn();
  const findCampaign = vi.fn();

  function openTab() {
    const tab = createDetailsStore(disk.tab(), CHAIN_ID);
    const close = startSync({ store: tab, server: { saveDetails, uploadCover }, findCampaign }, (e) => events.push(e));
    return { store: tab, close };
  }

  const types = () => events.map((e) => (e.type === "forgotten" ? e.because : e.type));

  /** Puts a record into the store as the create form, the wallet or the edit form would. */
  function given(change: Partial<PendingDetails> = {}): string {
    const { id } = store.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 });
    store.update(id, { stage: "saving", issuedAt: new Date().toISOString(), signature: "0xsigned", ...change });
    return id;
  }

  const pass = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await settle();
  };

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-12-02T12:00:00Z") });
    vi.spyOn(Math, "random").mockReturnValue(0.5); // no spread: pauses are exactly 1.5 s, 3 s, 6 s…
    vi.clearAllMocks();
    saveDetails.mockResolvedValue({});
    uploadCover.mockResolvedValue({});
    findCampaign.mockResolvedValue(CAMPAIGN);
    disk = fakeDisk();
    events = [];
    ({ store, close: stop } = openTab());
    await settle();
  });

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe("when nothing goes wrong", () => {
    it("saves the text, then uploads the cover", async () => {
      const id = given();
      const { issuedAt } = store.get(id)!;
      await settle();

      const signed = {
        name: "Aurora Compute",
        description: "GPU cycles.",
        cover: `sha256:${COVER.digest}`,
        issuedAt,
        signature: "0xsigned",
      };
      expect(saveDetails.mock.calls).toEqual([[CAMPAIGN, signed]]);
      expect(uploadCover.mock.calls).toEqual([[CAMPAIGN, COVER.bytes, "image/png"]]);
      expect(store.get(id)?.stage).toBe("done");
      expect(types()).toEqual(["saved", "done"]);
    });

    it("sends the links that were signed", async () => {
      const links = { x: "https://x.com/aurora" };
      given({ links });
      await settle();
      expect(saveDetails.mock.calls[0][1].links).toEqual(links);
    });

    it.each(["keep", "none"] as const)("uploads nothing when the cover is to be: %s", async (kind) => {
      given({ cover: { kind } });
      await settle();

      expect(saveDetails.mock.calls[0][1].cover).toBe(kind);
      expect(uploadCover).not.toHaveBeenCalled();
      expect(types()).toEqual(["done"]);
    });

    // The other screens still hold what they read before. They re-read within seconds; until then
    // this record keeps the new name on them.
    it("keeps a finished record for a minute, then forgets it", async () => {
      const id = given();
      await pass(50_000);
      expect(store.get(id)?.stage).toBe("done");

      await pass(80_000);
      expect(store.get(id)).toBeUndefined();
      expect(disk.files.size).toBe(0);
    });
  });

  describe("when the server does not answer", () => {
    it("tries again and again, with growing pauses, and goes through in the end", async () => {
      saveDetails.mockRejectedValue(offline());
      const id = given();
      await settle();
      expect(store.get(id)).toMatchObject({ stage: "saving", problem: "unreachable" });

      await pass(1_500);
      await pass(3_000);
      await pass(6_000);
      expect(saveDetails).toHaveBeenCalledTimes(4);

      await pass(60 * 60_000); // an hour later it is still trying, about once a minute
      expect(saveDetails.mock.calls.length).toBeGreaterThan(55);

      saveDetails.mockResolvedValue({});
      await pass(60_000);
      expect(store.get(id)?.stage).toBe("done");
    });

    it("does not sit out the pause when the connection comes back", async () => {
      saveDetails.mockRejectedValue(offline());
      given();
      await pass(60_000);
      const before = saveDetails.mock.calls.length;

      saveDetails.mockResolvedValue({});
      window.dispatchEvent(new Event("online"));
      await settle();

      expect(saveDetails).toHaveBeenCalledTimes(before + 1);
      expect(types()).toEqual(["saved", "done"]);
    });

    // The request got through and only its answer was lost. The server treats a repeat as the first.
    it("sends exactly the same request again", async () => {
      saveDetails.mockRejectedValueOnce(apiError("timeout", 0));
      given();
      await pass(1_500);

      expect(saveDetails).toHaveBeenCalledTimes(2);
      expect(saveDetails.mock.calls[1]).toEqual(saveDetails.mock.calls[0]);
    });

    it.each([500, 502, 503, 429])("treats status %i as a pause, not as a refusal", async (status) => {
      saveDetails.mockRejectedValueOnce(apiError(`http_${status}`, status));
      const id = given();
      await pass(1_500);
      expect(store.get(id)?.stage).toBe("done");
    });
  });

  describe("when the campaign is newer than the server's view of the chain", () => {
    it("asks again a moment later", async () => {
      saveDetails.mockRejectedValueOnce(apiError("unknown_campaign", 404));
      const id = given();
      await settle();
      expect(store.get(id)).toMatchObject({ stage: "saving", problem: "not-visible" });

      await pass(1_500);
      expect(store.get(id)?.stage).toBe("done");
    });

    // A re-organised chain can drop the block. The transaction usually comes back in a later one.
    it("checks the transaction again if that takes minutes, and keeps the signature", async () => {
      saveDetails.mockRejectedValue(apiError("unknown_campaign", 404));
      const id = given({ txHash: TX });
      await pass(4 * 60_000);

      expect(findCampaign).toHaveBeenCalledWith(TX, CREATOR);
      expect(store.get(id)).toMatchObject({ stage: "saving", signature: "0xsigned" });
    });

    it("asks for a new signature if the campaign came back at another address", async () => {
      const elsewhere = "0x9999999999999999999999999999999999999999";
      saveDetails.mockRejectedValue(apiError("unknown_campaign", 404));
      findCampaign.mockResolvedValue(elsewhere);
      const id = given({ txHash: TX });
      await pass(4 * 60_000);

      expect(store.get(id)).toMatchObject({ stage: "signing", campaign: elsewhere, signature: undefined });
    });
  });

  describe("when the server refuses the text", () => {
    it.each([
      ["stale_auth", 401, "expired"],
      ["not_creator", 403, "wrong-wallet"],
      ["invalid_metadata", 400, "text-rejected"],
      ["bad_request", 400, "text-rejected"],
    ])("on %s it stops and asks the person", async (code, status, problem) => {
      saveDetails.mockRejectedValue(apiError(code, status));
      const id = given();
      await pass(10 * 60_000);

      expect(store.get(id)).toMatchObject({ stage: "signing", problem, name: "Aurora Compute" });
      expect(saveDetails).toHaveBeenCalledTimes(1);
    });

    it("waits when there were too many changes today", async () => {
      saveDetails.mockRejectedValue(apiError("too_many_changes", 429));
      const id = given();
      await pass(60 * 60_000);
      expect(store.get(id)).toMatchObject({ stage: "saving", problem: "too-many", signature: "0xsigned" });
      // Rarely: the answer will be the same for hours.
      expect(saveDetails.mock.calls.length).toBeLessThan(30);

      saveDetails.mockResolvedValue({});
      await pass(7 * 60_000);
      expect(types()).toEqual(["saved", "done"]);
    });

    it("gives way to a newer version", async () => {
      saveDetails.mockRejectedValue(apiError("superseded", 409));
      const id = given();
      await settle();

      expect(store.get(id)).toBeUndefined();
      expect(types()).toEqual(["superseded"]);
    });
  });

  /** The bug this module exists for: storage was off, and the image was thrown away for good. */
  describe("when the cover cannot be stored", () => {
    it("publishes the text and keeps the image until storage is back", async () => {
      uploadCover.mockRejectedValue(apiError("storage_unconfigured", 503));
      const id = given();
      await pass(24 * 60 * 60_000);

      expect(store.get(id)).toMatchObject({ stage: "cover", problem: "storage-off" });
      expect(saveDetails).toHaveBeenCalledTimes(1);

      uploadCover.mockResolvedValue({});
      await pass(5 * 60_000);
      expect(types()).toEqual(["saved", "done"]);
    });

    it("stops when this image will never be accepted, and stays stopped after a reload", async () => {
      uploadCover.mockRejectedValue(apiError("cover_too_large", 413));
      const id = given();
      await pass(60 * 60_000);
      expect(store.get(id)).toMatchObject({ stage: "cover", problem: "cover-rejected" });

      const other = openTab();
      await pass(60 * 60_000);
      expect(other.store.get(id)).toMatchObject({ stage: "cover", problem: "cover-rejected" });
      expect(uploadCover).toHaveBeenCalledTimes(1);
      other.close();
    });

    // The server was restored from a backup that is older than the text.
    it("sends the text again when the server does not expect this image", async () => {
      uploadCover.mockRejectedValueOnce(apiError("cover_mismatch", 409));
      const id = given();
      await pass(60_000);

      expect(saveDetails).toHaveBeenCalledTimes(2);
      expect(store.get(id)?.stage).toBe("done");
    });

    it("does that slowly, should the two never agree", async () => {
      uploadCover.mockRejectedValue(apiError("cover_mismatch", 409));
      given();
      await pass(10 * 60_000);
      expect(uploadCover.mock.calls.length).toBeLessThanOrEqual(11);
    });
  });

  describe("when the tab is closed on the way", () => {
    it("goes on from the same step in the next one", async () => {
      uploadCover.mockRejectedValue(offline());
      const id = given();
      await settle();
      stop();

      uploadCover.mockReset().mockResolvedValue({});
      const next = openTab();
      await settle();

      expect(saveDetails).toHaveBeenCalledTimes(1); // the text was already there
      expect(uploadCover).toHaveBeenCalledTimes(1);
      expect(new Uint8Array(uploadCover.mock.calls[0][1])).toEqual(new Uint8Array(COVER.bytes));
      expect(next.store.get(id)?.stage).toBe("done");
      next.close();
    });

    it("finds the campaign of a transaction that was still on its way", async () => {
      stop();
      const { id } = store.add(DETAILS, { stage: "wallet", basedOn: 0 });
      store.update(id, { stage: "mining", txHash: TX });
      await settle();

      const next = openTab();
      await settle();

      expect(findCampaign).toHaveBeenCalledWith(TX, CREATOR);
      expect(next.store.get(id)).toMatchObject({ stage: "signing", campaign: CAMPAIGN });
      expect(types()).toEqual(["created"]);
      next.close();
    });

    it("says so if that transaction failed", async () => {
      findCampaign.mockRejectedValue(new CreationFailed("reverted", "0xf00d"));
      const { id } = store.add(DETAILS, { stage: "wallet", basedOn: 0 });
      store.update(id, { stage: "mining", txHash: TX });
      await settle();

      expect(store.get(id)).toBeUndefined();
      expect(types()).toEqual(["not-created"]);
    });

    it("keeps asking while the network has not answered yet", async () => {
      findCampaign.mockRejectedValueOnce(new Error("not found"));
      const { id } = store.add(DETAILS, { stage: "wallet", basedOn: 0 });
      store.update(id, { stage: "mining", txHash: TX });
      await pass(1_500);

      expect(store.get(id)?.stage).toBe("signing");
    });
  });

  it("leaves a creation alone while its form is taking care of it", async () => {
    const { id } = store.add(DETAILS, { stage: "wallet", basedOn: 0 });
    store.hold(id);
    store.update(id, { stage: "mining", txHash: TX });
    await pass(60_000);
    expect(findCampaign).not.toHaveBeenCalled();

    store.release(id);
    await settle();
    expect(store.get(id)?.stage).toBe("signing");
  });

  it("never opens the wallet: unsigned details wait for a person", async () => {
    const { id } = store.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 });
    await pass(60 * 60_000);

    expect(store.get(id)?.stage).toBe("signing");
    expect(saveDetails).not.toHaveBeenCalled();
  });

  // The answer belongs to a version that is no longer wanted.
  it("ignores an answer that arrives after the details were changed", async () => {
    let answer!: () => void;
    saveDetails.mockReturnValueOnce(new Promise<void>((resolve) => (answer = resolve)));
    given();
    await settle();

    const changed = store.add({ ...DETAILS, name: "Renamed" }, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 });
    answer();
    await settle();

    expect(store.all()).toMatchObject([{ id: changed.id, stage: "signing", name: "Renamed" }]);
    expect(types()).toEqual([]);
  });

  it("agrees with another tab that does the same work", async () => {
    const other = openTab();
    await settle();
    saveDetails.mockRejectedValueOnce(offline());
    const id = given();
    await pass(1_500);

    expect(store.get(id)?.stage).toBe("done");
    expect(other.store.get(id)?.stage).toBe("done");

    await pass(130_000);
    expect(store.all()).toEqual([]);
    expect(other.store.all()).toEqual([]);
    other.close();
  });

  it("works without a disk, for as long as the tab is open", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    disk.break();
    const id = given();
    await settle();
    expect(store.get(id)?.stage).toBe("done");
  });
});

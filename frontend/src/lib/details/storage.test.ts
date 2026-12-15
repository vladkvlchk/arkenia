import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserStorage } from "./storage";
import { createDetailsStore } from "./store";
import { CAMPAIGN, CHAIN_ID, COVER, DETAILS } from "./test-helpers";
import type { PendingDetails } from "./types";

const record = (id: string): PendingDetails => ({
  ...DETAILS,
  id,
  rev: "1",
  chainId: CHAIN_ID,
  stage: "signing",
  campaign: CAMPAIGN,
  createdAt: 0,
  basedOn: 0,
  attempt: 0,
  retryAt: 0,
});

/** Delivers to every other channel of the same name, never to the sender, like the real one. */
class FakeChannel extends EventTarget {
  static all: FakeChannel[] = [];
  constructor() {
    super();
    FakeChannel.all.push(this);
  }
  postMessage() {
    FakeChannel.all.filter((c) => c !== this).forEach((c) => c.dispatchEvent(new Event("message")));
  }
}

beforeEach(() => {
  FakeChannel.all = [];
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("BroadcastChannel", FakeChannel);
});
afterEach(() => void vi.unstubAllGlobals());

/** Writes a record the way the site before CampaignV4 did: into its own database. */
function saveInOldDatabase(value: object): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("arkenia-details", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pending", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("pending", "readwrite");
      tx.objectStore("pending").put(value);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => reject(tx.error);
    };
  });
}

describe("browser storage", () => {
  // Those records are about V3 campaigns. Read here, they would try for days to publish details
  // for campaigns that the server no longer knows.
  it("does not read what the site stored before CampaignV4, and deletes it", async () => {
    await saveInOldDatabase(record("old"));

    expect(await browserStorage().load()).toEqual([]);
    await vi.waitFor(async () =>
      expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("arkenia-details")
    );
  });

  it("gives back in the next visit what was saved in this one, image bytes included", async () => {
    await browserStorage().save(record("a"));

    const [found] = await browserStorage().load();
    expect(found).toMatchObject({ id: "a", name: "Aurora Compute", stage: "signing" });
    const cover = found.cover as typeof COVER;
    expect(new Uint8Array(cover.bytes)).toEqual(new Uint8Array(COVER.bytes));
  });

  it("replaces a record, and removes it", async () => {
    const storage = browserStorage();
    await storage.save(record("a"));
    await storage.save({ ...record("a"), name: "Renamed" });
    await storage.save(record("b"));
    expect((await storage.load()).map((r) => [r.id, r.name])).toEqual([
      ["a", "Renamed"],
      ["b", "Aurora Compute"],
    ]);

    await storage.remove("a");
    expect((await storage.load()).map((r) => r.id)).toEqual(["b"]);
  });

  // A cover is stopped for good with `Infinity`, and JSON would have turned that into null.
  it("keeps `Infinity`", async () => {
    await browserStorage().save({ ...record("a"), retryAt: Infinity });
    expect((await browserStorage().load())[0].retryAt).toBe(Infinity);
  });

  it("tells the other tabs, once the change can be read", async () => {
    const [here, there] = [browserStorage(), browserStorage()];
    const seen: string[][] = [];
    const told = vi.fn(async () => seen.push((await there.load()).map((r) => r.id)));
    there.onChange(told);
    const toldMyself = vi.fn();
    here.onChange(toldMyself);

    await here.save(record("a"));
    await vi.waitFor(() => expect(seen).toEqual([["a"]]));
    expect(toldMyself).not.toHaveBeenCalled();
  });

  it("opens the database again after the browser has closed it", async () => {
    const storage = browserStorage();
    await storage.save(record("a"));

    // Another tab with a later version of the app needs this one out of the way.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("arkenia-details-v4");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("this tab did not let go"));
    });

    await storage.save(record("b"));
    expect((await storage.load()).map((r) => r.id)).toEqual(["b"]);
  });

  it("fails without a database, and tries again the next time", async () => {
    const working = indexedDB;
    vi.stubGlobal("indexedDB", undefined);
    const storage = browserStorage();
    await expect(storage.save(record("a"))).rejects.toThrow();

    vi.stubGlobal("indexedDB", working);
    await storage.save(record("a"));
    expect(await storage.load()).toHaveLength(1);
  });

  it("works without a channel to other tabs", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const storage = browserStorage();
    storage.onChange(() => {});
    await storage.save(record("a"));
    expect(await storage.load()).toHaveLength(1);
  });

  it("carries the store's records from one visit to the next", async () => {
    const before = createDetailsStore(browserStorage(), CHAIN_ID);
    const { id, saved } = before.add(DETAILS, { stage: "wallet", basedOn: 0 });
    await saved;

    const after = createDetailsStore(browserStorage(), CHAIN_ID);
    await after.load();
    expect(after.get(id)).toMatchObject({ name: "Aurora Compute", stage: "wallet" });
  });
});

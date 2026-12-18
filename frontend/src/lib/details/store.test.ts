import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDetailsStore } from "./store";
import { CREATOR, CAMPAIGN, CHAIN_ID, DETAILS, fakeDisk, settle, TX } from "./test-helpers";

const DAY = 24 * 60 * 60_000;

describe("the store of pending details", () => {
  let disk: ReturnType<typeof fakeDisk>;
  let now: number;
  const openTab = (chainId = CHAIN_ID) => createDetailsStore(disk.tab(), chainId, () => now);

  const newCampaign = { stage: "wallet", basedOn: 0 } as const;
  const edit = { stage: "signing", campaign: CAMPAIGN, basedOn: 0 } as const;

  beforeEach(() => {
    disk = fakeDisk();
    now = Date.parse("2026-12-02T12:00:00Z");
  });
  afterEach(() => void vi.restoreAllMocks());

  it("shows a change at once, and has it on disk when `saved` resolves", async () => {
    const tab = openTab();
    const { id, saved } = tab.add(DETAILS, newCampaign);

    expect(tab.get(id)).toMatchObject({ name: "Aurora Compute", stage: "wallet", creator: CREATOR });
    await saved;
    expect(disk.files.get(id)).toMatchObject({ name: "Aurora Compute" });
  });

  it("tells its listeners about every change, and stops when asked to", () => {
    const tab = openTab();
    const listener = vi.fn();
    const off = tab.subscribe(listener);
    const { id } = tab.add(DETAILS, edit);
    tab.note(id, { prompting: true });
    expect(listener).toHaveBeenCalledTimes(2);

    off();
    tab.remove(id);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("brings a change back after a reload, cover included", async () => {
    const before = openTab();
    const { id, saved } = before.add(DETAILS, newCampaign);
    await saved;

    const after = openTab();
    await after.load();
    expect(after.get(id)).toMatchObject({ name: "Aurora Compute", cover: { kind: "set", type: "image/png" } });
  });

  // A pause of five minutes, or an open wallet window, means nothing to the next page.
  it("starts the current step afresh after a reload", async () => {
    const before = openTab();
    const { id } = before.add(DETAILS, edit);
    before.update(id, { stage: "saving" });
    before.note(id, { attempt: 7, retryAt: now + 60_000, problem: "unreachable", prompting: true });
    await settle();

    const after = openTab();
    await after.load();
    expect(after.get(id)).toMatchObject({ stage: "saving", attempt: 0, retryAt: 0, prompting: false });
    expect(after.get(id)?.problem).toBeUndefined();
  });

  it("remembers what only a person can solve", async () => {
    const before = openTab();
    const { id } = before.add(DETAILS, edit);
    before.update(id, { stage: "signing", problem: "expired" });
    await settle();

    const after = openTab();
    await after.load();
    expect(after.get(id)?.problem).toBe("expired");
  });

  it("ignores the changes of another network", async () => {
    await openTab(8453).add(DETAILS, newCampaign).saved;
    const testnet = openTab();
    await testnet.load();
    expect(testnet.all()).toEqual([]);
  });

  describe("another tab", () => {
    it("sees what this one does", async () => {
      const [a, b] = [openTab(), openTab()];
      await Promise.all([a.load(), b.load()]);

      const { id } = a.add(DETAILS, edit);
      await settle();
      expect(b.get(id)?.stage).toBe("signing");

      a.update(id, { stage: "saving", signature: "0xsigned" });
      await settle();
      expect(b.get(id)).toMatchObject({ stage: "saving", signature: "0xsigned" });

      a.remove(id);
      await settle();
      expect(b.all()).toEqual([]);
    });

    it("does not disturb how a step is going here", async () => {
      const [a, b] = [openTab(), openTab()];
      await Promise.all([a.load(), b.load()]);
      const { id } = a.add(DETAILS, edit);
      await settle();
      b.note(id, { prompting: true });

      a.add(DETAILS, { ...edit, campaign: "0x9999999999999999999999999999999999999999" });
      await settle();

      expect(b.all()).toHaveLength(2);
      expect(b.get(id)?.prompting).toBe(true);
    });
  });

  // Two tabs write at their own pace, so what one of them reads may be a moment old.
  describe("when the disk is a moment behind", () => {
    it("does not bring back what was removed here", async () => {
      const here = openTab();
      await here.load();
      const { id, saved } = here.add(DETAILS, edit);
      await saved;

      // The other tab saves something; this one reads the list, and removes its record meanwhile.
      openTab().add({ ...DETAILS, name: "Other" }, newCampaign);
      await Promise.resolve();
      here.remove(id);
      disk.files.set(id, { ...disk.files.get(id)!, id, rev: "1", chainId: CHAIN_ID } as never);
      await settle();
      expect(here.get(id)).toBeUndefined();
    });

    // Two create forms, both with an open wallet window: the second one takes the first one's place.
    it("does not take a record away from the form that is working on it", async () => {
      const here = openTab();
      const there = openTab();
      await Promise.all([here.load(), there.load()]);
      const first = here.add(DETAILS, newCampaign).id;
      here.hold(first);
      await settle();
      there.add({ ...DETAILS, name: "Second" }, newCampaign);
      await settle();
      expect(disk.files.has(first)).toBe(false);
      expect(here.get(first)).toMatchObject({ name: "Aurora Compute" });

      here.update(first, { stage: "mining", txHash: TX });
      await settle();
      expect([...disk.files.values()].map((r) => [r.name, r.stage])).toContainEqual(["Aurora Compute", "mining"]);
    });
  });

  describe("when the disk does not work", () => {
    beforeEach(() => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      disk.break();
    });

    it("goes on in memory", async () => {
      const tab = openTab();
      await tab.load();
      const { id, saved } = tab.add(DETAILS, newCampaign);
      await saved;
      tab.update(id, { stage: "mining", txHash: TX });
      expect(tab.get(id)).toMatchObject({ stage: "mining", txHash: TX });
    });
  });

  // The disk is not asked again, so what it refused exists only here.
  it("keeps what the disk refused when another tab changes something", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const storage = disk.tab();
    const tab = createDetailsStore({ ...storage, save: () => Promise.reject(new Error("full")) }, CHAIN_ID);
    const other = openTab();
    await Promise.all([tab.load(), other.load()]);
    const { id } = tab.add(DETAILS, edit);

    other.add(DETAILS, newCampaign);
    await settle();
    expect(tab.all().map((r) => r.id)).toContain(id);
    expect(tab.all()).toHaveLength(2);
  });

  describe("one change at a time", () => {
    it("a newer change of the same campaign takes over", async () => {
      const tab = openTab();
      tab.add(DETAILS, edit);
      const second = tab.add({ ...DETAILS, name: "Renamed" }, edit);
      await settle();

      expect(tab.all().map((r) => r.id)).toEqual([second.id]);
      expect([...disk.files.keys()]).toEqual([second.id]);
    });

    it("so does a second try of the create form", () => {
      const tab = openTab();
      tab.add(DETAILS, newCampaign);
      const second = tab.add(DETAILS, newCampaign);
      expect(tab.all().map((r) => r.id)).toEqual([second.id]);
    });

    it("a campaign that is already on its way is not replaced by the next one", () => {
      const tab = openTab();
      const first = tab.add(DETAILS, newCampaign);
      tab.update(first.id, { stage: "mining", txHash: TX });
      tab.add(DETAILS, newCampaign);
      expect(tab.all()).toHaveLength(2);
    });
  });

  it("gives up on what has been left alone for too long", () => {
    const tab = openTab();
    const unsent = tab.add(DETAILS, newCampaign).id;
    const unsigned = tab.add(DETAILS, edit).id;
    const left = () => {
      tab.removeExpired();
      return tab.all().map((r) => r.id);
    };

    now += 7 * DAY;
    expect(left()).toEqual([unsent, unsigned]);
    now += 1;
    expect(left()).toEqual([unsigned]);
    now += 23 * DAY;
    expect(left()).toEqual([]);
  });

  it("changes the version with every step, and not with a note", () => {
    const tab = openTab();
    const { id } = tab.add(DETAILS, edit);
    const first = tab.get(id)!.rev;
    tab.note(id, { attempt: 1 });
    expect(tab.get(id)!.rev).toBe(first);
    tab.update(id, { stage: "saving" });
    expect(tab.get(id)!.rev).not.toBe(first);
  });
});

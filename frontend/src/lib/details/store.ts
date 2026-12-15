/**
 * The pending details of this browser, as one list that React can subscribe to. Every change is
 * made in memory first, so the screens never wait for the disk, and is then written to storage.
 */

import { isExpired } from "./machine";
import type { DetailsStorage } from "./storage";
import type { NewDetails, PendingDetails } from "./types";

export type DetailsStore = ReturnType<typeof createDetailsStore>;

/** A step that starts again: no failed tries, nothing wrong, no open wallet window. */
const FRESH = { problem: undefined, attempt: 0, retryAt: 0, prompting: false } as const;

const newId = () => globalThis.crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

export function createDetailsStore(storage: DetailsStorage, chainId: number, now: () => number = Date.now) {
  let records: readonly PendingDetails[] = [];
  let loading: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  /** Not on disk: being written, or refused by it. A reload from disk must not drop these. */
  const unsaved = new Set<string>();
  /** Records whose creation a form in this very tab is still taking care of. */
  const held = new Set<string>();
  /** Removed here. The disk may still show them for a moment, or for good if it refuses to delete. */
  const removed = new Set<string>();

  const get = (id: string) => records.find((r) => r.id === id);

  function set(next: readonly PendingDetails[]) {
    if (next.length === 0 && records.length === 0) return;
    records = next;
    listeners.forEach((notify) => notify());
  }

  async function write(record: PendingDetails): Promise<void> {
    unsaved.add(record.id);
    try {
      await storage.save(record);
      if (get(record.id)?.rev === record.rev) unsaved.delete(record.id);
    } catch (e) {
      console.warn("[details] kept in memory only:", e);
    }
  }

  /** Takes over what is on disk. A record that has not changed there keeps how it is going here. */
  async function refresh() {
    const stored = (await storage.load()).filter((r) => r.chainId === chainId);
    const mine = new Map(records.map((r) => [r.id, r]));
    const fromDisk = stored
      .filter((r) => !unsaved.has(r.id) && !removed.has(r.id))
      .map((r) => {
        const known = mine.get(r.id);
        return known?.rev === r.rev ? known : { ...r, ...FRESH, problem: r.problem, retryAt: lasting(r) };
      });
    const taken = new Set(fromDisk.map((r) => r.id));
    // A form that is open in another tab may have put its own record in place of the held one.
    set([...fromDisk, ...records.filter((r) => !taken.has(r.id) && (unsaved.has(r.id) || held.has(r.id)))]);
  }

  function remove(id: string): void {
    if (!get(id)) return;
    removed.add(id);
    unsaved.delete(id);
    set(records.filter((r) => r.id !== id));
    void storage.remove(id).catch(() => {});
  }

  return {
    all: () => records,
    get,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Reads what an earlier visit left behind. Safe to call many times. */
    load(): Promise<void> {
      loading ??= (async () => {
        try {
          storage.onChange(() => void refresh().catch(() => {}));
          await refresh();
        } catch (e) {
          console.warn("[details] nothing could be read from storage:", e);
        }
      })();
      return loading;
    },

    /** `saved` resolves once the record is on disk, or once it is certain that it will not be. */
    add(
      details: NewDetails,
      start: Pick<PendingDetails, "stage" | "basedOn" | "campaign">
    ): { id: string; saved: Promise<void> } {
      const record: PendingDetails = { ...details, ...start, ...FRESH, id: newId(), rev: newId(), chainId, createdAt: now() };
      // One change at a time: a newer one for the same campaign, or a newer unsent one, takes over.
      records
        .filter((r) =>
          record.campaign ? r.campaign === record.campaign : r.stage === "wallet" && r.creator === record.creator
        )
        .forEach((r) => remove(r.id));
      set([...records, record]);
      return { id: record.id, saved: write(record) };
    },

    /** A step forward: goes to disk, and the new step starts afresh. */
    update(id: string, change: Partial<PendingDetails>): void {
      const record = get(id);
      if (!record) return;
      const next: PendingDetails = { ...record, ...FRESH, ...change, rev: newId() };
      set(records.map((r) => (r.id === id ? next : r)));
      void write(next);
    },

    /** How the current step is going. Stays in memory. */
    note(id: string, change: Pick<Partial<PendingDetails>, "problem" | "attempt" | "retryAt" | "prompting">): void {
      if (get(id)) set(records.map((r) => (r.id === id ? { ...r, ...change } : r)));
    },

    remove,
    removeExpired: () => records.filter((r) => isExpired(r, now())).forEach((r) => remove(r.id)),

    hold: (id: string) => void held.add(id),
    release(id: string): void {
      held.delete(id);
      set([...records]); // lets the sync look at it
    },
    isHeld: (id: string) => held.has(id),
  };
}

/** `Infinity` means "never again by itself", and that has to survive a reload. */
const lasting = (record: PendingDetails) => (record.retryAt === Infinity ? Infinity : 0);

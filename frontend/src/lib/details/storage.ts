/**
 * Where pending details survive a reload: IndexedDB, because a cover is too big for localStorage.
 * Every failure here (private mode, full disk, blocked database) is survivable: the details then
 * live in memory, for as long as the tab does.
 */

import type { PendingDetails } from "./types";

export interface DetailsStorage {
  load(): Promise<PendingDetails[]>;
  save(record: PendingDetails): Promise<void>;
  remove(id: string): Promise<void>;
  /** Calls back when another tab has changed something. */
  onChange(callback: () => void): void;
}

/**
 * The site before CampaignV4 kept its records under another name. Every one of them is about a V3
 * campaign, which this site no longer reads, so they are not read here, and that database is deleted.
 */
const NAME = "arkenia-details-v4";
const OLD_NAMES = ["arkenia-details"];
const TABLE = "pending";

/** Best effort. A tab that still runs the old site may hold it open: it goes once that tab closes. */
function deleteOld(): void {
  for (const name of OLD_NAMES) {
    try {
      indexedDB.deleteDatabase(name).onerror = () => {};
    } catch {
      // Nothing to clean up, or no way to: either is fine.
    }
  }
}

export function browserStorage(): DetailsStorage {
  let opening: Promise<IDBDatabase> | undefined;

  function open(): Promise<IDBDatabase> {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      deleteOld();
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(TABLE, { keyPath: "id" });
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("the database is blocked by another tab"));
      request.onsuccess = () => {
        const db = request.result;
        // A later version of the app, or the browser itself, may need it closed. Open it again then.
        const forget = () => (opening = undefined);
        db.onclose = forget;
        db.onversionchange = () => {
          db.close();
          forget();
        };
        resolve(db);
      };
    }).catch((e) => {
      opening = undefined;
      throw e;
    });
    return opening;
  }

  async function run<T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, mode);
      const request = act(tx.objectStore(TABLE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error);
    });
  }

  // Tells the other tabs; a channel does not deliver to itself. Opened on first use, and never on
  // the server, where it would keep the process from exiting.
  let opened: BroadcastChannel | undefined;
  const channel = () =>
    typeof window === "undefined" || typeof BroadcastChannel === "undefined"
      ? undefined
      : (opened ??= new BroadcastChannel(NAME));
  const announce = () => channel()?.postMessage("changed");

  return {
    load: () => run("readonly", (table) => table.getAll() as IDBRequest<PendingDetails[]>),
    save: (record) => run("readwrite", (table) => table.put(record)).then(announce),
    remove: (id) => run("readwrite", (table) => table.delete(id)).then(announce),
    onChange: (callback) => channel()?.addEventListener("message", callback),
  };
}

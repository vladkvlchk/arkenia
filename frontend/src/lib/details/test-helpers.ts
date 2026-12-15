import { ApiError } from "../api/client";
import type { DetailsStorage } from "./storage";
import type { CoverImage } from "./cover";
import type { NewDetails, PendingDetails } from "./types";

export const CHAIN_ID = 84532;
export const CREATOR = "0x1234567890abcdef1234567890abcdef12345678" as const;
export const CAMPAIGN = "0xce9ce282137528c916a15ad5542403bff51845ca" as const;
export const TX = "0xaaaa" as const;

export const COVER: CoverImage = {
  kind: "set",
  digest: "ab".repeat(32),
  type: "image/png",
  bytes: new Uint8Array([1, 2, 3]).buffer,
};

export const DETAILS: NewDetails = {
  creator: CREATOR,
  name: "Aurora Compute",
  description: "GPU cycles.",
  cover: COVER,
};

/** A disk that outlives any one store, as IndexedDB does: two stores on it are two tabs. */
export function fakeDisk() {
  const files = new Map<string, PendingDetails>();
  const tabs = new Set<() => void>();
  let broken = false;

  return {
    files,
    break: () => (broken = true),
    /** The storage as one tab sees it. A tab is told about the other tabs' changes, not its own. */
    tab(): DetailsStorage {
      let callback: (() => void) | undefined;
      const changed = () => tabs.forEach((tell) => tell !== callback && tell());
      const work = async <T>(act: () => T): Promise<T> => {
        if (broken) throw new Error("the disk is full");
        return act();
      };
      return {
        load: () => work(() => structuredClone([...files.values()])),
        save: (record) =>
          work(() => void files.set(record.id, structuredClone(record))).then(changed),
        remove: (id) => work(() => void files.delete(id)).then(changed),
        onChange: (cb) => void tabs.add((callback = cb)),
      };
    },
  };
}

export const apiError = (code: string, status: number) => new ApiError(code, code, status);
export const offline = () => apiError("network_error", 0);

/** Lets everything that is already on its way finish. */
export const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

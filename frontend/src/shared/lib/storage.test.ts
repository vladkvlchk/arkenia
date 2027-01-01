import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeStorage } from "./storage";

beforeEach(() => localStorage.clear());

const forbidden = (): Storage => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};
const full = (kept: Record<string, string> = {}): Storage =>
  ({
    getItem: (key: string) => kept[key] ?? null,
    setItem: () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    },
    removeItem: (key: string) => void delete kept[key],
  }) as unknown as Storage;

describe("safeStorage", () => {
  it("keeps things in the storage of the browser", () => {
    const storage = safeStorage(() => localStorage);
    storage.set("a", "1");
    expect(localStorage.getItem("a")).toBe("1");
    expect(storage.get("a")).toBe("1");
    storage.remove("a");
    expect(localStorage.getItem("a")).toBeNull();
    expect(storage.get("a")).toBeUndefined();
  });

  it("sees what another tab has written", () => {
    const storage = safeStorage(() => localStorage);
    storage.set("a", "1");
    localStorage.setItem("a", "2");
    expect(storage.get("a")).toBe("2");
  });

  it("works for as long as the page is open where the browser forbids it", () => {
    const storage = safeStorage(forbidden);
    expect(storage.get("a")).toBeUndefined();
    storage.set("a", "1");
    expect(storage.get("a")).toBe("1");
    storage.remove("a");
    expect(storage.get("a")).toBeUndefined();
  });

  it("does not go back to the old words when the new ones do not fit", () => {
    const browser = full({ a: "old" });
    const storage = safeStorage(() => browser);
    storage.set("a", "new");
    expect(storage.get("a")).toBe("new");
    storage.remove("a");
    expect(storage.get("a")).toBeUndefined();
  });

  it("does not keep a copy of what fitted later", () => {
    const open = vi.fn(() => full());
    const storage = safeStorage(open);
    storage.set("a", "1");
    open.mockImplementation(() => localStorage);
    storage.set("a", "2");
    localStorage.setItem("a", "3");
    expect(storage.get("a")).toBe("3");
  });
});

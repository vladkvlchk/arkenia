/**
 * A storage of the browser that never fails. What it does not take, because it is full or not allowed, stays in the
 * memory of this tab.
 */
export function safeStorage(open: () => Storage) {
  const memory = new Map<string, string>();
  return {
    get(key: string): string | undefined {
      const kept = memory.get(key);
      if (kept !== undefined) return kept;
      try {
        return open().getItem(key) ?? undefined;
      } catch {
        return undefined;
      }
    },
    set(key: string, value: string): void {
      try {
        open().setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    remove(key: string): void {
      memory.delete(key);
      try {
        open().removeItem(key);
      } catch {
        // Then it never got there.
      }
    },
  };
}

export type SafeStorage = ReturnType<typeof safeStorage>;

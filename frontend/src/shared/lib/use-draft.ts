"use client";

import { useCallback, useState } from "react";
import { safeStorage } from "@/shared/lib/storage";

const drafts = safeStorage(() => sessionStorage);

/**
 * What somebody has typed and not sent. It outlives the field: another tab of the page takes that away, and so does a
 * phone that reloads the page after a visit to the wallet.
 */
export function useDraft(of: string): [string, (text: string) => void] {
  const key = `arkenia:draft:${of}`;
  const [text, setText] = useState(() => drafts.get(key) ?? "");
  const write = useCallback(
    (text: string) => {
      setText(text);
      if (text) drafts.set(key, text);
      else drafts.remove(key);
    },
    [key]
  );
  return [text, write];
}

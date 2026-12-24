/** Signing in, wired to the API, the wallet and the storage of this browser. */

import { signMessage } from "wagmi/actions";
import { safeStorage } from "@/shared/lib/storage";
import { api } from "../api/client";
import { activeChain, wagmiConfig } from "../config";
import { createSessions } from "./session";

export { NotSignedIn } from "./session";

export const sessions = createSessions({
  server: api,
  signMessage: (account, message) => signMessage(wagmiConfig, { account, message }),
  storage: safeStorage(() => localStorage),
  chainId: activeChain.id,
  site: () => window.location,
});

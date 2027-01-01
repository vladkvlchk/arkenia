/** The one step that needs the wallet: asking the creator to sign the details. */

import type { api, SignedDetails } from "../api/client";
import { buildDetailsMessage } from "../api/client";
import { timeOf } from "./machine";
import type { DetailsStore } from "./store";
import { coverLine } from "./sync";
import type { Address, Hex } from "./types";

interface Deps {
  store: DetailsStore;
  server: Pick<typeof api, "detailsForSigning">;
  /** Opens the wallet. Must refuse if `account` is not the connected one. */
  signMessage: (account: Address, message: string) => Promise<Hex>;
}

/** The wallet should not stay closed for long because our server is down. */
const ASK_SERVER_FOR_MS = 4_000;

export type SignResult = "signed" | "not-signed" | "superseded";

export async function signDetails({ store, server, signMessage }: Deps, id: string): Promise<SignResult> {
  const record = store.get(id);
  if (!record?.campaign || record.stage !== "signing") return "not-signed";

  store.note(id, { prompting: true, problem: undefined });
  try {
    const { storedAt, time } = await askServer(server, record.campaign);
    // Somebody (the same creator, on another device) has published a newer version since this one
    // was started. Signing now would put the older text back.
    if (storedAt > Math.max(record.basedOn, timeOf(record.issuedAt))) {
      store.remove(id);
      return "superseded";
    }

    const issuedAt = new Date(Math.max(time, storedAt + 1, timeOf(record.issuedAt) + 1)).toISOString();
    const details: Omit<SignedDetails, "signature"> = {
      name: record.name,
      description: record.description,
      links: record.links,
      cover: coverLine(record),
      issuedAt,
    };
    const message = buildDetailsMessage({ chainId: record.chainId, campaign: record.campaign, ...details });
    const signature = await signMessage(record.creator, message);
    // Asked twice, the wallet may answer twice. The first answer has moved the record on.
    if (store.get(id)?.stage === "signing") store.update(id, { stage: "saving", issuedAt, signature });
    return "signed";
  } catch (e) {
    if (store.get(id)?.stage === "signing") {
      store.note(id, { prompting: false, problem: isWrongWallet(e) ? "wrong-wallet" : "declined" });
    }
    return "not-signed";
  }
}

/** The stored version's time, and the right time. Without an answer: nothing stored, our own clock. */
async function askServer(server: Deps["server"], campaign: Address) {
  try {
    const { metadata, serverTime } = await server.detailsForSigning(campaign, ASK_SERVER_FOR_MS);
    return { storedAt: timeOf(metadata.issuedAt), time: timeOf(serverTime) || Date.now() };
  } catch {
    return { storedAt: 0, time: Date.now() };
  }
}

/** wagmi refuses before the wallet opens when the asked-for account is not connected. */
function isWrongWallet(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return (
    name === "ConnectorAccountNotFoundError" ||
    name === "ConnectorNotConnectedError" ||
    name === "ConnectorUnavailableReconnectingError"
  );
}

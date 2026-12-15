/**
 * What went wrong with something a person started, in words for that person.
 *
 * Wallets and libraries answer with a report for developers: arguments, call data, a link to their
 * manual. None of it may reach the screen. What cannot be recognised gets one plain sentence, and
 * the report waits behind "Copy details".
 */

import type { ToastOptions } from "@/shared/ui";
import { CHAIN_NAME, IS_TESTNET, TEST_ETH_URL, TOKEN_SYMBOL } from "@/shared/config";
import { ApiError } from "../api/client";
import { TransactionStopped, TransactionUnconfirmed } from "./confirm";
import { causes, isDeclined, type Cause } from "./declined";

interface Explanation {
  /**
   * - `stopped`: the person's own decision, so nothing is wrong.
   * - `failed`: it did not happen.
   * - `unknown`: it may have happened. Calling that a failure would make them do it twice.
   */
  outcome: "stopped" | "failed" | "unknown";
  text: string;
  link?: ToastOptions["link"];
  txHash?: string;
  details?: string;
}

/** A noun, as in "Deposit cancelled" and "Deposit failed". Or the titles themselves. */
export type What = string | Record<Explanation["outcome"], string>;

export function failureToast(what: What, error: unknown): ToastOptions {
  const { outcome, text, ...rest } = explain(error);
  const step = error instanceof TransactionStopped || error instanceof TransactionUnconfirmed ? error.step : undefined;
  return { title: titles(step ?? what)[outcome], description: text, intent: INTENT[outcome], ...rest };
}

const titles = (what: What) =>
  typeof what === "string"
    ? { stopped: `${what} cancelled`, failed: `${what} failed`, unknown: `${what} not confirmed yet` }
    : what;

const INTENT = { stopped: "default", failed: "danger", unknown: "info" } as const;

export function explain(error: unknown): Explanation {
  if (error instanceof TransactionUnconfirmed) {
    return {
      outcome: "unknown",
      text: "It was sent, but the network has not confirmed it. Check it before you try again.",
      txHash: error.txHash,
    };
  }
  if (error instanceof TransactionStopped) {
    return error.reason === "replaced"
      ? { outcome: "stopped", text: "You replaced the transaction in your wallet.", txHash: error.txHash }
      : {
          outcome: "failed",
          text: "The contract refused it. Only the network fee was spent.",
          txHash: error.txHash,
        };
  }
  if (error instanceof ApiError) return fromServer(error);

  // Before the contract's reasons: some wallets report a refusal the way they report a revert.
  if (isDeclined(error)) return { outcome: "stopped", text: "You declined it in your wallet." };

  const chain = causes(error);
  const refused = chain.find((e) => e.data?.errorName)?.data?.errorName;
  if (refused && CONTRACT[refused]) return { outcome: "failed", text: CONTRACT[refused] };

  for (const { is, ...known } of WALLET) if (chain.some(is)) return { outcome: "failed", ...known };

  return {
    outcome: "failed",
    text: chain.some((e) => e.name === "ContractFunctionRevertedError")
      ? "The contract refused it."
      : "Something went wrong. Check the activity in your wallet before you try again.",
    details: report(error),
  };
}

const says = (e: Cause, pattern: RegExp) =>
  [e.message, e.shortMessage, e.details].some((text) => text && pattern.test(text));

/** What a wallet, or the network behind it, can be unable to do. All of it before anything is sent. */
const WALLET: { is: (e: Cause) => boolean; text: string; link?: ToastOptions["link"] }[] = [
  {
    is: (e) => says(e, /insufficient funds|exceeds the balance of the account|exceeds transaction sender account balance/i),
    text: `Your wallet needs a little ETH on ${CHAIN_NAME} to pay the network fee.`,
    ...(IS_TESTNET && { link: { label: "Get test ETH", href: TEST_ETH_URL } }),
  },
  {
    is: (e) =>
      ["ChainMismatchError", "ConnectorChainMismatchError", "SwitchChainError", "SwitchChainNotSupportedError"].includes(e.name ?? "") ||
      e.code === 4901 ||
      e.code === 4902,
    text: `Your wallet is on another network. Switch it to ${CHAIN_NAME} and try again.`,
  },
  {
    is: (e) => e.code === -32002 || says(e, /already pending/i),
    text: "Your wallet already has a request open. Finish it there, then try again.",
  },
  {
    is: (e) =>
      ["ConnectorNotConnectedError", "ConnectorAccountNotFoundError", "ConnectorUnavailableReconnectingError"].includes(e.name ?? "") ||
      e.code === 4100 ||
      e.code === 4900,
    text: "Your wallet is not connected any more. Connect it and try again.",
  },
  {
    is: (e) => says(e, /nonce too low|already known|replacement transaction underpriced/i),
    text: "An earlier transaction from your wallet is still waiting. Let it finish, then try again.",
  },
  {
    is: (e) =>
      ["HttpRequestError", "TimeoutError", "WebSocketRequestError", "LimitExceededRpcError"].includes(e.name ?? "") ||
      says(e, /failed to fetch|network ?error|load failed|too many requests|rate limit/i),
    text: "The network did not answer. Try again in a minute.",
  },
];

/** The contract's own reasons, those a person can meet from a page of this site. */
const CONTRACT: Record<string, string> = {
  InsufficientRefund: "You have less than that in the pool now. The creator may have deployed a part of it.",
  InsufficientPool: "The pool holds less than that now. Somebody may have taken a refund.",
  DustWithdraw: "That is too little to deploy. The least is 0.01% of the pool.",
  NotCreator: "Only the campaign's creator can do this.",
  DepositsClosed: "This pool is closed, so it takes no new deposits. Refunds and claims still work.",
  EmptyCohort: "Nobody holds shares yet, so there is nobody to pay.",
  ZeroAmount: "There is nothing to move.",
  OrderExpired: "This order has expired.",
  OrderInactive: "This order has been cancelled.",
  Overfill: "Somebody was faster. This order has fewer shares left.",
  MakerNotSettled: "This order cannot be filled until the person who placed it updates their position.",
  InsufficientShares: "There are not that many shares left to sell.",
  SelfFill: "This is your own order.",
  TransferFailed: `The ${TOKEN_SYMBOL} could not be moved. The balance or the approval is too small.`,
};

function fromServer(error: ApiError): Explanation {
  if (error.status === 0 || error.status >= 500 || error.code === "bad_response") {
    return {
      outcome: "unknown",
      text: "Our server did not answer, so we do not know if it arrived. Check before you try again.",
    };
  }
  if (error.status === 429) return { outcome: "failed", text: "That was too many at once. Wait a minute and try again." };
  const text = SERVER[error.code];
  return { outcome: "failed", text: text ?? "Our server did not accept it.", ...(!text && { details: report(error) }) };
}

const SERVER: Record<string, string> = {
  unknown_campaign: "Our server has not seen this campaign yet. Try again in a minute.",
  unknown_cohort: "Our server has not seen this cohort yet. Try again in a minute.",
  too_many_shares: "This cohort has fewer shares than the order.",
  order_expired: "It expired before it arrived. Check the clock of this device.",
  duplicate_order: "You have already placed this order.",
  duplicate_nonce: "You have already placed this order.",
  invalid_signature: "The signature is not from the connected wallet. Check which account is chosen there.",
};

function report(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return `${error.name}: ${error.message}`;
}

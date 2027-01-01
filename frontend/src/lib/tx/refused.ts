/**
 * Whether a contract refused what is in a block already, and why. A receipt says neither of the two for sure.
 */

import {
  ContractFunctionRevertedError,
  getContractError,
  isAddressEqual,
  parseAbi,
  parseEventLogs,
  type Address,
  type BaseError,
  type Hash,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import {
  entryPoint06Address,
  entryPoint07Address,
  entryPoint08Address,
  entryPoint09Address,
} from "viem/account-abstraction";
import { campaignV4Abi } from "../abi/campaignV4";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory";

/** Every reason that a contract of ours can give. */
const REASONS = [...campaignV4Abi, ...campaignV4FactoryAbi].filter(({ type }) => type === "error");

const ENTRY_POINTS = [entryPoint06Address, entryPoint07Address, entryPoint08Address, entryPoint09Address];

const ENTRY_POINT_EVENTS = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
]);

/**
 * A contract wallet, such as the one of Coinbase, sends no transactions of its own (ERC-4337). Somebody else sends one
 * with the requests of several wallets inside, and that one succeeds even when a request in it has failed. Only the
 * entry point tells, in its events.
 *
 * Returns nothing when no request of this account has failed, and the name of the contract's error if there is one.
 */
export function failedRequest(
  { logs }: Pick<TransactionReceipt, "logs">,
  account: Address
): { refusal?: string } | undefined {
  const own = parseEventLogs({ abi: ENTRY_POINT_EVENTS, logs }).filter(
    // Any contract in there can write the same event, about anybody.
    (log) => ENTRY_POINTS.some((known) => isAddressEqual(known, log.address)) && isAddressEqual(log.args.sender, account)
  );
  if (!own.some((log) => log.eventName === "UserOperationEvent" && !log.args.success)) return undefined;

  const reason = own.find((log) => log.eventName === "UserOperationRevertReason");
  if (reason?.eventName !== "UserOperationRevertReason") return {};
  const { data } = new ContractFunctionRevertedError({
    abi: REASONS,
    data: reason.args.revertReason,
    functionName: "handleOps",
  });
  return { refusal: data?.errorName };
}

/** As much of a viem client as is needed. Written out, because that of Base knows a kind of transaction more. */
export interface Witness {
  getTransaction: (of: { hash: Hash }) => Promise<{ from: Address; to: Address | null; input: Hex; value: bigint }>;
  call: PublicClient["call"];
}

/** The outcome is known by now. This only explains it, so nobody waits for it any longer. */
const PATIENCE_MS = 5_000;
const PAUSE_MS = 1_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The name of the error with which the contract refused this transaction, if the network can tell.
 *
 * It is asked what the same transaction would do after that block: whatever came in its way is in there.
 */
export async function refusalOf(
  client: Witness,
  { transactionHash: hash, blockNumber }: Pick<TransactionReceipt, "transactionHash" | "blockNumber">
): Promise<string | undefined> {
  let isLate = false;

  async function ask() {
    while (!isLate) {
      try {
        const { from, to, input, value } = await client.getTransaction({ hash });
        await client.call({ account: from, to, data: input, value, blockNumber });
        return undefined; // Nothing would stop it any more.
      } catch (error) {
        const { cause } = getContractError(error as BaseError, { abi: REASONS, args: [], functionName: "call" });
        if (cause instanceof ContractFunctionRevertedError) return cause.data?.errorName;
        // Behind one address of the network there are many machines, and some of them do not have that block yet.
        await pause(PAUSE_MS);
      }
    }
  }

  return Promise.race([ask(), pause(PATIENCE_MS).then(() => void (isLate = true))]);
}

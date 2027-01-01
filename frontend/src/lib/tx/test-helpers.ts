import {
  encodeAbiParameters,
  encodeErrorResult,
  encodeEventTopics,
  parseAbi,
  RpcRequestError,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type Log,
} from "viem";
import { entryPoint06Address } from "viem/account-abstraction";
import { campaignV4Abi } from "../abi/campaignV4";

/** An error that a node answers with, as viem hands it on. */
export const nodeError = (code: number, message: string, data?: Hex) =>
  new RpcRequestError({ body: {}, error: { code, message, data }, url: "https://rpc" });

export const overfill = encodeErrorResult({ abi: campaignV4Abi, errorName: "Overfill" });

const ENTRY_POINT_EVENTS = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
]);

const written = (address: Address, topics: unknown, data: Hex) =>
  ({ address, topics, data }) as unknown as Log<bigint, number, false>;

/** What the entry point writes once it is through with the request of a contract wallet. */
export const requestLog = (sender: Address, success: boolean, by: Address = entryPoint06Address) =>
  written(
    by,
    encodeEventTopics({
      abi: ENTRY_POINT_EVENTS,
      eventName: "UserOperationEvent",
      args: { userOpHash: zeroHash, sender, paymaster: zeroAddress },
    }),
    encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, success, 1n, 1n])
  );

/** What it writes before that, if the request has failed and the contract said why. */
export const reasonLog = (sender: Address, reason: Hex) =>
  written(
    entryPoint06Address,
    encodeEventTopics({
      abi: ENTRY_POINT_EVENTS,
      eventName: "UserOperationRevertReason",
      args: { userOpHash: zeroHash, sender },
    }),
    encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [0n, reason])
  );

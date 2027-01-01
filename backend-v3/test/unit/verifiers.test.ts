import { serializeErc6492Signature } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it, vi } from "vitest";
import { ViemPersonalSignVerifier } from "../../src/infrastructure/chain/verifiers.js";
import { addr } from "../helpers/fake-chain.js";

const signer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const WALLET = addr(0x5afe);

function verifier({ code, accepts }: { code?: "0x6000"; accepts: boolean }) {
  const verifyMessage = vi.fn(async () => accepts);
  return { verifyMessage, verifier: new ViemPersonalSignVerifier({ getCode: async () => code, verifyMessage }) };
}

describe("personal signatures", () => {
  it("takes that of an ordinary account without asking the chain", async () => {
    const { verifier: v, verifyMessage } = verifier({ accepts: false });
    expect(await v.verify(signer.address, "hello", await signer.signMessage({ message: "hello" }))).toBe(true);
    expect(verifyMessage).not.toHaveBeenCalled();
  });

  it("asks a contract wallet about its own", async () => {
    const signature = await signer.signMessage({ message: "hello" });
    expect(await verifier({ code: "0x6000", accepts: true }).verifier.verify(WALLET, "hello", signature)).toBe(true);
    expect(await verifier({ code: "0x6000", accepts: false }).verifier.verify(WALLET, "hello", signature)).toBe(false);
  });

  // A smart wallet gets its code with its first transaction. Until then the signature brings the code along.
  it("asks a contract wallet that is not there yet, if the signature says how to make it", async () => {
    const signature = serializeErc6492Signature({
      address: addr(0xfac),
      data: "0x1234",
      signature: await signer.signMessage({ message: "hello" }),
    });
    expect(await verifier({ accepts: true }).verifier.verify(WALLET, "hello", signature)).toBe(true);
    expect(await verifier({ accepts: false }).verifier.verify(WALLET, "hello", signature)).toBe(false);
  });

  it("does not ask about an account that has no code and signed nothing", async () => {
    const { verifier: v, verifyMessage } = verifier({ accepts: true });
    expect(await v.verify(WALLET, "hello", await signer.signMessage({ message: "hello" }))).toBe(false);
    expect(verifyMessage).not.toHaveBeenCalled();
  });
});

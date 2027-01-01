import { createSiweMessage, parseSiweMessage } from "viem/siwe";
import type { SignInReader } from "../../application/ports.js";
import type { Address } from "../../domain/types.js";

export class SiweReader implements SignInReader {
  read(message: string) {
    const { scheme, domain, address, statement, uri, version, chainId, nonce, issuedAt } = parseSiweMessage(message);
    if (!domain || !address || !uri || !version || !chainId || !nonce || !issuedAt) return null;
    try {
      // The parser leaves out what it does not understand. A message that is put together again from these fields,
      // and is still the same, has nothing in it that we have not read, such as an earlier end.
      const same = createSiweMessage({ scheme, domain, address, statement, uri, version, chainId, nonce, issuedAt });
      if (same !== message) return null;
    } catch {
      return null;
    }
    return { domain, account: address.toLowerCase() as Address, chainId, nonce, issuedAt };
  }
}

import { privateKeyToAccount } from "viem/accounts";
import { parseSiweMessage } from "viem/siwe";
import { UserRejectedRequestError } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { safeStorage } from "@/shared/lib/storage";
import { ApiError } from "../api/client";
import { createSessions, NotSignedIn } from "./session";

/**
 * One signature lets somebody write for a month. Two mistakes would be bad: asking the wallet again and again, and
 * doing something as an account that did not agree to it.
 */
const wallet = privateKeyToAccount(`0x${"11".repeat(32)}`);
const other = privateKeyToAccount(`0x${"22".repeat(32)}`);
const KEY = `arkenia:session:${wallet.address.toLowerCase()}`;

const server = { signIn: vi.fn(), signOut: vi.fn() };
const signMessage = vi.fn();
const onAsk = vi.fn();
const signedOut = () => new ApiError("signed_out", "sign in first", 401);

const create = () =>
  createSessions({
    server,
    signMessage,
    storage: safeStorage(() => localStorage),
    chainId: 8453,
    site: () => ({ host: "arkenia.test", origin: "https://arkenia.test" }),
  });

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  let tokens = 0;
  server.signIn.mockImplementation(async () => ({ token: `token-${++tokens}`, moderator: false }));
  server.signOut.mockResolvedValue({ signedOut: true });
  signMessage.mockResolvedValue("0xsigned");
});

afterEach(() => void vi.useRealTimers());

describe("signing in", () => {
  it("asks the wallet for a message that says what it is good for", async () => {
    await create().act(wallet.address, async () => {}, onAsk);

    const [account, message] = signMessage.mock.calls[0];
    expect(account).toBe(wallet.address);
    expect(parseSiweMessage(message)).toMatchObject({
      address: wallet.address,
      chainId: 8453,
      domain: "arkenia.test",
      uri: "https://arkenia.test",
      version: "1",
      statement: "Sign in to Arkenia to write and like comments. This costs nothing and moves no money.",
      nonce: expect.stringMatching(/^\w{8,}$/),
      issuedAt: expect.any(Date),
    });
    expect(server.signIn).toHaveBeenCalledWith(message, "0xsigned");
  });

  it("is done once, also for a page that is opened later", async () => {
    const what = vi.fn(async (token: string) => `did it with ${token}`);
    expect(await create().act(wallet.address, what, onAsk)).toBe("did it with token-1");
    expect(await create().act(wallet.address, what, onAsk)).toBe("did it with token-1");
    expect(signMessage).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it("is done for each account", async () => {
    const sessions = create();
    const what = async (token: string) => token;
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("token-1");
    expect(await sessions.act(other.address, what, onAsk)).toBe("token-2");
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("token-1");
  });

  it("opens the wallet once for two things at a time", async () => {
    const sessions = create();
    const what = async (token: string) => token;
    const both = [sessions.act(wallet.address, what, onAsk), sessions.act(wallet.address, what, onAsk)];
    expect(await Promise.all(both)).toEqual(["token-1", "token-1"]);
    expect(signMessage).toHaveBeenCalledTimes(1);
  });

  it("works where nothing can be stored", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const sessions = create();
    const what = async (token: string) => token;
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("token-1");
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("token-1");
    vi.restoreAllMocks();
  });

  it("is done again over something in the storage that is not a session", async () => {
    localStorage.setItem(KEY, "{");
    expect(await create().act(wallet.address, async (token) => token, onAsk)).toBe("token-1");
    localStorage.setItem(KEY, '{"token":7}');
    expect(await create().act(wallet.address, async (token) => token, onAsk)).toBe("token-2");
  });
});

describe("no session", () => {
  it.each([
    ["its owner says no", () => signMessage.mockRejectedValue(new UserRejectedRequestError(new Error("no")))],
    ["the server does not take the signature", () => server.signIn.mockRejectedValue(new ApiError("stale_auth", "", 401))],
  ])("does nothing when %s, and can be asked again", async (_, refuse) => {
    const what = vi.fn(async (token: string) => token);
    const sessions = create();
    refuse();
    const error = await sessions.act(wallet.address, what, onAsk).catch((e) => e);
    expect(error).toBeInstanceOf(NotSignedIn);
    expect(error.cause).toBeInstanceOf(Error);
    expect(what).not.toHaveBeenCalled();
    await expect(onAsk.mock.calls[0][0]).rejects.toBe(error);

    signMessage.mockResolvedValue("0xsigned");
    server.signIn.mockResolvedValue({ token: "later", moderator: false });
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("later");
  });

  // A request that a phone has lost would otherwise hold every other one, until the page is reloaded.
  it("does not wait for a wallet for ever", async () => {
    vi.useFakeTimers();
    signMessage.mockReturnValueOnce(new Promise(() => {}));
    const sessions = create();
    const lost = sessions.act(wallet.address, async (token) => token, onAsk).catch((e) => e);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(await lost).toBeInstanceOf(NotSignedIn);
    expect(await sessions.act(wallet.address, async (token) => token, onAsk)).toBe("token-1");
  });
});

describe("a session that the server does not know any more", () => {
  const forget = (...tokens: string[]) =>
    vi.fn(async (token: string) => {
      if (tokens.includes(token)) throw signedOut();
      return token;
    });

  it("is opened again, and the thing is done", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    const what = forget("token-1");
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("token-2");
    expect(what).toHaveBeenCalledTimes(2);
    expect(await sessions.act(wallet.address, async (token) => token, onAsk)).toBe("token-2");
  });

  it("is not opened over and over", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    const what = forget("token-1", "token-2");
    await expect(sessions.act(wallet.address, what, onAsk)).rejects.toMatchObject({ code: "signed_out" });
    expect(signMessage).toHaveBeenCalledTimes(2);
  });

  it("is not opened when another tab has already done it", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    const what = vi.fn(async (token: string) => {
      if (token !== "token-1") return token;
      localStorage.setItem(KEY, JSON.stringify({ token: "from another tab", moderator: false }));
      throw signedOut();
    });
    expect(await sessions.act(wallet.address, what, onAsk)).toBe("from another tab");
    expect(signMessage).toHaveBeenCalledTimes(1);
  });

  it("is kept when something else goes wrong", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    const down = new ApiError("network_error", "", 0);
    await expect(sessions.act(wallet.address, () => Promise.reject(down), onAsk)).rejects.toBe(down);
    expect(await sessions.act(wallet.address, async (token) => token, onAsk)).toBe("token-1");
  });
});

describe("moderators", () => {
  it("are not those who have just signed in", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    expect(sessions.isModerator(wallet.address)).toBe(false);
  });

  it("are known once they have signed in", async () => {
    server.signIn.mockResolvedValue({ token: "t", moderator: true });
    const sessions = create();
    expect(sessions.isModerator(wallet.address)).toBe(false);
    await sessions.act(wallet.address, async () => {}, onAsk);
    expect(sessions.isModerator(wallet.address)).toBe(true);
    expect(sessions.isModerator(other.address)).toBe(false);
  });
});

describe("signing out", () => {
  it("ends the session here and on the server", async () => {
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    sessions.end(wallet.address);
    expect(server.signOut).toHaveBeenCalledWith("token-1");
    expect(localStorage).toHaveLength(0);
    expect(await sessions.act(wallet.address, async (token) => token, onAsk)).toBe("token-2");
  });

  it("does not mind a server that is away", async () => {
    server.signOut.mockRejectedValue(new ApiError("network_error", "", 0));
    const sessions = create();
    await sessions.act(wallet.address, async () => {}, onAsk);
    sessions.end(wallet.address);
    await Promise.resolve();
    expect(localStorage).toHaveLength(0);
  });

  it("says nothing to the server when there was no session", () => {
    create().end(wallet.address);
    expect(server.signOut).not.toHaveBeenCalled();
  });
});

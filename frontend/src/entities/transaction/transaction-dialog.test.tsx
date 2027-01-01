import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import { ApiError } from "@/lib/api/client";
import { nodeError, overfill, reasonLog, requestLog } from "@/lib/tx/test-helpers";
import { TransactionDialog } from "./transaction-dialog";
import { useTransaction, type Step } from "./use-transaction";

/**
 * Everything that moves money goes through this window, so what is tested is what a wrong turn would
 * cost: money sent twice, an outcome nobody is told, a failure called a success.
 */
const ME = "0x1111111111111111111111111111111111111111";
const { send, approve, connect, invalidateQueries, switchNetwork, waitForTransactionReceipt, call } = vi.hoisted(() => ({
  send: vi.fn(),
  approve: vi.fn(),
  connect: vi.fn(),
  invalidateQueries: vi.fn(),
  switchNetwork: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
  call: vi.fn(),
}));
let status: WalletStatus;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status, address: ME, connect, switchNetwork }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt, getTransaction: async () => ({}), call }),
}));

const approval: Step = { label: "Approve USDC", noun: "Approval", approval: true, send: approve };
const deposit: Step = {
  label: "Confirm deposit",
  noun: "Deposit",
  about: "500 USDC to Aurora Compute",
  result: "500 USDC is in the pool.",
  send,
};

function Page({ steps }: { steps: Step[] }) {
  const tx = useTransaction();
  return (
    <>
      <button type="button" onClick={tx.open}>
        Deposit
      </button>
      <TransactionDialog tx={tx} title="Deposit" steps={steps}>
        what is about to happen
      </TransactionDialog>
    </>
  );
}

async function openPage(steps: Step[] = [deposit]) {
  const user = userEvent.setup();
  const view = render(<Page steps={steps} />, { wrapper: ToastProvider });
  await user.click(screen.getByRole("button", { name: "Deposit" }));
  const show = (next: Step[]) => view.rerender(<Page steps={next} />);
  return { user, show, ...view };
}

const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

/** A promise that is settled by the test, at the moment the test is about. */
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  status = "connected";
  send.mockResolvedValue("0xdeposit");
  approve.mockResolvedValue("0xapproval");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});
afterEach(() => void vi.useRealTimers());

describe("TransactionDialog", () => {
  it("asks for nothing until its button is pressed", async () => {
    await openPage();

    expect(screen.getByRole("dialog", { name: "Deposit" })).toHaveTextContent("what is about to happen");
    expect(send).not.toHaveBeenCalled();
  });

  it("leads from the wallet through the network to the outcome", async () => {
    const wallet = later<string>();
    const network = later<unknown>();
    send.mockReturnValue(wallet.promise);
    waitForTransactionReceipt.mockReturnValue(network.promise);
    const { user } = await openPage();

    await press(user, "Confirm deposit");
    expect(screen.getByRole("dialog", { name: "Confirm in your wallet" })).toBeInTheDocument();

    await act(async () => wallet.resolve("0xdeposit"));
    expect(screen.getByRole("dialog", { name: "Transaction pending" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View on BaseScan" })).toHaveAttribute(
      "href",
      expect.stringContaining("0xdeposit")
    );

    await act(async () => network.resolve({ status: "success", logs: [], transactionHash: "0xdeposit" }));
    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent("500 USDC is in the pool.");
    expect(invalidateQueries).toHaveBeenCalled();
    // The window has said it.
    expect(screen.queryByText("Deposit confirmed")).not.toBeInTheDocument();
  });

  it("goes back to the review when the person declines", async () => {
    send.mockRejectedValue(new Error("User rejected the request"));
    const { user } = await openPage();

    await press(user, "Confirm deposit");

    expect(await screen.findByText("Deposit cancelled")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Deposit" })).toBeInTheDocument();
  });

  // A contract wallet asks for things inside somebody else's transaction, which is a success either way.
  it("looks at what became of this wallet's request, and not only at the transaction", async () => {
    const logs = [reasonLog(ME, overfill), requestLog(ME, false)];
    waitForTransactionReceipt.mockResolvedValue({ status: "success", logs, transactionHash: "0xdeposit" });
    const { user } = await openPage();

    await press(user, "Confirm deposit");
    expect(await screen.findByRole("dialog", { name: "Transaction failed" })).toHaveTextContent("Somebody was faster.");
  });

  it("says why the contract refused a transaction, and offers it once more, from the review", async () => {
    waitForTransactionReceipt.mockResolvedValue({ status: "reverted", transactionHash: "0xdeposit" });
    call.mockRejectedValue(nodeError(3, "execution reverted", overfill));
    const { user } = await openPage();

    await press(user, "Confirm deposit");
    expect(await screen.findByRole("dialog", { name: "Transaction failed" })).toHaveTextContent(
      "Somebody was faster. This order has fewer shares left. Only the network fee was spent."
    );

    await press(user, "Try again");
    expect(screen.getByRole("dialog", { name: "Deposit" })).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });

  /** It may well have gone through. Whoever is told to try again pays twice. */
  it("does not offer to repeat what may have happened", async () => {
    waitForTransactionReceipt.mockRejectedValue(new Error("timed out"));
    const { user } = await openPage();

    vi.useFakeTimers({ shouldAdvanceTime: true });
    await press(user, "Confirm deposit");
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    const dialog = await screen.findByRole("dialog", { name: "Not confirmed yet" });
    expect(within(dialog).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "View on BaseScan" })).toBeInTheDocument();
  });

  it.each([
    ["in the window", false],
    ["in a notice, when the window is closed", true],
  ])("offers to repeat what can safely be sent once more, and says that it may have arrived, %s", async (_, isClosed) => {
    const answer = later<void>();
    send.mockReturnValue(answer.promise);
    const unanswered = "Your update may be public already.";
    const { user } = await openPage([{ ...deposit, noun: "Update", signature: true, unanswered }]);
    await press(user, "Confirm deposit");
    if (isClosed) await press(user, "Cancel");

    await act(async () => answer.reject(new ApiError("timeout", "The server did not answer in time", 0)));

    expect(await screen.findByText(unanswered)).toBeInTheDocument();
    expect(screen.getByText(isClosed ? "Update not confirmed yet" : "Not confirmed yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: isClosed ? "Retry" : "Try again" }));
    expect(await screen.findByRole("button", { name: "Confirm deposit" })).toBeEnabled();
  });

  it("speaks of a signature, not of a transaction, where nothing is sent", async () => {
    send.mockRejectedValue(new Error("boom"));
    const { user } = await openPage([{ ...deposit, noun: "Order", signature: true }]);

    await press(user, "Confirm deposit");

    expect(await screen.findByRole("dialog", { name: "Order failed" })).toBeInTheDocument();
  });

  /** "Confirm in your wallet" would send the person to a wallet that asks for nothing. */
  it("says what else is waited for after a signature", async () => {
    const server = later<void>();
    send.mockImplementation((wait) => (wait("The server is behind."), server.promise));
    const { user } = await openPage([{ ...deposit, noun: "Order", signature: true }]);

    await press(user, "Confirm deposit");
    expect(await screen.findByRole("dialog", { name: "Order signed" })).toHaveTextContent("The server is behind.");

    await press(user, "Close");
    expect(await screen.findByText("Order pending")).toBeInTheDocument();

    await act(async () => server.resolve());
    expect(await screen.findByText("Order confirmed")).toBeInTheDocument();
  });

  it("asks for a wallet first where there is none", async () => {
    status = "disconnected";
    await openPage();

    expect(connect).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers the right network first, and then the review", async () => {
    status = "wrong-network";
    const { user, show } = await openPage();

    expect(screen.getByRole("dialog", { name: /^Switch to / })).toBeInTheDocument();
    await press(user, "Switch network");
    expect(switchNetwork).toHaveBeenCalled();

    status = "connected";
    show([deposit]);
    expect(screen.getByRole("dialog", { name: "Deposit" })).toBeInTheDocument();
  });
});

describe("TransactionDialog with several steps", () => {
  const items = () => screen.getAllByRole("listitem").map((item) => item.textContent);

  it("asks the wallet once for each press", async () => {
    const { user, show } = await openPage([approval, deposit]);
    expect(items()).toEqual(["1. Approve USDC", "2. Confirm deposit"]);

    await press(user, "Approve USDC");
    await screen.findByRole("button", { name: "Confirm deposit" });
    expect(send).not.toHaveBeenCalled();
    // The chain has caught up and asks for one step less, but the person has done two.
    show([deposit]);
    expect(items()).toEqual(["1. Approve USDC(done)", "2. Confirm deposit"]);

    await press(user, "Confirm deposit");
    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(approve).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not ask for a step again while the chain is behind", async () => {
    const { user } = await openPage([approval, deposit]);

    await press(user, "Approve USDC");

    expect(await screen.findByRole("button", { name: "Confirm deposit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve USDC" })).not.toBeInTheDocument();
  });

  // One claim for each campaign: the button says "Claim" each time, and only the ids tell the steps apart.
  it("does not take one step for another that is called the same", async () => {
    const claim = (id: string): Step => ({ id, label: "Claim", amount: `${id} USDC`, noun: "Claim", send });
    const { user } = await openPage([claim("10"), claim("20")]);
    expect(items()).toEqual(["1. Claim10 USDC", "2. Claim20 USDC"]);

    await press(user, "Claim");

    await waitFor(() => expect(items()).toEqual(["1. Claim10 USDC(done)", "2. Claim20 USDC"]));
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Claim" })).toBeEnabled();
  });

  /** Wallets let the person approve less than they were asked for. The step after it then fails, each time. */
  it.each([
    ["fails", () => send.mockRejectedValue(new Error("execution reverted")), "Try again"],
    ["is declined", () => send.mockRejectedValue(new Error("User rejected the request")), undefined],
  ])("offers a too small approval once more when the step after it %s", async (_, goesWrong, back) => {
    const { user } = await openPage([approval, deposit]);
    await press(user, "Approve USDC");
    await screen.findByRole("button", { name: "Confirm deposit" });

    goesWrong();
    await press(user, "Confirm deposit");
    if (back) await user.click(await screen.findByRole("button", { name: back }));

    expect(await screen.findByRole("button", { name: "Approve USDC" })).toBeEnabled();
  });

  it("starts from the first step when it is opened anew", async () => {
    const { user } = await openPage([approval, deposit]);
    await press(user, "Approve USDC");
    await screen.findByRole("button", { name: "Confirm deposit" });

    await press(user, "Cancel");
    await user.click(screen.getByRole("button", { name: "Deposit" }));

    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve USDC" })).toBeInTheDocument();
  });
});

describe("TransactionDialog that was closed too early", () => {
  it("tells the outcome in a notice, on whatever page", async () => {
    const network = later<unknown>();
    waitForTransactionReceipt.mockReturnValue(network.promise);
    const { user, rerender } = await openPage();
    await press(user, "Confirm deposit");
    await screen.findByRole("dialog", { name: "Transaction pending" });

    await press(user, "Close");
    expect(await screen.findByText("Deposit pending")).toBeInTheDocument();
    expect(screen.getByText("500 USDC to Aurora Compute")).toBeInTheDocument();

    rerender(<p>another page</p>);
    await act(async () => network.resolve({ status: "success", logs: [], transactionHash: "0xdeposit" }));

    expect(await screen.findByText("Deposit confirmed")).toBeInTheDocument();
    expect(screen.queryByText("Deposit pending")).not.toBeInTheDocument();
  });

  /** The wallet still has the first request. A second one beside it is the same deposit made twice. */
  it("shows the open request again instead of making another", async () => {
    send.mockReturnValue(new Promise(() => {}));
    const { user } = await openPage();
    await press(user, "Confirm deposit");
    await press(user, "Cancel");

    await user.click(screen.getByRole("button", { name: "Deposit" }));

    expect(screen.getByRole("dialog", { name: "Confirm in your wallet" })).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("leads back from a notice of a failure to the review", async () => {
    const wallet = later<string>();
    send.mockReturnValue(wallet.promise);
    const { user } = await openPage();
    await press(user, "Confirm deposit");
    await press(user, "Cancel");
    await act(async () => wallet.reject(new Error("insufficient funds for gas")));

    expect(await screen.findByText("Deposit failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("dialog", { name: "Deposit" })).toBeInTheDocument();
  });

  /** The notice of the first try is still there, and its button was made when nothing was under way. */
  it("does not let an old notice put a review over what is under way", async () => {
    const wallet = later<string>();
    send.mockReturnValueOnce(wallet.promise);
    const { user } = await openPage();
    await press(user, "Confirm deposit");
    await press(user, "Cancel");
    await act(async () => wallet.reject(new Error("insufficient funds for gas")));
    const retry = await screen.findByRole("button", { name: "Retry" });

    waitForTransactionReceipt.mockReturnValue(new Promise(() => {}));
    await user.click(screen.getByRole("button", { name: "Deposit" }));
    await press(user, "Confirm deposit");
    await screen.findByRole("dialog", { name: "Transaction pending" });
    // The window covers the page, and not the notices.
    fireEvent.click(retry);

    expect(screen.getByRole("dialog", { name: "Transaction pending" })).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(2);
  });

  /** A row of a list, for example, that is gone as soon as what it was about is done. */
  it("tells it in a notice when the window goes away together with what it is done with", async () => {
    function List() {
      const [isDone, setDone] = useState(false);
      return isDone ? <p>nothing left</p> : <Page steps={[{ ...deposit, onDone: () => setDone(true) }]} />;
    }
    const user = userEvent.setup();
    render(<List />, { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Deposit" }));
    await press(user, "Confirm deposit");

    expect(await screen.findByText("Deposit confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not tell twice what the person has read and closed", async () => {
    const { user, rerender } = await openPage();
    await press(user, "Confirm deposit");
    await screen.findByRole("dialog", { name: "Done" });
    await user.keyboard("{Escape}");
    rerender(<p>another page</p>);

    expect(screen.queryByText("Deposit confirmed")).not.toBeInTheDocument();
  });

  it("offers nothing that another page cannot do", async () => {
    const wallet = later<string>();
    send.mockReturnValue(wallet.promise);
    const { user, rerender } = await openPage();
    await press(user, "Confirm deposit");
    rerender(<p>another page</p>);
    await act(async () => wallet.reject(new Error("insufficient funds for gas")));

    expect(await screen.findByText("Deposit failed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("says that there is a step left", async () => {
    const wallet = later<string>();
    approve.mockReturnValue(wallet.promise);
    const { user } = await openPage([approval, deposit]);
    await press(user, "Approve USDC");
    await press(user, "Cancel");
    await act(async () => wallet.resolve("0xapproval"));

    expect(await screen.findByText("Approval confirmed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByRole("dialog", { name: "Deposit" })).toBeInTheDocument());
  });
});

/** For what the page itself has shown already, as when a campaign is created: its window begins with the wallet. */
describe("TransactionDialog without a review", () => {
  function PageThatSaidIt({ step }: { step: Step }) {
    const tx = useTransaction();
    return (
      <>
        <button type="button" onClick={() => tx.start(step)}>
          Create
        </button>
        <TransactionDialog tx={tx} title="Create" steps={[step]} />
      </>
    );
  }
  const create: Step = { ...deposit, noun: "Creating" };

  it("asks the wallet at once", async () => {
    send.mockReturnValue(new Promise(() => {}));
    render(<PageThatSaidIt step={create} />, { wrapper: ToastProvider });
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("dialog", { name: "Confirm in your wallet" })).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("leaves the person on the page when they decline", async () => {
    send.mockRejectedValue(new Error("User rejected the request"));
    render(<PageThatSaidIt step={create} />, { wrapper: ToastProvider });
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Creating cancelled")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // There is no review that it could lead back to. The button that starts it is on the page.
  it("offers no retry on a notice", async () => {
    const wallet = later<string>();
    send.mockReturnValue(wallet.promise);
    const user = userEvent.setup();
    render(<PageThatSaidIt step={create} />, { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Create" }));
    await press(user, "Cancel");
    await act(async () => wallet.reject(new Error("insufficient funds for gas")));

    expect(await screen.findByText("Creating failed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("does not offer to go on after the only step there is", async () => {
    const network = later<unknown>();
    waitForTransactionReceipt.mockReturnValue(network.promise);
    const user = userEvent.setup();
    render(<PageThatSaidIt step={{ ...create, result: undefined }} />, { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("dialog", { name: "Transaction pending" });
    await user.keyboard("{Escape}");
    await act(async () => network.resolve({ status: "success", logs: [], transactionHash: "0xdeposit" }));

    expect(await screen.findByText("Creating confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
  });

  it("does not ask twice while the first request is open", async () => {
    send.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<PageThatSaidIt step={create} />, { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Create" }));
    await press(user, "Cancel");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("dialog", { name: "Confirm in your wallet" })).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("TransactionDialog details", () => {
  // Creating a campaign is done when its address is known, which a receipt alone does not tell.
  it("lets a step decide when the network is done with it", async () => {
    const confirm = later<`0x${string}`>();
    const { user } = await openPage([{ ...deposit, confirm: () => confirm.promise }]);
    await press(user, "Confirm deposit");
    await screen.findByRole("dialog", { name: "Transaction pending" });
    expect(waitForTransactionReceipt).not.toHaveBeenCalled();

    await act(async () => confirm.resolve("0xreplaced"));

    expect(screen.getByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View on BaseScan" })).toHaveAttribute(
      "href",
      expect.stringContaining("0xreplaced")
    );
  });

  it.each([
    [undefined, ["Cancel"]],
    ["Keep order", ["Keep order"]],
    [null, []],
  ])("offers the way back that it is given: %s", async (back, expected) => {
    function WithBack() {
      const tx = useTransaction();
      return (
        <>
          <button type="button" onClick={tx.open}>
            Deposit
          </button>
          <TransactionDialog tx={tx} title="Deposit" steps={[deposit]} back={back}>
            review
          </TransactionDialog>
        </>
      );
    }
    render(<WithBack />, { wrapper: ToastProvider });
    await userEvent.click(screen.getByRole("button", { name: "Deposit" }));

    const buttons = within(screen.getByRole("dialog")).getAllByRole("button").map((b) => b.textContent);
    expect(buttons.filter((name) => name && name !== "Confirm deposit")).toEqual(expected);
  });
});

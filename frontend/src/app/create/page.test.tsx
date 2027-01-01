import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { CreationFailed, detailsStore } from "@/lib/details";
import { TOKEN_ADDRESS } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import CreatePage from "./page";

/**
 * Creating a campaign spans two systems that fail independently: the contract, which is all or nothing, and the
 * details (name, description, cover), which follow. This page owns the first and hands the second to lib/details,
 * which has its own tests for everything that can happen to it. What is protected here is the way through the form,
 * and the handover: what goes over, when, and what the person is told.
 */
const { createCampaign, findCampaign, requestSignature, factory } = vi.hoisted(() => ({
  createCampaign: vi.fn(),
  findCampaign: vi.fn(),
  requestSignature: vi.fn(),
  factory: { isPaused: false },
}));

let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
// There is nothing to draw with here, so a cover goes up as it was chosen.
vi.mock("@/lib/details/shrink", () => ({ shrink: async (file: File) => file }));
vi.mock("@/lib/hooks/campaign", () => ({
  useCreateCampaign: () => ({ createCampaign }),
  useIsCreationPaused: () => factory.isPaused,
}));
vi.mock("@/lib/details/chain", () => ({ findCampaign }));
vi.mock("@/lib/details", async (original) => ({
  ...(await original<typeof import("@/lib/details")>()),
  requestSignature,
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
}));

// As the router of Next does: whatever changes the address changes what the page reads from it.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const readers = new Set<() => void>();
  const changed = () => readers.forEach((tell) => tell());
  for (const method of ["pushState", "replaceState"] as const) {
    const change = window.history[method].bind(window.history);
    window.history[method] = (...args) => (change(...args), changed());
  }
  window.addEventListener("popstate", changed);
  const subscribe = (tell: () => void) => (readers.add(tell), () => void readers.delete(tell));
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
    useRouter: () => ({ push: vi.fn() }),
  };
});

// API_ENABLED decides whether there is anywhere to send details to.
let apiEnabled = true;
vi.mock("@/shared/config", async (original) => ({
  ...(await original<typeof import("@/shared/config")>()),
  get API_ENABLED() {
    return apiEnabled;
  },
}));

const NEW_CAMPAIGN = "0xce9ce282137528c916a15ad5542403bff51845ca" as const;
const CREATOR = "0x1234567890ABCDEF1234567890abcdef12345678" as const;
const TX = "0xcreate" as const;

let page: ReturnType<typeof render>;
const renderPage = () => (page = render(<CreatePage />, { wrapper: ToastProvider }));

const nameField = () => screen.getByLabelText("Campaign name");
const coverInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const press = (user: UserEvent, name: string) => user.click(screen.getByRole("button", { name }));
const records = () => detailsStore.all();

interface Typed {
  name?: string;
  description?: string;
  cover?: File;
}

/** From the first step to the last one, with everything filled in. */
async function review(user: UserEvent, { name = "Aurora Compute", description, cover }: Typed = {}) {
  renderPage();
  await user.type(nameField(), name);
  if (description) await user.type(screen.getByLabelText("Short description"), description);
  await press(user, "Next: Cover");
  if (cover) {
    await user.upload(coverInput(), cover);
    await screen.findByAltText("Cover preview");
  }
  await press(user, "Next: Review");
}

async function create(user: UserEvent, typed?: Typed) {
  await review(user, typed);
  await user.click(screen.getByRole("checkbox"));
  await press(user, "Create campaign");
}

async function coverStep(user: UserEvent) {
  renderPage();
  await user.type(nameField(), "Aurora Compute");
  await press(user, "Next: Cover");
}

/** A file that really is a PNG, as far as its first bytes tell. */
function png(size = 64, name = "cover.png") {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([bytes], name, { type: "image/png" });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/create");
  records().forEach((r) => detailsStore.remove(r.id));
  apiEnabled = true;
  factory.isPaused = false;
  wallet = { status: "connected", address: CREATOR, connect: vi.fn(), disconnect: vi.fn(), switchNetwork: vi.fn() };
  createCampaign.mockResolvedValue(TX);
  findCampaign.mockResolvedValue(NEW_CAMPAIGN);
  requestSignature.mockResolvedValue("signed");
});

/** The owner of the factory can stop new campaigns. The transaction at the end of the form would only fail then. */
describe("CreatePage while new campaigns are paused", () => {
  const paused = () => screen.queryByRole("heading", { name: "New campaigns are paused" });

  it("has no form, and says what still works", () => {
    factory.isPaused = true;
    renderPage();

    expect(paused()).toBeInTheDocument();
    expect(screen.queryByLabelText("Campaign name")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all campaigns" })).toHaveAttribute("href", "/campaigns");
    expect(screen.getByRole("link", { name: "Try it on testnet" })).toHaveAttribute("href", "https://testnet.arkenia.xyz/create");
  });

  // The network may answer late, or change its mind. Nothing that was typed gets lost by it.
  it("takes the form away from its last step, and gives it back as it was", async () => {
    const user = userEvent.setup();
    await review(user);
    factory.isPaused = true;
    page.rerender(<CreatePage />);
    expect(paused()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create campaign" })).not.toBeInTheDocument();

    factory.isPaused = false;
    page.rerender(<CreatePage />);
    expect(screen.getByRole("button", { name: "Create campaign" })).toBeInTheDocument();
    expect(screen.getAllByText("Aurora Compute").length).toBeGreaterThan(0);
  });
});

describe("CreatePage name", () => {
  // It is the one thing a campaign needs: every card and link shows it.
  it.each([["too short", "Au"], ["nothing but spaces", "    "]])("goes no further with one that is %s", async (_, name) => {
    const user = userEvent.setup();
    renderPage();
    await user.type(nameField(), name);
    // Nobody is told off for what they are still typing.
    expect(nameField()).toBeValid();

    await press(user, "Next: Cover");
    expect(title()).toBe("Name your campaign");
    expect(nameField()).toHaveFocus();
    expect(nameField()).toHaveAccessibleDescription("Use at least 3 characters.");

    await user.type(nameField(), "Aurora");
    expect(nameField()).toBeValid();
    await user.keyboard("{Enter}");
    expect(title()).toBe("Add a cover");
  });
});

describe("CreatePage steps", () => {
  it("keeps what was typed on the way back and forth, also with the buttons of the browser", async () => {
    const user = userEvent.setup();
    await review(user, { description: "GPU cycles." });
    expect(title()).toBe("Review and create");

    act(() => window.history.back());
    await waitFor(() => expect(title()).toBe("Add a cover"));
    await press(user, "Basics");
    expect(nameField()).toHaveValue("Aurora Compute");
    expect(screen.getByLabelText("Short description")).toHaveValue("GPU cycles.");
  });

  it("leads from the review to what is to be changed", async () => {
    const user = userEvent.setup();
    await review(user);

    await press(user, "Edit cover");
    expect(title()).toBe("Add a cover");
    await press(user, "Next: Review");
    await press(user, "Edit name");
    expect(title()).toBe("Name your campaign");
  });

  // Otherwise a screen reader stays on a button that is not there any more.
  it("moves the focus to the title of the next one, and leaves it alone at the start", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(document.body).toHaveFocus();

    await user.type(nameField(), "Aurora Compute");
    await press(user, "Next: Cover");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  // The address outlives a reload, and what was typed does not.
  it.each(["cover", "review", "done"])("begins at the beginning when opened at %s", (step) => {
    window.history.replaceState(null, "", `/create?step=${step}`);
    renderPage();

    expect(title()).toBe("Name your campaign");
  });
});

describe("CreatePage cover", () => {
  /** The server's limit too. It would refuse the image when the campaign already exists. */
  it("refuses an image that is too large before anything is uploaded", async () => {
    const user = userEvent.setup();
    await coverStep(user);

    await user.upload(coverInput(), png(5 * 1024 * 1024 + 1));

    expect(await screen.findByText("Image too large")).toBeInTheDocument();
  });

  it("refuses a file that is not an image we can store, whatever its name says", async () => {
    const user = userEvent.setup();
    await coverStep(user);

    await user.upload(coverInput(), new File(["<svg/>"], "cover.png", { type: "image/png" }));

    expect(await screen.findByText("Image type not supported")).toBeInTheDocument();
    expect(screen.queryByAltText("Cover preview")).not.toBeInTheDocument();
  });

  it("shows an accepted image, and takes it off again", async () => {
    const user = userEvent.setup();
    await coverStep(user);

    await user.upload(coverInput(), png(64, "racks.png"));
    expect(await screen.findByAltText("Cover preview")).toBeInTheDocument();
    expect(screen.getByText("racks.png")).toBeInTheDocument();

    await press(user, "Remove");
    expect(screen.queryByAltText("Cover preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload cover" })).toBeInTheDocument();
  });

  // A browser that is given a file beside the field opens it in place of the page, and the form is gone.
  it("takes a file that is dropped anywhere on the sheet", async () => {
    const user = userEvent.setup();
    await coverStep(user);

    const wasStopped = !fireEvent.drop(screen.getByRole("heading", { level: 1 }), { dataTransfer: { files: [png()] } });

    expect(wasStopped).toBe(true);
    expect(await screen.findByAltText("Cover preview")).toBeInTheDocument();
  });

  // Android offers every file when asked for image/*, and the phone converts photos only for these.
  it("asks the device for types that can be stored", async () => {
    await coverStep(userEvent.setup());

    expect(coverInput().accept).toBe("image/png,image/jpeg,image/webp");
  });
});

describe("CreatePage creation", () => {
  // It needs a wallet, so the button is the one that helps, and not a dead one without a reason.
  it("offers to connect a wallet first", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    const user = userEvent.setup();
    await review(user);

    expect(screen.queryByRole("button", { name: "Create campaign" })).not.toBeInTheDocument();
    await press(user, "Connect wallet to create");
    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  // The button used to become "Create campaign" during its own click, and the click then counted for that one.
  it("creates nothing while the wallet only changes its network", async () => {
    const user = userEvent.setup();
    const switchNetwork = () => {
      wallet = { ...wallet, status: "connected" };
      page.rerender(<CreatePage />);
    };
    wallet = { ...wallet, status: "wrong-network", switchNetwork };
    await review(user);

    await press(user, "Switch network to create");

    expect(screen.getByRole("button", { name: "Create campaign" })).toBeInTheDocument();
    expect(createCampaign).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
  });

  it("wants to hear first that it is understood to be for good", async () => {
    const user = userEvent.setup();
    await review(user);
    expect(screen.getByRole("button", { name: "Create campaign" })).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "I understand that the campaign is permanent" }));
    expect(screen.getByRole("button", { name: "Create campaign" })).toBeEnabled();
  });

  it("creates it for the configured token, and shows the way to it", async () => {
    const user = userEvent.setup();
    await create(user);

    expect(await screen.findByRole("heading", { name: "Your campaign is live" })).toHaveFocus();
    expect(createCampaign).toHaveBeenCalledWith(TOKEN_ADDRESS);
    expect(screen.getByRole("link", { name: "View campaign" })).toHaveAttribute("href", `/campaign/${NEW_CAMPAIGN}`);
    expect(screen.getByRole("link", { name: "View transaction" })).toHaveAttribute("href", expect.stringContaining(TX));
  });

  // The way back leads into the form. With the same words in it, one click more would create the same campaign again.
  it("has an empty form for the next one", async () => {
    const user = userEvent.setup();
    await create(user);
    await screen.findByRole("heading", { name: "Your campaign is live" });

    act(() => window.history.back());

    await waitFor(() => expect(nameField()).toHaveValue(""));
  });

  // The network can take minutes. Whoever has gone on to another page wants to stay there.
  it("does not pull back someone who has left the page", async () => {
    let mined!: (campaign: string) => void;
    findCampaign.mockReturnValue(new Promise((resolve) => (mined = resolve)));
    const user = userEvent.setup();
    await create(user);
    await waitFor(() => expect(findCampaign).toHaveBeenCalled());

    page.unmount();
    window.history.pushState(null, "", "/campaigns");
    mined(NEW_CAMPAIGN);

    await waitFor(() => expect(requestSignature).toHaveBeenCalled());
    expect(window.location.pathname).toBe("/campaigns");
  });

  it("stays on the form when the wallet declines, and says that it was cancelled", async () => {
    createCampaign.mockRejectedValue(Object.assign(new Error("long"), { name: "UserRejectedRequestError" }));
    const user = userEvent.setup();
    await create(user);

    expect(await screen.findByText("Campaign creation cancelled")).toBeInTheDocument();
    expect(screen.getByText("You declined it in your wallet.")).toBeInTheDocument();
    expect(records()).toEqual([]);
    expect(title()).toBe("Review and create");
    await press(user, "Edit name");
    expect(nameField()).toHaveValue("Aurora Compute");
  });

  it("keeps the library's report for developers off the screen", async () => {
    createCampaign.mockRejectedValue(new Error("Something odd.\n\nRequest Arguments: …"));
    const user = userEvent.setup();
    await create(user);

    expect(await screen.findByRole("dialog", { name: "Transaction failed" })).toBeInTheDocument();
    expect(screen.queryByText(/Request Arguments/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy details" })).toBeInTheDocument();
  });

  /** This form used to report success here: it looked for a receipt, not at what was in it. */
  it.each([
    ["reverted", /contract refused it/],
    ["replaced", /You replaced the transaction/],
  ] as const)("does not call a %s transaction a success", async (reason, text) => {
    findCampaign.mockRejectedValue(new CreationFailed(reason, TX));
    const user = userEvent.setup();
    await create(user);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText("Your campaign is live")).not.toBeInTheDocument();
    expect(requestSignature).not.toHaveBeenCalled();
  });

  it("does not call a slow network a failure, and does not offer to create it once more", async () => {
    findCampaign.mockRejectedValue(new Error("timed out"));
    const user = userEvent.setup();
    await create(user);

    const dialog = await screen.findByRole("dialog", { name: "Not confirmed yet" });
    expect(dialog).toHaveTextContent("The details are safe in this browser");
    expect(within(dialog).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(records()).toMatchObject([{ stage: "mining", txHash: TX, name: "Aurora Compute" }]);
  });
});

describe("CreatePage details", () => {
  const live = () => screen.findByRole("heading", { name: "Your campaign is live" });

  it("hands over what was typed, trimmed, with the wallet that has to sign it", async () => {
    const user = userEvent.setup();
    await create(user, { name: "  Aurora Compute  ", description: "  GPU cycles.  " });
    await live();

    expect(records()).toMatchObject([
      {
        name: "Aurora Compute",
        description: "GPU cycles.",
        creator: CREATOR.toLowerCase(),
        cover: { kind: "none" },
      },
    ]);
  });

  it("hands over the image itself, not a file that a reload would lose", async () => {
    const user = userEvent.setup();
    await create(user, { cover: png() });
    await live();

    expect(records()).toMatchObject([
      { cover: { kind: "set", type: "image/png", digest: expect.stringMatching(/^[0-9a-f]{64}$/) } },
    ]);
  });

  // Once the wallet is open, the page may be gone at any moment.
  it("has them stored before the wallet opens", async () => {
    const stored = vi.fn();
    createCampaign.mockImplementation(async () => (stored(records()), TX));
    const user = userEvent.setup();
    await create(user);
    await live();

    expect(stored).toHaveBeenCalledWith([expect.objectContaining({ stage: "wallet", name: "Aurora Compute" })]);
  });

  // Asked before, a person would take the free signature for the payment that they are waiting for.
  it("asks for the signature after it has said that the campaign is live", async () => {
    const at = vi.fn();
    requestSignature.mockImplementation(async () => (at(window.location.search), "signed"));
    const user = userEvent.setup();
    await create(user);
    await live();

    expect(at).toHaveBeenCalledWith("?step=done");
    expect(requestSignature).toHaveBeenCalledWith(records()[0].id);
    expect(records()[0]).toMatchObject({ stage: "signing", campaign: NEW_CAMPAIGN });
  });

  it("creates the campaign all the same when there is no server for details", async () => {
    apiEnabled = false;
    const user = userEvent.setup();
    await create(user);
    await live();

    expect(requestSignature).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
  });
});

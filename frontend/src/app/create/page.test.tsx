import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { CreationFailed, detailsStore } from "@/lib/details";
import { TOKEN_ADDRESS } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import CreatePage from "./page";

/**
 * Creating a campaign spans two systems that fail independently: the contract deploy, which is
 * atomic, and the details (name, description, cover), which follow. This page owns the first and
 * hands the second to lib/details, which has its own tests for everything that can happen to it.
 * What is protected here is the handover: what goes over, when, and what the person is told.
 */
const { createCampaign, findCampaign, requestSignature, push } = vi.hoisted(() => ({
  createCampaign: vi.fn(),
  findCampaign: vi.fn(),
  requestSignature: vi.fn(),
  push: vi.fn(),
}));

let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/hooks/campaign", () => ({ useCreateCampaign: () => ({ createCampaign }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/details/chain", () => ({ findCampaign }));
vi.mock("@/lib/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/details")>()),
  requestSignature,
}));

// API_ENABLED decides whether there is anywhere to send details to.
let apiEnabled = true;
vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  get API_ENABLED() {
    return apiEnabled;
  },
}));

const NEW_CAMPAIGN = "0xce9ce282137528c916a15ad5542403bff51845ca" as const;
const CREATOR = "0x1234567890ABCDEF1234567890abcdef12345678" as const;
const TX = "0xcreate" as const;

function renderPage() {
  return render(
    <ToastProvider>
      <CreatePage />
    </ToastProvider>
  );
}

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  { name = "Aurora Compute", description = "" } = {}
) {
  await user.type(screen.getByLabelText("Campaign name"), name);
  if (description) await user.type(screen.getByLabelText("Description"), description);
  await user.click(screen.getByRole("button", { name: /Create campaign/ }));
}

const coverInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

/** A file that really is a PNG, as far as its first bytes tell. */
function png(size = 64, name = "cover.png") {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([bytes], name, { type: "image/png" });
}

const records = () => detailsStore.all();

beforeEach(() => {
  vi.clearAllMocks();
  records().forEach((r) => detailsStore.remove(r.id));
  apiEnabled = true;
  wallet = {
    status: "connected",
    address: CREATOR,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
  createCampaign.mockResolvedValue(TX);
  findCampaign.mockResolvedValue(NEW_CAMPAIGN);
  requestSignature.mockResolvedValue("signed");
});

describe("CreatePage validation", () => {
  // Creation needs a creator wallet, so the primary action becomes the thing
  // that unblocks it rather than a disabled button with no explanation.
  it("offers to connect instead of a dead create button", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined, connect: vi.fn() };
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByRole("button", { name: /Create campaign/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Connect wallet to create" }));

    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  // A name is the only field a campaign genuinely needs, and it is what every
  // card and link renders — a one-character name is not one.
  it("requires a name of at least three characters", async () => {
    const user = userEvent.setup();
    renderPage();
    const button = screen.getByRole("button", { name: /Create campaign/ });

    await user.type(screen.getByLabelText("Campaign name"), "Au");
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Campaign name"), "rora");
    expect(button).toBeEnabled();
  });

  it("ignores a name that is only whitespace", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("Campaign name"), "    ");

    expect(screen.getByRole("button", { name: /Create campaign/ })).toBeDisabled();
  });
});

describe("CreatePage cover selection", () => {
  /**
   * The cap mirrors the backend's. Rejecting oversized images here — rather
   * than letting the proxy answer 413 after the campaign already exists — keeps
   * the failure in front of the user while they can still act on it.
   */
  it("rejects an image above the size cap before anything is uploaded", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.upload(coverInput(), png(5 * 1024 * 1024 + 1));

    expect(await screen.findByText("Image too large")).toBeInTheDocument();
  });

  // The server would refuse it, and by then the campaign exists.
  it("rejects a file that is not an image we can store, whatever its name says", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.upload(coverInput(), new File(["<svg/>"], "cover.png", { type: "image/png" }));

    expect(await screen.findByText("Image type not supported")).toBeInTheDocument();
    expect(screen.queryByAltText("Cover preview")).not.toBeInTheDocument();
  });

  it("shows an accepted image, and takes it off again", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.upload(coverInput(), png());
    expect(await screen.findByAltText("Cover preview")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove cover image" }));
    expect(screen.queryByAltText("Cover preview")).not.toBeInTheDocument();
  });

  // Android offers every file when asked for image/*, and the phone converts photos only for these.
  it("asks the device for types that can be stored", () => {
    renderPage();
    expect(coverInput().accept).toBe("image/png,image/jpeg,image/webp");
  });
});

describe("CreatePage deployment", () => {
  it("deploys against the configured fundraising token", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    await waitFor(() => expect(createCampaign).toHaveBeenCalledWith(TOKEN_ADDRESS));
  });

  it("navigates to the campaign it just deployed", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/campaign/${NEW_CAMPAIGN}`));
    expect(await screen.findByText("Campaign created")).toBeInTheDocument();
  });

  // The network can take minutes. Whoever went on to another page wants to stay there.
  it("does not pull back someone who has left the page", async () => {
    let mined!: (campaign: string) => void;
    findCampaign.mockReturnValue(new Promise((resolve) => (mined = resolve)));
    const user = userEvent.setup();
    const { unmount } = renderPage();
    await fillAndSubmit(user);
    await waitFor(() => expect(findCampaign).toHaveBeenCalled());

    unmount();
    mined(NEW_CAMPAIGN);

    await waitFor(() => expect(requestSignature).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  it("stays on the form when the wallet declines, and says that nothing was created", async () => {
    createCampaign.mockRejectedValue(Object.assign(new Error("long"), { name: "UserRejectedRequestError" }));
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    expect(await screen.findByText("Campaign not created")).toBeInTheDocument();
    expect(screen.getByText("You declined it in your wallet.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
    expect(screen.getByLabelText("Campaign name")).toHaveValue("Aurora Compute");
  });

  it("keeps the library's report for developers off the screen", async () => {
    createCampaign.mockRejectedValue(new Error("Something odd.\n\nRequest Arguments: …"));
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    expect(await screen.findByText("Campaign not created")).toBeInTheDocument();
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
    renderPage();

    await fillAndSubmit(user);

    expect(await screen.findByText("Campaign not created")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(requestSignature).not.toHaveBeenCalled();
  });

  it("does not call a slow network a failure", async () => {
    findCampaign.mockRejectedValue(new Error("timed out"));
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    expect(await screen.findByText("Still waiting for the network")).toBeInTheDocument();
    expect(screen.queryByText("Campaign not created")).not.toBeInTheDocument();
    expect(records()).toMatchObject([{ stage: "mining", txHash: TX, name: "Aurora Compute" }]);
  });
});

describe("CreatePage details", () => {
  it("hands over what was typed, trimmed, with the wallet that has to sign it", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user, { name: "  Aurora Compute  ", description: "  GPU cycles.  " });

    await waitFor(() => expect(records()).toHaveLength(1));
    expect(records()[0]).toMatchObject({
      name: "Aurora Compute",
      description: "GPU cycles.",
      creator: CREATOR.toLowerCase(),
      cover: { kind: "none" },
    });
  });

  it("hands over the image itself, not a file that a reload would lose", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.upload(coverInput(), png());
    await screen.findByAltText("Cover preview");

    await fillAndSubmit(user);

    await waitFor(() => expect(records()).toHaveLength(1));
    expect(records()[0].cover).toMatchObject({ kind: "set", type: "image/png", digest: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  // Once the wallet is open, the page may be gone at any moment.
  it("has them stored before the wallet opens", async () => {
    createCampaign.mockImplementation(async () => {
      expect(records()).toMatchObject([{ stage: "wallet", name: "Aurora Compute" }]);
      return TX;
    });
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  // The signature is asked for on the campaign's page, where the details are already on display.
  it("asks for the signature after it has moved on to the campaign", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    await waitFor(() => expect(requestSignature).toHaveBeenCalledWith(records()[0].id));
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(requestSignature.mock.invocationCallOrder[0]);
    expect(records()[0]).toMatchObject({ stage: "signing", campaign: NEW_CAMPAIGN });
  });

  it("creates the campaign all the same when there is no server for details", async () => {
    apiEnabled = false;
    const user = userEvent.setup();
    renderPage();

    await fillAndSubmit(user);

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/campaign/${NEW_CAMPAIGN}`));
    expect(requestSignature).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
  });
});

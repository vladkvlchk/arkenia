import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { Campaign } from "@/entities/campaign";
import { detailsStore, type PendingDetails } from "@/lib/details";
import { CREATOR, CAMPAIGN, DETAILS } from "@/lib/details/test-helpers";
import { DetailsStatus } from "./details-status";

/**
 * The creator sees their own details at once, long before anyone else can. This strip is what keeps
 * that from being a lie: it says what is not public yet, why, and what they can do about it.
 */
const { requestSignature } = vi.hoisted(() => ({ requestSignature: vi.fn() }));

vi.mock("@/lib/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/details")>()),
  requestSignature,
}));

let apiEnabled = true;
vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  get API_ENABLED() {
    return apiEnabled;
  },
}));

const campaign = { address: CAMPAIGN, name: "Aurora Compute", creator: { address: CREATOR } } as unknown as Campaign;
const onEdit = vi.fn();

function show(props: Partial<React.ComponentProps<typeof DetailsStatus>> = {}) {
  return render(
    <ToastProvider>
      <DetailsStatus campaign={campaign} isCreator isUnnamed={false} onEdit={onEdit} {...props} />
    </ToastProvider>
  );
}

function pending(change: Partial<PendingDetails> = {}) {
  const { id } = detailsStore.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 });
  detailsStore.update(id, change);
  return id;
}

const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  apiEnabled = true;
  requestSignature.mockResolvedValue("signed");
  detailsStore.all().forEach((r) => detailsStore.remove(r.id));
});

describe("DetailsStatus", () => {
  it.each<[string, Partial<PendingDetails>, RegExp, string[]]>([
    ["not signed", {}, /Only you can see these details/, ["Sign and publish", "Discard"]],
    ["declined", { problem: "declined" }, /Only you can see these details/, ["Sign and publish", "Discard"]],
    ["the wallet is open", { prompting: true }, /Confirm in your wallet/, ["Ask again", "Discard"]],
    ["another wallet is connected", { problem: "wrong-wallet" }, /Connect 0x1234…5678/, ["Sign and publish", "Discard"]],
    ["the signature is too old", { problem: "expired" }, /sign once more/, ["Sign and publish", "Discard"]],
    ["the text was refused", { problem: "text-rejected" }, /were not accepted/, ["Edit details", "Discard"]],
    ["on its way", { stage: "saving" }, /Publishing the name and description/, []],
    ["too new for the server", { stage: "saving", problem: "not-visible" }, /Publishing the name and description/, []],
    ["the server is down", { stage: "saving", problem: "unreachable" }, /safe in this browser/, []],
    ["changed too often", { stage: "saving", problem: "too-many" }, /within a day/, []],
    ["the cover is on its way", { stage: "cover" }, /Publishing the cover/, []],
    ["no image storage", { stage: "cover", problem: "storage-off" }, /storage is off right now/, []],
    ["no server for the cover", { stage: "cover", problem: "unreachable" }, /The cover is waiting/, []],
    ["the image was refused", { stage: "cover", problem: "cover-rejected" }, /Choose another image/, ["Edit details", "Discard"]],
  ])("%s", (_, change, text, actions) => {
    pending(change);
    show();
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(buttons()).toEqual(actions);
  });

  it("is silent once everything is public", () => {
    pending({ stage: "done", doneAt: Date.now() });
    show();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("follows the details as they move on", () => {
    const id = pending();
    show();
    act(() => detailsStore.update(id, { stage: "saving" }));
    expect(screen.getByRole("status")).toHaveTextContent(/Publishing the name/);
    act(() => detailsStore.remove(id));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("opens the wallet on request", async () => {
    const id = pending();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Sign and publish" }));
    expect(requestSignature).toHaveBeenCalledWith(id);
  });

  it("explains why there was nothing left to sign", async () => {
    requestSignature.mockResolvedValue("superseded");
    pending();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Sign and publish" }));
    expect(await screen.findByText("Newer details are already published")).toBeInTheDocument();
  });

  it("forgets the details when the creator does not want them", async () => {
    const id = pending();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(detailsStore.get(id)).toBeUndefined();
  });

  it("offers another image when one was refused", async () => {
    pending({ stage: "cover", problem: "cover-rejected" });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Edit details" }));
    expect(onEdit).toHaveBeenCalled();
  });

  describe("for a campaign that nobody has named", () => {
    it("invites its creator to do so", async () => {
      show({ isUnnamed: true });
      expect(screen.getByRole("status")).toHaveTextContent(/has no name yet/);
      await userEvent.click(screen.getByRole("button", { name: "Add details" }));
      expect(onEdit).toHaveBeenCalled();
    });

    // The page was reloaded while the wallet was open, so nobody knows which campaign came of it.
    it("mentions what they typed into the create form", () => {
      detailsStore.add(DETAILS, { stage: "wallet", basedOn: 0 });
      show({ isUnnamed: true });
      expect(screen.getByRole("status")).toHaveTextContent("You typed “Aurora Compute” in this browser");
    });

    it("says nothing to anyone else", () => {
      show({ isUnnamed: true, isCreator: false });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });

  it("says nothing when there is no server for details", () => {
    apiEnabled = false;
    pending();
    show({ isUnnamed: true });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

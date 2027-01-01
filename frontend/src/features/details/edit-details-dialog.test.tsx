import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { Campaign } from "@/entities/campaign";
import { coverUrl, detailsStore } from "@/lib/details";
import { CREATOR, CAMPAIGN, COVER, DETAILS } from "@/lib/details/test-helpers";
import { EditDetailsDialog } from "./edit-details-dialog";

const { requestSignature } = vi.hoisted(() => ({ requestSignature: vi.fn() }));

// There is nothing to draw with here, so a cover goes up as it was chosen.
vi.mock("@/lib/details/shrink", () => ({ shrink: async (file: File) => file }));
vi.mock("@/lib/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/details")>()),
  requestSignature,
}));

const STORED_AT = "2026-12-02T12:00:00.000Z";
const STORED = { issuedAt: STORED_AT, coverUrl: "https://covers.test/a" };
const named = {
  address: CAMPAIGN,
  name: "Stored name",
  description: "Stored text.",
  coverUrl: STORED.coverUrl,
  creator: { address: "0x1234567890ABCDEF1234567890abcdef12345678" },
} as unknown as Campaign;
const unnamed = { ...named, name: "Campaign 0xce9c…45ca", description: "", coverUrl: undefined };

const onOpenChange = vi.fn();

function open(props: Partial<React.ComponentProps<typeof EditDetailsDialog>> = {}) {
  return render(
    <ToastProvider>
      <EditDetailsDialog campaign={named} stored={STORED} open onOpenChange={onOpenChange} {...props} />
    </ToastProvider>
  );
}

const linked = { ...named, links: { website: "https://aurora.xyz/", x: "https://x.com/aurora" } };

const name = () => screen.getByLabelText("Campaign name");
const description = () => screen.getByLabelText("Description");
const publish = () => screen.getByRole("button", { name: "Save changes" });
const record = () => detailsStore.all().find((r) => r.campaign === CAMPAIGN);

const png = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "c.png", { type: "image/png" });

beforeEach(() => {
  vi.clearAllMocks();
  requestSignature.mockResolvedValue("signed");
  detailsStore.all().forEach((r) => detailsStore.remove(r.id));
});

describe("EditDetailsDialog", () => {
  it("starts from the current details", () => {
    open();
    expect(name()).toHaveValue("Stored name");
    expect(description()).toHaveValue("Stored text.");
    expect(screen.getByAltText("Cover preview")).toHaveAttribute("src", STORED.coverUrl);
  });

  it("publishes a change: closes, and asks for a signature", async () => {
    const user = userEvent.setup();
    open();
    await user.clear(name());
    await user.type(name(), "  Renamed  ");
    await user.click(publish());

    expect(record()).toMatchObject({
      stage: "signing",
      creator: CREATOR,
      name: "Renamed",
      description: "Stored text.",
      cover: { kind: "keep" },
      basedOn: Date.parse(STORED_AT),
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(requestSignature).toHaveBeenCalledWith(record()!.id);
  });

  it("asks for nothing when nothing has changed, or the name is too short", async () => {
    const user = userEvent.setup();
    open();
    expect(publish()).toBeDisabled();

    await user.type(description(), " More.");
    expect(publish()).toBeEnabled();

    await user.clear(name());
    await user.type(name(), " a ");
    expect(publish()).toBeDisabled();
  });

  it("replaces the cover", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(screen.getByLabelText("Cover image file"), png());
    await waitFor(() => expect(publish()).toBeEnabled());
    await user.click(publish());
    expect(record()?.cover).toMatchObject({ kind: "set", type: "image/png" });
  });

  it("removes the cover", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Remove cover image" }));
    expect(screen.queryByAltText("Cover preview")).not.toBeInTheDocument();
    await user.click(publish());
    expect(record()?.cover).toEqual({ kind: "none" });
  });

  it("does not take a file that cannot be a cover", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(screen.getByLabelText("Cover image file"), new File(["GIF89a"], "c.png", { type: "image/png" }));
    expect(await screen.findByText("Image type not supported")).toBeInTheDocument();
    expect(publish()).toBeDisabled();
  });

  describe("the links", () => {
    const website = () => screen.getByLabelText("Website");
    const x = () => screen.getByLabelText("X");
    const discord = () => screen.getByLabelText("Discord");

    // The signature would cover three lines that such a server does not know, and it would refuse it.
    it("are not asked for while the server does not say that it knows them", async () => {
      const user = userEvent.setup();
      open();
      expect(screen.queryByLabelText("Website")).not.toBeInTheDocument();
      await user.type(name(), " two");
      await user.click(publish());
      expect(record()).not.toHaveProperty("links");
    });

    it("start from those that the campaign has", () => {
      open({ campaign: linked });
      expect([website(), x(), discord()].map((field) => (field as HTMLInputElement).value)).toEqual([
        "aurora.xyz",
        "x.com/aurora",
        "",
      ]);
      expect(publish()).toBeDisabled();
    });

    it("are published as addresses, whatever way they were typed", async () => {
      const user = userEvent.setup();
      open({ campaign: { ...named, links: {} } });
      await user.type(website(), "Aurora.xyz");
      await user.type(x(), "@aurora");
      await user.type(discord(), "discord.com/invite/aurora");
      expect([website(), x()].map((field) => (field as HTMLInputElement).value)).toEqual(["aurora.xyz", "x.com/aurora"]);

      await user.click(publish());
      expect(record()?.links).toEqual({
        website: "https://aurora.xyz/",
        x: "https://x.com/aurora",
        discord: "https://discord.gg/aurora",
      });
    });

    it("are removed by emptying the field", async () => {
      const user = userEvent.setup();
      open({ campaign: linked });
      await user.clear(x());
      await user.click(publish());
      expect(record()?.links).toEqual({ website: "https://aurora.xyz/" });
    });

    it("say what is wrong once the cursor has left, and hold the change back", async () => {
      const user = userEvent.setup();
      open({ campaign: linked });
      await user.clear(discord());
      await user.type(discord(), "our server");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(publish()).toBeDisabled();

      await user.tab();
      expect(screen.getByRole("alert")).toHaveTextContent("It should look like “discord.gg/aurora”.");
      expect(discord()).toHaveAccessibleDescription("It should look like “discord.gg/aurora”.");
      expect(discord()).toBeInvalid();

      await user.clear(discord());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await user.type(discord(), "discord.gg/aurora");
      expect(publish()).toBeEnabled();
    });
  });

  it("starts empty for a campaign without a name", () => {
    open({ campaign: unnamed, stored: undefined });
    expect(name()).toHaveValue("");
    expect(publish()).toBeDisabled();
  });

  /** The page was reloaded while the wallet was open: the campaign exists, and nobody knew which. */
  it("offers what was typed into the create form, and uses it up", async () => {
    const lost = detailsStore.add(DETAILS, { stage: "wallet", basedOn: 0 }).id;
    const user = userEvent.setup();
    open({ campaign: unnamed, stored: undefined });

    expect(screen.getByText(/Filled in with what you typed on/)).toBeInTheDocument();
    expect(name()).toHaveValue("Aurora Compute");
    expect(screen.getByAltText("Cover preview")).toHaveAttribute("src", coverUrl(COVER));

    await user.click(publish());
    expect(record()).toMatchObject({ name: "Aurora Compute", cover: { digest: COVER.digest } });
    expect(detailsStore.get(lost)).toBeUndefined();
  });

  it("does not put it over details that already exist", () => {
    detailsStore.add(DETAILS, { stage: "wallet", basedOn: 0 });
    open();
    expect(name()).toHaveValue("Stored name");
  });

  describe("while an earlier change is still on its way", () => {
    const earlier = { ...DETAILS, name: "Earlier", description: "Earlier text." };
    const shown = { ...named, name: "Earlier", description: "Earlier text.", coverUrl: coverUrl(COVER) };
    const signedAt = "2026-12-02T12:30:00.000Z";

    beforeEach(() => {
      const { id } = detailsStore.add(earlier, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 });
      detailsStore.update(id, { stage: "cover", issuedAt: signedAt, signature: "0xsigned" });
    });

    it("starts from that one, unsent image included, and replaces it", async () => {
      const user = userEvent.setup();
      open({ campaign: shown });
      expect(screen.getByAltText("Cover preview")).toHaveAttribute("src", coverUrl(COVER));

      await user.type(name(), " two");
      await user.click(publish());
      expect(detailsStore.all()).toHaveLength(1);
      expect(record()).toMatchObject({ name: "Earlier two", cover: { digest: COVER.digest } });
    });

    // It may have reached the server without this page knowing. It must not count as somebody
    // else's newer version, or this change would be thrown away in its favour.
    it("is based on it, not on what the server was last seen to hold", async () => {
      const user = userEvent.setup();
      open({ campaign: shown });
      await user.type(name(), " two");
      await user.click(publish());
      expect(record()?.basedOn).toBe(Date.parse(signedAt));
    });
  });
});

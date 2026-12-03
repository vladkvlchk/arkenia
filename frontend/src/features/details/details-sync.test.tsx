import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { detailsStore, type DetailsEvent } from "@/lib/details";
import { CAMPAIGN, DETAILS, TX } from "@/lib/details/test-helpers";
import { DetailsSync } from "./details-sync";

const { startDetailsSync, stop, invalidateQueries } = vi.hoisted(() => ({
  startDetailsSync: vi.fn(),
  stop: vi.fn(),
  invalidateQueries: vi.fn(),
}));

let pathname = "/";
let apiEnabled = true;

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@tanstack/react-query", () => {
  const client = { invalidateQueries };
  return { useQueryClient: () => client };
});
vi.mock("@/lib/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/details")>()),
  startDetailsSync,
}));
vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  get API_ENABLED() {
    return apiEnabled;
  },
}));

const show = () =>
  render(
    <ToastProvider>
      <DetailsSync />
    </ToastProvider>
  );

function emit(event: { type: DetailsEvent["type"]; because?: string }) {
  const listener = startDetailsSync.mock.calls.at(-1)![0];
  const record = { name: "Aurora Compute", campaign: CAMPAIGN, txHash: TX };
  act(() => listener({ ...event, record }));
}

const visibility = (state: DocumentVisibilityState) =>
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);

beforeEach(() => {
  vi.clearAllMocks();
  visibility("visible");
  startDetailsSync.mockReturnValue(stop);
  pathname = "/";
  apiEnabled = true;
  detailsStore.all().forEach((r) => detailsStore.remove(r.id));
});

describe("DetailsSync", () => {
  it("runs for as long as it is on the page", () => {
    const { unmount } = show();
    expect(startDetailsSync).toHaveBeenCalledTimes(1);
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("does not run without a server to talk to", () => {
    apiEnabled = false;
    show();
    expect(startDetailsSync).not.toHaveBeenCalled();
  });

  // Otherwise the published name would show up on the next poll, after the pending one is gone.
  it.each(["saved", "done"] as const)("has every screen read the campaign again: %s", (type) => {
    show();
    emit({ type });
    expect(invalidateQueries.mock.calls.map(([{ queryKey }]) => queryKey)).toEqual([
      ["v3", "metadata", CAMPAIGN],
      ["v3", "campaign", CAMPAIGN],
      ["v3", "details-history", CAMPAIGN],
      ["v3", "campaigns"],
    ]);
  });

  it.each([
    [{ type: "created" }, "Campaign created"],
    [{ type: "done" }, "Campaign details published"],
    [{ type: "forgotten", because: "superseded" }, "Newer details are already published"],
    [{ type: "forgotten", because: "not-created" }, "Campaign not created"],
  ] as const)("says what happened: %o", (event, title) => {
    show();
    emit(event);
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it("does not announce the text while the cover is still on its way", () => {
    show();
    emit({ type: "saved" });
    expect(screen.queryByText(/published/)).not.toBeInTheDocument();
  });

  it("leaves the talking to the tab that is being looked at", () => {
    visibility("hidden");
    show();
    emit({ type: "done" });
    expect(screen.queryByText("Campaign details published")).not.toBeInTheDocument();
    expect(invalidateQueries).toHaveBeenCalled();
  });
});

describe("the reminder to sign", () => {
  const unsigned = () => detailsStore.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 }).id;
  const reminder = () => screen.queryByText(/is not published yet/);

  it("leads back to the campaign from any other page", () => {
    unsigned();
    show();
    expect(reminder()).toHaveTextContent("“Aurora Compute” is not published yet.");
    expect(screen.getByRole("link", { name: "Finish" })).toHaveAttribute("href", `/campaign/${CAMPAIGN}`);
  });

  it("is not needed on the campaign's own page, however its address is written", () => {
    pathname = "/campaign/0xcE9ce282137528c916A15Ad5542403bfF51845ca";
    unsigned();
    show();
    expect(reminder()).not.toBeInTheDocument();
  });

  it("goes away while the wallet is open, and once there is a signature", () => {
    const id = unsigned();
    show();
    act(() => detailsStore.note(id, { prompting: true }));
    expect(reminder()).not.toBeInTheDocument();

    act(() => detailsStore.note(id, { prompting: false }));
    expect(reminder()).toBeInTheDocument();

    act(() => detailsStore.update(id, { stage: "saving" }));
    expect(reminder()).not.toBeInTheDocument();
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DetailsChangeDto } from "@/lib/api/client";
import { CAMPAIGN } from "@/lib/details/test-helpers";
import { DetailsHistory } from "./details-history";

const { useApiDetailsHistory } = vi.hoisted(() => ({ useApiDetailsHistory: vi.fn() }));
vi.mock("@/lib/hooks/api", () => ({ useApiDetailsHistory }));

const A = "https://covers.test/a";
const B = "https://covers.test/b";

const published: DetailsChangeDto = {
  id: "1",
  savedAt: "2026-12-01T09:00:00.000Z",
  changed: ["name", "description", "cover"],
  before: null,
  after: { name: "Aurora", description: "Old words.", coverUrl: A },
};
const renamed: DetailsChangeDto = {
  id: "2",
  savedAt: "2026-12-03T14:03:00.000Z",
  changed: ["name"],
  before: published.after,
  after: { ...published.after, name: "Borealis" },
};

function show(history?: DetailsChangeDto[], complete = true) {
  useApiDetailsHistory.mockReturnValue({ data: history && { history, complete } });
  render(<DetailsHistory address={CAMPAIGN} />);
}

const marker = () => screen.queryByRole("button", { name: /^Edited/ });

async function open(...args: Parameters<typeof show>) {
  show(...args);
  await userEvent.click(marker()!);
  return within(screen.getByRole("dialog", { name: "Details history" }));
}

/** What an entry says, as pairs of label and value. */
function pairs(entry: HTMLElement) {
  return within(entry)
    .getAllByRole("term")
    .map((term) => {
      const value = term.nextElementSibling!;
      return [term.textContent, value.querySelector("img")?.getAttribute("src") ?? value.textContent];
    });
}

beforeEach(() => vi.clearAllMocks());

describe("the mark on a campaign whose details were changed", () => {
  it("says when that was last", () => {
    show([renamed, published]);
    expect(marker()).toHaveTextContent("Edited 3 Dec 2026");
    expect(useApiDetailsHistory).toHaveBeenCalledWith(CAMPAIGN);
  });

  it.each([
    ["the server has not answered, or cannot", undefined],
    ["nothing has been published", []],
    ["nothing has changed since it was published", [published]],
  ])("is absent while %s", (_, history) => {
    show(history);
    expect(marker()).not.toBeInTheDocument();
  });

  // Signed again without a difference, or with a cover that never arrived.
  it("does not count versions that changed nothing", () => {
    show([{ ...renamed, id: "3", changed: [], before: published.after, after: published.after }, published]);
    expect(marker()).not.toBeInTheDocument();
  });
});

describe("the history", () => {
  it("shows what a change replaced, and what the campaign started with", async () => {
    const dialog = await open([renamed, published]);
    const [first, second] = dialog.getAllByRole("listitem");

    expect(within(first).getByRole("heading")).toHaveTextContent("Name changed");
    expect(within(first).getByText("3 Dec 2026, 14:03")).toHaveAttribute("dateTime", renamed.savedAt);
    expect(pairs(first)).toEqual([
      ["Before", "Aurora"],
      ["After", "Borealis"],
    ]);

    expect(within(second).getByRole("heading")).toHaveTextContent("Details published");
    expect(pairs(second)).toEqual([
      ["Name", "Aurora"],
      ["Description", "Old words."],
      ["Cover", A],
    ]);
  });

  it("names every field when one version changed several", async () => {
    const after = { name: "Borealis", description: "New words.", coverUrl: B };
    const dialog = await open([
      { ...renamed, changed: ["name", "description", "cover"], before: published.after, after },
      published,
    ]);
    const [entry] = dialog.getAllByRole("listitem");

    expect(within(entry).getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Name, description and cover changed",
      "Name",
      "Description",
      "Cover",
    ]);
    expect(pairs(entry)).toEqual([
      ["Before", "Aurora"],
      ["After", "Borealis"],
      ["Before", "Old words."],
      ["After", "New words."],
      ["Before", A],
      ["After", B],
    ]);
    expect(within(entry).getByAltText("Cover before")).toBeInTheDocument();
    expect(within(entry).getByAltText("Cover after")).toBeInTheDocument();
  });

  it("shows links as addresses, and names them as people do", async () => {
    const links = { website: "https://aurora.xyz/", x: "https://x.com/aurora" };
    const dialog = await open([
      {
        ...renamed,
        id: "3",
        changed: ["website", "x", "discord"],
        before: { ...published.after, links: { discord: "https://discord.gg/aurora" } },
        after: { ...published.after, links },
      },
      published,
    ]);
    const [entry] = dialog.getAllByRole("listitem");
    expect(within(entry).getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Website, X and Discord changed",
      "Website",
      "X",
      "Discord",
    ]);
    expect(pairs(entry)).toEqual([
      ["Before", "None"],
      ["After", "aurora.xyz"],
      ["Before", "None"],
      ["After", "x.com/aurora"],
      ["Before", "discord.gg/aurora"],
      ["After", "None"],
    ]);
  });

  it("says when there was nothing, or is nothing any more", async () => {
    const empty = { name: "Aurora", description: "" };
    const dialog = await open([
      { ...renamed, id: "3", changed: ["description", "cover"], before: published.after, after: empty },
      published,
    ]);
    expect(pairs(dialog.getAllByRole("listitem")[0])).toEqual([
      ["Before", "Old words."],
      ["After", "None"],
      ["Before", A],
      ["After", "None"],
    ]);
  });

  it("leaves out versions that changed nothing", async () => {
    const same = { ...renamed, id: "3", changed: [], before: renamed.after };
    const dialog = await open([same, renamed, published]);
    expect(dialog.getAllByRole("listitem")).toHaveLength(2);
  });

  it("admits that older changes are missing", async () => {
    const dialog = await open([renamed], false);
    expect(dialog.getByText("Older changes are not shown.")).toBeInTheDocument();
  });

  it("claims nothing is missing when nothing is", async () => {
    const dialog = await open([renamed, published]);
    expect(dialog.queryByText("Older changes are not shown.")).not.toBeInTheDocument();
  });
});

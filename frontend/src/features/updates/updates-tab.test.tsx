import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tabs } from "@/shared/ui";
import { ApiError } from "@/lib/api/client";
import { UpdatesTab } from "./updates-tab";

/** A name that can be clicked says that there is something to read. */
const HELLO = { id: "1", createdAt: "2026-12-24T09:00:00.000Z", body: "Hello" };
const refused = (code: string, status = 404) => ({ error: new ApiError(code, "", status) });

function tab(updates: object, isCreator = false) {
  const given = { list: undefined, error: null, isLoading: false, ...updates } as Parameters<typeof UpdatesTab>[0]["updates"];
  render(
    <Tabs>
      <UpdatesTab updates={given} isCreator={isCreator} />
    </Tabs>
  );
  return screen.queryByRole("tab", { name: "Updates" });
}

describe("UpdatesTab", () => {
  it("opens when there is something to read", () => {
    expect(tab({ list: [HELLO] })).toBeEnabled();
  });

  it.each([
    ["there is nothing", { list: [] }],
    ["nobody knows yet", { isLoading: true }],
    ["the campaign is too new for the server", refused("unknown_campaign")],
  ])("is grey while %s", (_, updates) => {
    expect(tab(updates)).toBeDisabled();
  });

  it("opens for the creator before there is anything", () => {
    expect(tab({ list: [] }, true)).toBeEnabled();
  });

  // The server would refuse whatever is written.
  it("does not open for the creator while the server does not know the campaign", () => {
    expect(tab(refused("unknown_campaign"), true)).toBeDisabled();
  });

  it("opens when the server is silent, and there says so", () => {
    expect(tab(refused("network_error", 0))).toBeEnabled();
  });

  it("is not there when the server is older than the page", () => {
    expect(tab(refused("http_404"), true)).toBeNull();
  });

  it("stays when what was read cannot be read again", () => {
    expect(tab({ list: [HELLO], ...refused("http_404") })).toBeEnabled();
  });
});

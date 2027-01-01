import { beforeEach, describe, expect, it, vi } from "vitest";
import { pageDetails } from "./page-details";

const { metadata } = vi.hoisted(() => ({ metadata: vi.fn() }));
vi.mock("./api/client", () => ({ api: { metadata } }));

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";
const named = { name: "Aurora Compute", description: "GPU cycles.", updatedAt: "2026-12-15T08:23:39.603Z" };
const unnamed = { name: "Campaign 0x1234…5678", description: "", updatedAt: "1970-01-01T00:00:00.000Z" };

beforeEach(() => void metadata.mockReset());

describe("pageDetails", () => {
  it("is content with an answer that is a few minutes old", async () => {
    metadata.mockResolvedValue(named);

    expect(await pageDetails(ADDRESS)).toMatchObject({ name: "Aurora Compute", description: "GPU cycles." });
    expect(metadata).toHaveBeenCalledTimes(1);
    expect(metadata).toHaveBeenCalledWith(ADDRESS, expect.objectContaining({ next: { revalidate: 300 } }));
  });

  // The preview that a messenger sees first is the one that it keeps.
  it("asks again about a campaign that had no name in a kept answer", async () => {
    metadata.mockResolvedValueOnce(unnamed).mockResolvedValueOnce(named);

    expect((await pageDetails(ADDRESS)).name).toBe("Aurora Compute");
    expect(metadata).toHaveBeenLastCalledWith(ADDRESS, expect.objectContaining({ cache: "no-store" }));
  });

  it("does without a name when the server is silent, and does not wait long for it", async () => {
    metadata.mockRejectedValue(new Error("timeout"));

    expect(await pageDetails(ADDRESS)).toEqual({ name: "Campaign 0x1234…5678", description: "" });
    expect(metadata.mock.calls[0][1].timeout).toBeLessThanOrEqual(2_000);
  });
});

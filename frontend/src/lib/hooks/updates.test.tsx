import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../api/client";
import { useUpdates } from "./updates";

vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  API_ENABLED: true,
}));

const CAMPAIGN = `0x${"Ab".repeat(20)}` as const;
const HELLO = { id: "1", createdAt: "2026-12-24T09:00:00.000Z", body: "Hello" };
const updates = vi.spyOn(api, "updates");

const read = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useUpdates(CAMPAIGN), { wrapper });
};
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));

describe("useUpdates", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks again soon after a campaign was created, and then once a minute", async () => {
    updates.mockRejectedValue(new ApiError("unknown_campaign", "", 404));
    const { result } = read();
    await pass(1);
    expect(result.current).toMatchObject({ list: undefined, isError: true, error: { code: "unknown_campaign" } });

    updates.mockReset().mockResolvedValue({ updates: [HELLO] });
    await pass(11);
    expect(result.current.list).toEqual([HELLO]);
    expect(updates).toHaveBeenCalledTimes(1);
    await pass(45);
    expect(updates).toHaveBeenCalledTimes(1);
    await pass(20);
    expect(updates).toHaveBeenCalledTimes(2);
  });
});

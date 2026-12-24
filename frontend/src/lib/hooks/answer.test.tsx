import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toAnswer } from "./answer";

/** With the real react-query: what it says between two attempts is the whole point. */
const server = vi.fn<() => Promise<string>>();
const down = () => new Promise<never>((_, fail) => setTimeout(() => fail(new Error("503")), 5));

/** Asks every few milliseconds, and keeps all that a page was told, in that order. */
function ask() {
  const told: string[] = [];
  const client = new QueryClient();
  renderHook(
    () => {
      const query = useQuery({ queryKey: ["campaigns"], queryFn: server, retry: false, refetchInterval: 5 });
      const { data, isLoading, isError } = toAnswer(query);
      const now = [data, isLoading && "loading", isError && "error"].filter(Boolean).join(" and ");
      if (told.at(-1) !== now) told.push(now);
    },
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
  );
  return told;
}

/** After so many attempts more. */
const attempts = (count: number) => {
  const before = server.mock.calls.length;
  return waitFor(() => expect(server.mock.calls.length).toBeGreaterThan(before + count));
};

beforeEach(() => void server.mockReset().mockResolvedValue("Aurora"));

describe("toAnswer", () => {
  // The page would put everything away each time, with the form that somebody is filling in.
  it("is loading once, and not with every attempt while the server is down", async () => {
    server.mockImplementation(down);
    const told = ask();
    await attempts(3);
    expect(told).toEqual(["loading", "error"]);

    server.mockResolvedValue("Aurora");
    await waitFor(() => expect(told).toEqual(["loading", "error", "Aurora"]));
  });

  it("keeps the last answer when the server goes down later", async () => {
    const told = ask();
    await waitFor(() => expect(told).toEqual(["loading", "Aurora"]));
    server.mockImplementation(down);
    await attempts(3);

    expect(told).toEqual(["loading", "Aurora", "Aurora and error"]);
  });
});

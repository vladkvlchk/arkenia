import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toAnswer, useAnswer } from "./answer";

/** With the real react-query: what it says between two attempts is the whole point. */
const server = vi.fn<() => Promise<string>>();
const down = () => new Promise<never>((_, fail) => setTimeout(() => fail(new Error("503")), 5));

type Query = UseQueryResult<string>;
type Answer = ReturnType<typeof useAnswer<string>>;

const inWords = ({ data, isLoading, isError }: Answer) =>
  [data, isLoading && "loading", isError && "error"].filter(Boolean).join(" and ");

/** Asks every few milliseconds, and keeps all that a page was told, in that order. */
function ask(answer: (query: Query) => Answer = toAnswer, say: (answer: Answer) => string = inWords) {
  const told: string[] = [];
  const client = new QueryClient();
  const { rerender } = renderHook(
    ({ about }) => {
      const query = useQuery({ queryKey: [about], queryFn: server, retry: false, refetchInterval: 5 });
      const now = say(answer(query));
      if (told.at(-1) !== now) told.push(now);
    },
    {
      initialProps: { about: "one campaign" },
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    }
  );
  return { told, askAbout: (about: string) => rerender({ about }) };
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
    const { told } = ask();
    await attempts(3);
    expect(told).toEqual(["loading", "error"]);

    server.mockResolvedValue("Aurora");
    await waitFor(() => expect(told).toEqual(["loading", "error", "Aurora"]));
  });

  it("keeps the last answer when the server goes down later", async () => {
    const { told } = ask();
    await waitFor(() => expect(told).toEqual(["loading", "Aurora"]));
    server.mockImplementation(down);
    await attempts(3);

    expect(told).toEqual(["loading", "Aurora", "Aurora and error"]);
  });
});

describe("useAnswer", () => {
  const ofError = ({ data, error }: Answer) => data ?? error?.message ?? "nothing yet";

  // What is hidden because of an error would otherwise come back for a second with every attempt.
  it("goes on saying what went wrong while it asks again", async () => {
    server.mockImplementation(down);
    const { told } = ask(useAnswer, ofError);
    await attempts(3);
    expect(told).toEqual(["nothing yet", "503"]);

    server.mockResolvedValue("Aurora");
    await waitFor(() => expect(told).toEqual(["nothing yet", "503", "Aurora"]));
  });

  it("says nothing of the last question when it asks another one", async () => {
    server.mockImplementation(down);
    const { told, askAbout } = ask(useAnswer, ofError);
    await attempts(2);
    server.mockResolvedValue("Meridian");
    askAbout("another campaign");
    await waitFor(() => expect(told).toEqual(["nothing yet", "503", "nothing yet", "Meridian"]));
  });
});

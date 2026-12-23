import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { sortRows, SortTh, useMore } from "./table";

describe("SortTh", () => {
  const header = (props: Partial<React.ComponentProps<typeof SortTh<"amount" | "name">>>) => {
    const onSortingChange = vi.fn();
    render(
      <table>
        <thead>
          <tr>
            <SortTh column="amount" sorting={{ by: "name", descending: false }} onSortingChange={onSortingChange} {...props}>
              Column
            </SortTh>
          </tr>
        </thead>
      </table>
    );
    return onSortingChange;
  };
  const click = () => userEvent.click(screen.getByRole("button", { name: "Column" }));

  // The largest amount and the newest date are what people look for; in a list of names it is A.
  it("begins with the largest, or with A where the column holds words", async () => {
    const amounts = header({});
    await click();
    expect(amounts).toHaveBeenCalledWith({ by: "amount", descending: true });
  });

  it("begins with A where the column holds words", async () => {
    const words = header({ text: true });
    await click();
    expect(words).toHaveBeenCalledWith({ by: "amount", descending: false });
  });

  it.each([true, false])("turns round when it is the sorted one (descending: %s)", async (descending) => {
    const change = header({ sorting: { by: "amount", descending } });
    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", descending ? "descending" : "ascending");

    await click();

    expect(change).toHaveBeenCalledWith({ by: "amount", descending: !descending });
  });
});

describe("sortRows", () => {
  const rows = [
    { id: "a", amount: 9 },
    { id: "b", amount: 10 },
    { id: "c", amount: 9 },
  ];
  const ids = (sorted: typeof rows) => sorted.map((r) => r.id).join("");

  it("sorts numbers as numbers, and leaves equal rows as they were", () => {
    expect(ids(sortRows(rows, { by: "amount", descending: true }))).toBe("bac");
    expect(ids(sortRows(rows, { by: "amount", descending: false }))).toBe("acb");
  });

  it("does not touch what it was given", () => {
    sortRows(rows, { by: "amount", descending: true });

    expect(ids(rows)).toBe("abc");
  });
});

describe("useMore", () => {
  function List({ count, atLeast }: { count: number; atLeast?: boolean }) {
    const { shown, more } = useMore(Array.from({ length: count }, (_, i) => i), 5, atLeast);
    return (
      <>
        <p>{shown.length} shown</p>
        {more}
      </>
    );
  }

  it("adds as many each time, until there are no more", async () => {
    const user = userEvent.setup();
    render(<List count={12} />);
    expect(screen.getByText("Showing 5 of 12")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText("Showing 10 of 12")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show more" }));

    expect(screen.getByText("12 shown")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("does not call it the whole when the server has more", async () => {
    render(<List count={10} atLeast />);
    expect(screen.getByText("Showing 5 of 10+")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText("Older ones are not shown.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says nothing where everything fits", () => {
    render(<List count={5} />);

    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  });
});

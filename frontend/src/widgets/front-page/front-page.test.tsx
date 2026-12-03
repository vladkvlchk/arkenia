import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FrontPage } from "./front-page";

describe("FrontPage", () => {
  it("says what Arkenia is, and leads to the campaigns and to the explanation below", () => {
    render(<FrontPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Pooled angel investing, refundable until deployed."
    );
    expect(screen.getByRole("link", { name: "Explore campaigns" })).toHaveAttribute("href", "/campaigns");
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#how-it-works");
  });

  it("says plainly when the money is at risk", () => {
    render(<FrontPage />);

    expect(screen.getByText(/Deployed money is at risk, and only deployed money\./)).toBeInTheDocument();
  });
});

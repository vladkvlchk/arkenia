import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteFrame } from "./site-frame";

const at = vi.hoisted(() => ({ path: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => at.path }));

function open(path: string) {
  at.path = path;
  render(
    <SiteFrame header={<header />} footer={<footer />}>
      the page
    </SiteFrame>
  );
}

describe("SiteFrame", () => {
  it("puts the header and the footer of the app round a page", () => {
    open("/campaigns");

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("the page");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  // The landing has its own three. Twice the header, or one <main> inside of another, is what this prevents.
  it("leaves the landing as it is", () => {
    open("/");

    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });
});

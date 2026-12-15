"use client";

import { usePathname } from "next/navigation";

interface SiteFrameProps {
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}

/** The header and the footer of every page except the landing, which brings its own in (home)/layout.tsx. */
export function SiteFrame({ header, footer, children }: SiteFrameProps) {
  if (usePathname() === "/") return children;

  return (
    <>
      {header}
      <main className="flex-1">{children}</main>
      {footer}
    </>
  );
}

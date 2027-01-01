import type { Metadata } from "next";
import { pageDetails } from "@/lib/page-details";

export async function generateMetadata({ params }: { params: { address: string } }): Promise<Metadata> {
  const { name, description } = await pageDetails(params.address);
  // The layout of the campaign has used the template up, so the name of the site is not added here.
  return { title: `${name} premarket — Arkenia`, ...(description && { description }) };
}

export default function PremarketLayout({ children }: { children: React.ReactNode }) {
  return children;
}

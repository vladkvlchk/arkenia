import type { Metadata } from "next";
import { pageDetails } from "@/lib/page-details";

export async function generateMetadata({ params }: { params: { address: string } }): Promise<Metadata> {
  const { name, description } = await pageDetails(params.address);
  return { title: name, ...(description && { description }) };
}

export default function CampaignLayout({ children }: { children: React.ReactNode }) {
  return children;
}

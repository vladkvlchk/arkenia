import type { Metadata } from "next";
import { truncateAddress } from "@/shared/lib/format";
import { ProfileScreen } from "@/widgets/profile/profile-screen";

interface ProfilePageProps {
  params: { address: `0x${string}` };
}

export function generateMetadata({ params }: ProfilePageProps): Metadata {
  return { title: `Profile ${truncateAddress(params.address)}` };
}

export default function ProfilePage({ params }: ProfilePageProps) {
  return <ProfileScreen address={params.address} />;
}

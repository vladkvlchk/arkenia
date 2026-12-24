"use client";

import { useParams } from "next/navigation";
import { ProfileScreen } from "@/widgets/profile/profile-screen";

export default function ProfilePage() {
  return <ProfileScreen address={useParams().address as `0x${string}`} />;
}

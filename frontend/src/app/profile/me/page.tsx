import type { Metadata } from "next";
import { ProfileScreen } from "@/widgets/profile/profile-screen";

export const metadata: Metadata = { title: "My profile" };

export default function MyProfilePage() {
  return <ProfileScreen />;
}

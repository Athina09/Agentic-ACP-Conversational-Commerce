import type { Metadata } from "next";
import { Suspense } from "react";
import { CosmeticsRoomApp } from "@/components/fitting-room/CosmeticsRoomApp";

export const metadata: Metadata = {
  title: "Cosmetics Room · ACP",
  description: "Skin analysis, foundation, and jewelry try-on on your photo",
};

export default function CosmeticsRoomPage() {
  return (
    <Suspense fallback={null}>
      <CosmeticsRoomApp />
    </Suspense>
  );
}

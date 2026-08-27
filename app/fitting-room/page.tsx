import type { Metadata } from "next";
import { Suspense } from "react";
import { FittingRoomApp } from "@/components/fitting-room/FittingRoomApp";

export const metadata: Metadata = {
  title: "Fitting Room · ACP",
  description: "Virtual fitting room — try clothes on your photo",
};

export default function FittingRoomPage() {
  return (
    <Suspense fallback={null}>
      <FittingRoomApp />
    </Suspense>
  );
}

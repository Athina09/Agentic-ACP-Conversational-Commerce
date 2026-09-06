import type { Metadata } from "next";
import { ProductConversationApp } from "@/components/product-conversation/ProductConversationApp";

export const metadata: Metadata = {
  title: "Guided product search · ACP",
  description:
    "Answer a few quick questions and get a ranked, preference-matched shortlist from across stores.",
};

export default function AssistantPage() {
  return (
    <div className="min-h-dvh bg-background">
      <ProductConversationApp />
    </div>
  );
}

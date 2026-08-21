import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChatInput() {
  return (
    <div className="flex items-center gap-2">
      <Input
        type="text"
        placeholder="Ask for a product..."
        disabled
        aria-label="Ask for a product"
      />
      <Button type="button" disabled>
        Send
      </Button>
    </div>
  );
}

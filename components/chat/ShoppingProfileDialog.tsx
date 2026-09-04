"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { profileSummary } from "@/lib/domain/shopping/profile";
import type { ShopProfile } from "@/lib/domain/chat/store";

type ShoppingProfileDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile?: ShopProfile;
  onForget?: () => void;
};

export function ShoppingProfileDialog({
  open,
  onOpenChange,
  profile,
  onForget,
}: ShoppingProfileDialogProps) {
  const prefs = profile?.preferences;
  const facts = profileSummary(prefs);
  const purchases = profile?.purchases ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Shopping profile</DialogTitle>
          <DialogDescription>
            Ava remembers brands, sizes, colours, styles, budget, and dislikes across chats, and learns from what you buy.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-4 overflow-y-auto text-sm">
          {facts.length > 0 ? (
            <ul className="space-y-1 text-foreground">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">
              Shop in English, Hinglish, or Tanglish — likes and skips will show up here.
            </p>
          )}
          {profile?.lastOrder ? (
            <p className="text-muted-foreground">Last order: {profile.lastOrder}</p>
          ) : null}
          {purchases.length > 0 ? (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Purchases</p>
              <ul className="space-y-1 text-foreground">
                {purchases.slice(0, 8).map((row) => (
                  <li key={`${row.id}-${row.at}`}>
                    {row.name} · ₹{row.price}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          {onForget ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onForget();
                onOpenChange(false);
              }}
            >
              Forget saved likes
            </Button>
          ) : null}
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { CheckoutConfirm } from "@/components/checkout/CheckoutConfirm";
import type { ChatCommerce } from "@/components/chat/commerce";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import { BundleCard } from "@/components/bundle/BundleCard";
import { ReturnCard } from "@/components/returns/ReturnCard";
import type { BundleResult } from "@/lib/agent/compose-bundle";
import type { ReturnRequest } from "@/lib/returns/types";
import { Skeleton } from "@/components/ui/skeleton";
import { shoppableCandidates } from "@/lib/domain/shopping/shoppable";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import { shortProductTitle } from "@/lib/domain/product-title";

export function liveCandidates(candidates?: Candidate[]) {
  return shoppableCandidates(candidates ?? []);
}

export function shortenReply(reply: string | undefined, shop: Candidate[]) {
  if (!reply) return reply;
  let text = reply;
  for (const row of shop) {
    const full = row.product.name;
    if (full.length > 36 && text.includes(full)) {
      text = text.split(full).join(shortProductTitle(full));
    }
  }
  return text;
}

export function AssistantShopTurn({
  reply,
  shop,
  bundle,
  returnRequest,
  followUps,
  commerce,
  onSuggest,
}: {
  reply?: string;
  shop: Candidate[];
  bundle?: BundleResult;
  returnRequest?: ReturnRequest;
  followUps?: string[];
  commerce: ChatCommerce;
  onSuggest?: (utterance: string) => void;
}) {
  const {
    selectedProduct,
    comparedProductIds,
    checkoutSession,
    isCheckoutLoading,
    paymentRequested,
    onPaymentPromptHandled,
    onChooseProduct,
    onDeselectProduct,
    onUpdateVariant,
    onUpdateQuantity,
    onStartCheckout,
    onConfirmCheckout,
    onCancelCheckout,
    onToggleCompare,
    onSeeDetail,
    onStartBundleCheckout,
  } = commerce;

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-3">
        <p className="whitespace-pre-wrap text-base leading-7 text-foreground">
          {shortenReply(reply, shop)}
        </p>

        {/* Render Active Checkout Session if active for bundle/item */}
        {checkoutSession ? (
          <div className="max-w-md">
            <CheckoutConfirm
              session={checkoutSession}
              paymentRequested={paymentRequested}
              onPaymentPromptHandled={onPaymentPromptHandled}
              onConfirm={onConfirmCheckout}
              onCancel={onCancelCheckout}
              onUpdateSession={commerce.onUpdateCheckoutSession}
              isSubmitting={isCheckoutLoading}
            />
          </div>
        ) : null}

        {returnRequest ? (
          <ReturnCard request={returnRequest} />
        ) : bundle ? (
          <BundleCard
            bundle={bundle}
            onCheckoutBundle={(products) => onStartBundleCheckout?.(products)}
            isCheckoutLoading={isCheckoutLoading}
          />
        ) : shop.length > 0 ? (


          <>
            <ProductCarousel>
              {shop.map((candidate) => {
                const isChosen = selectedProduct?.productId === candidate.product.id;
                const isCompared = comparedProductIds.includes(candidate.product.id);
                const isCardInCheckout = isChosen && (Boolean(checkoutSession) || isCheckoutLoading);

                return (
                  <div
                    key={candidate.product.id}
                    className={`${
                      isCardInCheckout && checkoutSession
                        ? "w-[340px] sm:w-[380px]"
                        : "w-[256px]"
                    } snap-start shrink-0 space-y-1.5 transition-all duration-300`}
                  >
                    {isCardInCheckout && checkoutSession ? (
                      <CheckoutConfirm
                        session={checkoutSession}
                        paymentRequested={paymentRequested}
                        onPaymentPromptHandled={onPaymentPromptHandled}
                        product={{
                          id: candidate.product.id,
                          name: candidate.product.name,
                          price: candidate.product.price,
                          imageUrl: candidate.product.image_url,
                          category: candidate.product.category,
                        }}
                        selectedVariant={
                          selectedProduct?.selectedVariants &&
                          Object.keys(selectedProduct.selectedVariants).length > 0
                            ? Object.entries(selectedProduct.selectedVariants)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(", ")
                            : undefined
                        }
                        merchantName={candidate.product.merchant || "ACP Partner Merchant"}
                        deliveryEstimate={
                          candidate.product.eta
                            ? `Get it in ${candidate.product.eta.replace(/^in\s+/i, "")}`
                            : undefined
                        }
                        onConfirm={onConfirmCheckout}
                        onCancel={onCancelCheckout}
                        onUpdateSession={commerce.onUpdateCheckoutSession}
                        isSubmitting={isCheckoutLoading}
                      />
                    ) : isCardInCheckout && isCheckoutLoading ? (
                      <div className="flex h-[320px] flex-col items-center justify-center space-y-3 rounded-xl border bg-card p-4">
                        <Skeleton className="h-6 w-3/4" />
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-24 w-full" />
                        <p className="mt-2 animate-pulse text-xs font-semibold text-primary">
                          Creating Checkout Session...
                        </p>
                      </div>
                    ) : (
                      <ProductCard
                        product={candidate.product}
                        isChosen={isChosen}
                        isCompared={isCompared}
                        suitsYou={candidate.suitsYou}
                        blurb={candidate.suitWhy || candidate.reasoning}
                        selectedVariants={isChosen ? selectedProduct.selectedVariants : undefined}
                        quantity={isChosen ? selectedProduct.quantity : 1}
                        onChoose={() => onChooseProduct?.(candidate.product)}
                        onDeselect={onDeselectProduct}
                        onSeeDetail={() => onSeeDetail?.(candidate.product)}
                        onToggleCompare={() => onToggleCompare?.(candidate.product)}
                        onUpdateVariant={onUpdateVariant}
                        onUpdateQuantity={onUpdateQuantity}
                        onStartCheckout={onStartCheckout}
                      />
                    )}
                  </div>
                );
              })}
            </ProductCarousel>

            <div className="max-w-xl space-y-2 pt-1">
              <p className="text-sm font-semibold text-foreground">My ranking</p>
              <ol className="space-y-1.5">
                {shop.slice(0, Math.max(shop.length, 3)).map((candidate, index) => (
                  <li key={candidate.product.id}>
                    <button
                      type="button"
                      className="group flex w-full items-start gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-[#f4f4f4]"
                      onClick={() => onSeeDetail?.(candidate.product)}
                    >
                      <span className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                        {index + 1}.
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="text-sm font-medium text-foreground group-hover:underline">
                          {shortProductTitle(candidate.product.name)}
                          {candidate.suitsYou ? " — safest overall" : ""}
                        </span>
                        {(candidate.suitWhy || candidate.reasoning) && (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {candidate.suitWhy || candidate.reasoning}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : null}
        {followUps && followUps.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {followUps.map((followUp) => (
              <button
                key={followUp}
                type="button"
                className="rounded-full border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs text-foreground hover:bg-[#f4f4f4]"
                onClick={() => onSuggest?.(followUp)}
              >
                {followUp}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

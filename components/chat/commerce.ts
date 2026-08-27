"use client";

import type { Product, SelectedProduct } from "@/lib/domain/product";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";

export type ChatCommerce = {
  selectedProduct: SelectedProduct | null;
  comparedProductIds: string[];
  checkoutSession: UcpCheckoutSession | null;
  isCheckoutLoading: boolean;
  paymentRequested?: boolean;
  onPaymentPromptHandled?: () => void;
  onChooseProduct?: (product: Product) => void;
  onDeselectProduct?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onStartCheckout?: () => void;
  onConfirmCheckout?: (payment?: RazorpayPaymentProof) => void;
  onCancelCheckout?: () => void;
  onUpdateCheckoutSession?: (session: UcpCheckoutSession) => void;
  onToggleCompare?: (product: Product) => void;
  onSeeDetail?: (product: Product) => void;
  onStartBundleCheckout?: (products: Product[]) => void;
};


"use client";

import type { SelectedProduct } from "@/components/product/types";
import type { Product } from "@/lib/catalog";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";

export type ChatCommerce = {
  selectedProduct: SelectedProduct | null;
  comparedProductIds: string[];
  checkoutSession: UcpCheckoutSession | null;
  isCheckoutLoading: boolean;
  onChooseProduct?: (product: Product) => void;
  onDeselectProduct?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onStartCheckout?: () => void;
  onConfirmCheckout?: (payment?: RazorpayPaymentProof) => void;
  onCancelCheckout?: () => void;
  onToggleCompare?: (product: Product) => void;
  onSeeDetail?: (product: Product) => void;
};

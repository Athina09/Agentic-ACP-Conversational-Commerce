import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import type { UcpLineItem, UcpLineItemInput, UcpMessage } from "@/lib/domain/checkout/types";

export function rupeesToMinor(rupees: number) {
  return Math.round(rupees * 100);
}

export function newCheckoutId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function buildLineItems(inputs: UcpLineItemInput[]): {
  lineItems: UcpLineItem[];
  messages: UcpMessage[];
} {
  const lineItems: UcpLineItem[] = [];
  const messages: UcpMessage[] = [];

  inputs.forEach((input, index) => {
    const productId = input?.item?.id;
    const quantity = Number(input?.quantity);

    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
      messages.push({
        type: "error",
        code: "invalid",
        path: `$.line_items[${index}]`,
        content: "Each line item needs item.id and a quantity of 1 or more.",
        severity: "recoverable",
      });
      return;
    }

    const product = getProductById(productId);
    if (!product) {
      messages.push({
        type: "error",
        code: "not_found",
        path: `$.line_items[${index}].item.id`,
        content: `Unknown product '${productId}'.`,
        severity: "recoverable",
      });
      return;
    }

    if (product.stock <= 0) {
      messages.push({
        type: "error",
        code: "out_of_stock",
        path: `$.line_items[${index}]`,
        content: `${product.name} is out of stock.`,
        severity: "recoverable",
      });
      return;
    }

    if (quantity > product.stock) {
      messages.push({
        type: "error",
        code: "insufficient_stock",
        path: `$.line_items[${index}].quantity`,
        content: `Only ${product.stock} of ${product.name} available.`,
        severity: "recoverable",
      });
      return;
    }

    const unit = rupeesToMinor(product.price);
    const subtotal = unit * quantity;
    lineItems.push({
      id: input.id || newCheckoutId("li"),
      item: {
        id: product.id,
        title: product.name,
        price: unit,
        image_url: product.image_url,
      },
      quantity,
      totals: [
        { type: "subtotal", amount: subtotal },
        { type: "total", amount: subtotal },
      ],
    });
  });

  return { lineItems, messages };
}

export type FittingProduct = {
  id: string;
  name: string;
  price: string;
  /** Numeric INR amount when loaded from Quick Commerce. */
  priceValue?: number;
  category: string;
  image: string;
  merchant?: string;
  deeplink?: string;
};

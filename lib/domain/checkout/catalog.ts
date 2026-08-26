export type UcpCatalogSearchRequest = {
  query?: string;
  context?: {
    currency?: string;
    country?: string;
  };
  filters?: {
    categories?: string[];
    price?: { min?: number; max?: number };
  };
  pagination?: {
    cursor?: string;
    limit?: number;
  };
};

export type UcpCatalogProduct = {
  id: string;
  title: string;
  description: string;
  price: { amount: number; currency: string };
  mrp: { amount: number; currency: string };
  image_url: string;
  available: boolean;
  stock: number;
  category: string;
  rating: number;
  review_count: number;
  cod: boolean;
  ships_from: string;
  merchant?: string;
  source?: string;
};

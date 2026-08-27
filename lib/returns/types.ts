export type ReturnType = "return" | "exchange";
export type ReturnStatus = "requested" | "approved" | "rejected" | "completed";

export interface ExchangeDetails {
  desiredSize?: string;
  desiredColor?: string;
  desiredVariant?: string;
  replacementProductId?: string;
  replacementTitle?: string;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  itemId: string;
  itemTitle: string;
  itemImageUrl?: string;
  price: number; // In Rupees
  quantity: number;
  reason: string;
  type: ReturnType;
  exchangeDetails?: ExchangeDetails;
  status: ReturnStatus;
  createdAt: number;
  refundAmount?: number; // In Rupees
  rejectionReason?: string;
  instructions?: string;
}

export interface ReturnEligibility {
  eligible: boolean;
  reason?: string;
  returnWindowDays?: number;
}

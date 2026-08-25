export { completeChat } from "@/lib/infrastructure/llm/client";
export { apiKeyFromRequest, hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
export {
  getProductById,
  getProducts,
  rememberProducts,
} from "@/lib/infrastructure/persistence/catalog";
export { searchQuickCommerceCatalog } from "@/lib/infrastructure/merchants/quickcommerce";

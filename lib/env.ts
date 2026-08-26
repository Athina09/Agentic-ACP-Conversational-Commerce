export function validateEnv() {
  const warnings: string[] = [];
  const hasLlmKey = Boolean(
    process.env.GEMINI_API_KEY || process.env.XAI_API_KEY || process.env.OPENAI_API_KEY
  );
  if (!hasLlmKey) {
    warnings.push("No LLM API key configured. Chat will use heuristic fallbacks only.");
  }

  const razorpay = process.env.RAZORPAY_KEY_ID;
  if (razorpay && !razorpay.startsWith("rzp_test_")) {
    throw new Error("RAZORPAY_KEY_ID must be a rzp_test_ key in this environment.");
  }

  for (const warning of warnings) {
    console.warn(warning);
  }
}

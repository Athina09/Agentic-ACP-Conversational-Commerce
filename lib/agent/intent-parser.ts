export interface ConstraintSet {
  category?: string;
  maxPrice?: number;
  occasion?: string;
  useCase?: string;
  maxDeliveryDays?: number;
  compatibility?: string[];
  rawUtterance: string;
}

/**
 * Extracts a structured constraint set from a buyer's natural language message.
 * Supports zero-dependency heuristic intent parsing and optional LLM integration
 * when OPENAI_API_KEY is present.
 */
export async function parseIntent(utterance: string): Promise<ConstraintSet> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (apiKey && apiKey.trim().length > 0) {
    try {
      const llmConstraint = await parseIntentWithLLM(utterance, apiKey);
      if (llmConstraint) {
        return llmConstraint;
      }
    } catch (err) {
      console.warn("LLM intent parsing failed, falling back to heuristic parser:", err);
    }
  }

  return parseIntentHeuristic(utterance);
}

/**
 * Rule/heuristic-based intent parser operating with zero external dependencies.
 */
export function parseIntentHeuristic(utterance: string): ConstraintSet {
  const text = utterance.toLowerCase();
  const constraints: ConstraintSet = {
    rawUtterance: utterance,
  };

  // 1. Extract budget / maxPrice
  // Handle formats like: under 2000, under rs 2000, under ₹2000, below 3000, less than 1500, 2k, budget of 2500
  const kBudgetMatch = text.match(/(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*k\b/i);
  if (kBudgetMatch) {
    constraints.maxPrice = parseFloat(kBudgetMatch[1]) * 1000;
  } else {
    const budgetMatch =
      text.match(/(?:under|below|less than|max|budget of|within|around)\s*(?:rs\.?|₹)?\s*(\d+[\d,]*)\b/i) ||
      text.match(/(?:rs\.?|₹)\s*(\d+[\d,]*)\s*(?:max|budget|under|or less)?\b/i);
    if (budgetMatch) {
      const val = parseInt(budgetMatch[1].replace(/,/g, ""), 10);
      if (!isNaN(val) && val > 0) {
        constraints.maxPrice = val;
      }
    }
  }

  // 2. Extract Category
  if (/(milk|atta|dal|rice|grocery|groceries|bread|egg|curd|paneer|oil)/i.test(text)) {
    constraints.category = "grocery";
  } else if (/(kurta|saree|sari|lehenga|sherwani|ethnic|dupatta)/i.test(text)) {
    constraints.category = "ethnic";
  } else if (/(jhumka|earring|jewellery|jewelry|necklace)/i.test(text)) {
    constraints.category = "jewellery";
  } else if (
    /(shoe|footwear|boot|oxford|derby|sneaker|loafer|flip-flop|flipflop|hiker|slipper|chappal|kolhapuri|mojari|sandal|bellies|belly)/i.test(
      text
    )
  ) {
    constraints.category = "footwear";
  } else if (/(jacket|blazer|hoodie|outerwear|coat|poncho)/i.test(text)) {
    constraints.category = "outerwear";
  } else if (/(watch|sock|daypack|backpack|tie|umbrella|accessory|accessories)/i.test(text)) {
    constraints.category = "accessories";
  } else if (/(tee|t-shirt|shirt|pant|chino|trouser|clothing|apparel|formals)/i.test(text)) {
    constraints.category = "clothing";
  }

  // 3. Extract Occasion
  if (/(interview|job interview|panel|placement)/i.test(text)) {
    constraints.occasion = "interview";
  } else if (/(diwali|deepavali|festive|navratri|eid|puja|pooja|durga)/i.test(text)) {
    constraints.occasion = "festive";
  } else if (/(trek|trekking|hike|hiking|trail)/i.test(text)) {
    constraints.occasion = "trek";
  } else if (/(rain|rainy|monsoon|shower|downpour)/i.test(text)) {
    constraints.occasion = "monsoon";
  } else if (/(office|work|desk|corporate)/i.test(text)) {
    constraints.occasion = "office";
  } else if (/(formal|formals|black-tie|black tie)/i.test(text)) {
    constraints.occasion = "formal";
  } else if (/(college|campus|hostel)/i.test(text)) {
    constraints.occasion = "college";
  } else if (/(beach|pool)/i.test(text)) {
    constraints.occasion = "beach";
  } else if (/(wedding|sangeet|reception)/i.test(text)) {
    constraints.occasion = "wedding";
  } else if (/(casual|weekend)/i.test(text)) {
    constraints.occasion = "casual";
  } else if (/(outdoor)/i.test(text)) {
    constraints.occasion = "outdoor";
  }

  // 4. Extract Use Case
  if (constraints.occasion && constraints.category) {
    constraints.useCase = `${constraints.occasion} ${constraints.category}`;
  } else if (constraints.occasion) {
    constraints.useCase = `${constraints.occasion} use`;
  } else if (/(protect|rain|commute|travel|walk|run|hike|climb)/i.test(text)) {
    const match = text.match(/(?:for|to)\s+([a-z0-9\s]+?)(?:under|below|with|fast|urgently|$)/i);
    constraints.useCase = match ? match[1].trim() : "general merchandise";
  }

  // 5. Extract Timing / Urgency (maxDeliveryDays)
  if (/\b(aaj|same day)\b/i.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (/\b(kal tak|kal|tomorrow|next[- ]day)\b/i.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (/(urgent|asap|fast|quick|express|immediately|soon)/i.test(text)) {
    const daysMatch = text.match(/(?:within|in|under)\s*(\d+)\s*day/i);
    if (daysMatch) {
      constraints.maxDeliveryDays = parseInt(daysMatch[1], 10);
    } else {
      constraints.maxDeliveryDays = 3;
    }
  }

  // 6. Extract Compatibility / Feature Requirements
  const compatibilities: string[] = [];
  const featureKeywords = [
    "waterproof",
    "water-resistant",
    "water resistant",
    "packable",
    "lightweight",
    "breathable",
    "leather",
    "quick-dry",
    "quick dry",
    "fleece",
    "stretch",
    "windproof",
    "cap-toe",
    "cap toe",
    "merino",
  ];
  for (const kw of featureKeywords) {
    if (text.includes(kw)) {
      compatibilities.push(kw.replace(/\s+/g, "-"));
    }
  }
  if (compatibilities.length > 0) {
    constraints.compatibility = Array.from(new Set(compatibilities));
  }

  return constraints;
}

async function parseIntentWithLLM(utterance: string, apiKey: string): Promise<ConstraintSet | null> {
  const prompt = `Extract buyer constraints from the following user query for an Indian e-commerce catalogue (INR, GST-inclusive).
Catalogue categories: ["footwear", "outerwear", "accessories", "clothing", "ethnic", "jewellery"].
Catalogue occasions: ["rainy season", "monsoon", "trek", "outdoor", "travel", "office", "interview", "formal", "casual", "beach", "summer", "winter", "weekend", "wedding", "festive", "diwali", "puja", "navratri", "college"].

User query: "${utterance}"

Return ONLY a JSON object with these fields:
- category: (string or null)
- maxPrice: (number or null)
- occasion: (string or null)
- useCase: (string or null)
- maxDeliveryDays: (number or null)
- compatibility: (array of strings or null)
- rawUtterance: "${utterance}"
`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-3.5-turbo",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      response_format: { type: "json_object" },
    }),
  });

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) return null;

  const parsed = JSON.parse(content);
  return {
    category: parsed.category || undefined,
    maxPrice: typeof parsed.maxPrice === "number" ? parsed.maxPrice : undefined,
    occasion: parsed.occasion || undefined,
    useCase: parsed.useCase || undefined,
    maxDeliveryDays: typeof parsed.maxDeliveryDays === "number" ? parsed.maxDeliveryDays : undefined,
    compatibility: Array.isArray(parsed.compatibility) ? parsed.compatibility : undefined,
    rawUtterance: utterance,
  };
}

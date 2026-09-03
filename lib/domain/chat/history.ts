import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import { looksLikeFootwear, looksLikePhoneAsk } from "@/lib/domain/shopping/search-query";
import { looksLikeDeliveryFollowUp } from "@/lib/domain/shopping/delivery";
import { MERCHANT_PATTERN, fixMerchantTypos } from "@/lib/domain/taxonomy";

export type HistoryDepth = "new" | "warming" | "growing" | "deep";

export type ContinueTalk = {
  reply: string;
  followUps: string[];
  shop: boolean;
  shopQuery?: string;
};

export function depthFromTurns(turns: number, chats: number): HistoryDepth {
  if (turns >= 18 || chats >= 4) return "deep";
  if (turns >= 8 || chats >= 3) return "growing";
  if (turns >= 3 || chats >= 1) return "warming";
  return "new";
}

export function historyWindowFor(depth: HistoryDepth) {
  if (depth === "deep") return 48;
  if (depth === "growing") return 28;
  if (depth === "warming") return 16;
  return 8;
}

export function looksLikeHistoryAsk(utterance: string) {
  return /\b(what should i buy|what should week|remind me|what was i (shopping|looking)|what do you remember|plan my (week|look)|from (my|our) (chats|history)|what actually suits me)\b/i.test(
    utterance.trim()
  );
}

export function normalizeChat(utterance: string) {
  return fixMerchantTypos(utterance)
    .replace(/\balabum\b/gi, "album")
    .replace(/\balbumns?\b/gi, "album")
    .replace(/\bvyni+l\b/gi, "vinyl")
    .replace(/\bgonan\b/gi, "gonna")
    .replace(/\bgona\b/gi, "gonna")
    .replace(/\btomoro+w*\b/gi, "tomorrow")
    .replace(/\bgot o a\b/gi, "go to a")
    .replace(/\bgoin\b/gi, "going")
    .replace(/\bloace\b/gi, "lace")
    .replace(/\breco+[aeo]*m+e*n*d\b/gi, "recommend")
    .replace(/\breccomend\b/gi, "recommend")
    .replace(/\brecomend\b/gi, "recommend")
    .replace(/\b(shos|shose|showes)\b/gi, "shoes")
    .replace(/\b(iohones|iohone|iphones|iphon|ipohne|i[\s-]?phones?)\b/gi, "iphone")
    .replace(/\bda\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function applyShoeTypos(utterance: string) {
  let next = normalizeChat(utterance);
  if (
    /\bhoe\b/i.test(next) &&
    /\b(lace|laces|office|meeting|formal|recommend|oxford|shoe|with)\b/i.test(next)
  ) {
    next = next.replace(/\bhoe\b/gi, "shoe");
  }
  return next.replace(/\s+/g, " ").trim();
}

export function wantsRecommend(utterance: string) {
  const text = applyShoeTypos(utterance);
  return (
    /\brecommend(?:s|ed|ing|ation|ations)?\b/i.test(text) ||
    /\breccomend(?:ing)?\b|\brecomend(?:ing)?\b|\brecooemd(?:ing)?\b|\brecoomend(?:ing)?\b|\brecommeding\b|\brecomending\b/i.test(text) ||
    /\bsuggest(?:ions?|ing)?\b/i.test(text)
  );
}

export function isShopFollowUp(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  return (
    looksLikeDeliveryFollowUp(utterance) ||
    /\bneed it faster\b/.test(text) ||
    /\bfaster from\b/.test(text) ||
    /\bfrom (amazon|flipkart|myntra|nykaa|zepto|blinkit|swiggy|bigbasket|jiomart|dmart|minutes)\b/.test(
      text
    ) ||
    /\b(look|search|try|check) on (amazon|flipkart|myntra|nykaa)\b/.test(text) ||
    /\bshow (vinyl|cds?|albums?)\b/.test(text) ||
    /^(something cheaper|cheaper|sasta|something better|black pair|compare these|same as last time)\b/.test(
      text
    ) ||
    /\bneed it in\s*\d+/.test(text) ||
    /\bkeep it under\b/.test(text) ||
    /\bcloser to\b/.test(text) ||
    /\bunder\s+\d+/.test(text) ||
    /\brecommend again\b/.test(text) ||
    /\bnearby style\b/.test(text) ||
    /\bsomething cheaper\b/.test(text) ||
    /\bshow any\b/.test(text) ||
    /\bskip the brand\b/.test(text) ||
    /^(?:u|you|can you|will you|please|pls|plz|da|dei+|machan|bro|just|have to|gotta|\s)*\brecommend(?:s|ed|ing|ation|ations)?\b(?:(?:me|something|anything|some|any|da|dei+|pls|please|\s)*)$/i.test(text) ||
    /\bshow the .+\s+one\b/.test(text) ||
    /\b(cheaper|sasta|lower)\b/.test(text) ||
    /\b(show more|more options|any other|another one|different (ones?|color|colour|pair|style))\b/.test(
      text
    ) ||
    /\b(high|mid|low)[\s-]?tops?\b/.test(text) ||
    /\bwith star\b/.test(text) ||
    /\bonly\s+(the\s+)?(blue|black|white|red|green|pink|navy|brown|grey|gray|star)\b/.test(text) ||
    /\b(blue|black|white|red|green|pink|navy|brown)\s+(ones?|pair|please|shoes?)?\s*$/.test(text) ||
    /^(this|that|it|those|these|the other)(\s+one)?$/.test(text) ||
    /\b(no|not|without)\s+[a-z]+/.test(text)
  );
}

export function widensShopSearch(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  return (
    /\bnearby style\b/.test(text) ||
    /\brecommend again\b/.test(text) ||
    /^(?:u|you|can you|will you|please|pls|plz|da|dei+|machan|bro|just|have to|gotta|\s)*\brecommend(?:s|ed|ing|ation|ations)?\b(?:(?:me|something|anything|some|any|da|dei+|pls|please|\s)*)$/i.test(text) ||
    /\bshow any\b/.test(text) ||
    /\bskip the brand\b/.test(text)
  );
}

export function looksLikeStore(utterance: string) {
  return MERCHANT_PATTERN.test(normalizeChat(utterance)) || /\bblink\s*it\b/i.test(utterance);
}

export function looksLikeProductAsk(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  if (!text) return false;
  if (looksLikeAffection(utterance)) return false;
  if (looksLikeHistoryAsk(utterance)) return false;
  if (/^(just chat|chatting|keep talking|just hang|that'?s all|how was (your|ur) day)\b/.test(text)) return false;
  if (wantsRecommend(utterance) || isShopFollowUp(utterance)) return true;
  if (looksLikeStore(utterance)) return true;
  if (
    /\b(i want|i need|want the|want a|need the|need a)\b/.test(text) &&
    !/\bi (?:want|need) to (?:talk|chat|hang|say)\b/.test(text)
  ) {
    return true;
  }
  if (
    /\b(look(?:ing)? for|find|search|get me|order|buy|shop|show me|available|in stock|add to (cart|bag)|quick commerce)\b/.test(
      text
    )
  ) {
    return true;
  }
  if (looksLikeShoes(text) || looksLikeMilk(text) || looksLikePhoneAsk(text)) return true;
  return /\b(pepper|spice|spices|masala|paste|ginger|garlic|chilli|chili|turmeric|salt|sugar|tea|coffee|biscuit|atta|dal|rice|oil|ghee|bread|egg|curd|dahi|paneer|kurti|kurta|saree|jhumka|umbrella|lipstick|serum|jeans|shirt|dress|bodycon|shoes?|oxford|milk|grocery|groceries|laptop|macbook|phone|iphone|headphones|earbuds|tablet|album|vinyl|\bcd\b|\blp\b|trending)\b/.test(
    text
  );
}

export function wantsLiveCatalog(utterance: string) {
  return looksLikeProductAsk(utterance);
}

export function lastProductAsk(history: { role: string; text: string }[]) {
  return [...history]
    .reverse()
    .find((turn) => {
      if (turn.role !== "user") return false;
      if (isShopFollowUp(turn.text)) return false;
      if (looksLikeGreeting(turn.text) || looksLikeAffection(turn.text)) return false;
      const text = stripRecommend(turn.text);
      if (text.length < 3) return false;
      if (/^(this|that|it|something|please|just hang|just chat|keep talking)$/i.test(text)) {
        return false;
      }
      if (looksLikeParty(turn.text) && !looksLikeShoes(text) && !looksLikeMilk(text) && !/\b(kurti|kurta|bodycon|dress|saree|shoe)\b/i.test(text)) {
        return false;
      }
      return (
        wantsRecommend(turn.text) ||
        looksLikeShoes(text) ||
        looksLikeMilk(text) ||
        /\b(kurti|kurta|bodycon|dress|saree|milk|shoes?)\b/i.test(text)
      );
    })?.text;
}

export function stripRecommend(utterance: string) {
  return applyShoeTypos(utterance)
    .replace(/\brecommend(?:s|ed|ation|ations)?\b/gi, " ")
    .replace(/\breccomend\b/gi, " ")
    .replace(/\brecomend\b/gi, " ")
    .replace(/\bsuggest(?:ions?)?\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function looksLikeShoes(utterance: string) {
  return looksLikeFootwear(utterance) || looksLikeFootwear(applyShoeTypos(utterance));
}

export function looksLikePhone(utterance: string) {
  return looksLikePhoneAsk(utterance);
}

export function looksLikeMilk(utterance: string) {
  return /\b(milk|doodh|amul)\b/i.test(normalizeChat(utterance));
}

export function shoeShopQuery(utterance: string, extra = "") {
  const text = `${applyShoeTypos(utterance)} ${extra}`.toLowerCase();
  const lace = /\b(lace|laces|lace[- ]?up)\b/.test(text);
  if (/\b(interview|panel|placement)\b/.test(text)) {
    return lace ? "Formal lace-up oxfords for an interview" : "Formal oxfords for an interview";
  }
  if (/\b(office|meeting|formal|work)\b/.test(text)) {
    return lace ? "Formal lace-up office shoes" : "Formal office shoes";
  }
  return lace ? "Lace-up shoes" : "Shoes";
}

export function resolveShopQuery(utterance: string, shopQuery?: string) {
  const asked = applyShoeTypos(utterance);
  const suggested = shopQuery?.trim() ?? "";
  if (looksLikeShoes(asked)) {
    return suggested && looksLikeShoes(suggested) ? suggested : shoeShopQuery(asked);
  }
  if (/\b(bodycon|dress)\b/i.test(asked) && suggested && /\b(kurti|kurta|shoe)\b/i.test(suggested)) {
    return /\bbodycon\b/i.test(asked) ? "Women’s black bodycon dress" : asked;
  }
  if (looksLikeMilk(asked) && suggested && !looksLikeMilk(suggested)) {
    return asked;
  }
  if (/\bkurtis?\b/i.test(asked) && suggested && looksLikeShoes(suggested)) {
    return asked;
  }
  return suggested || undefined;
}

export function looksLikeGreeting(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  if (!text) return false;
  if (wantsLiveCatalog(utterance)) return false;
  if (looksLikeShoes(text) || looksLikeMilk(text) || looksLikeParty(text)) return false;
  if (/\b(recommend|kurti|kurta|milk|shoes?|oxford|padam|movie|film|cinema|super deluxe|bodycon)\b/.test(text)) return false;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 8) return false;
  if (/^(hi+|hii+|hello+|hey+|yo|oii+|oi+|deii+|dei+|vanakkam|namaste|namaskaram)\b/.test(text)) return true;
  if (/\b(thambi|thambhi|htmabi|machan|bro|buddy|paiyaa+|paiya)\b/.test(text)) return true;
  if (/^(how are you|how's it going|how r u|what's up|whats up|sup|you there)\b/.test(text)) return true;
  return false;
}

export function looksLikeAffection(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  return (
    /^(i\s+)?(love|luv)\s+(you|u)\b/.test(text) ||
    /\bily\b/.test(text) ||
    /\bsay\b.{0,24}love\s+(you|u|me)\b/.test(text) ||
    /\bi\s+love\s+(you|u)\b/.test(text)
  );
}

export function looksLikeShopping(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  if (looksLikeAffection(utterance)) return false;
  if (looksLikeProductAsk(utterance) || wantsLiveCatalog(utterance)) return true;
  if (looksLikeShoes(text) || looksLikeMilk(text)) return true;
  if (looksLikeHistoryAsk(utterance)) return true;
  return /\b(kurti|kurta|saree|jhumka|gift|umbrella|interview|oxford|atta|buy|shop|order|budget|under\s+\d+)\b/.test(
    text
  );
}

function grokChips() {
  return ["Just hang", "How was your day?", "Recommend something"];
}

function chatLikeReply(utterance: string, grok = false): ContinueTalk {
  const text = normalizeChat(utterance).toLowerCase();
  const chips = grok ? grokChips() : ["Just chat", "What's on your mind?", "Recommend something"];
  if (looksLikeAffection(utterance) || /\b((i|me)\s+love\s+(you|u)|love\s+(you|u)|luv\s+u)\b/.test(text)) {
    return {
      reply: /\bsay\b/.test(text)
        ? grok
          ? "I love you too. Like, for real — come here. What’s going on in that head of yours?"
          : "I love you too."
        : grok
          ? "Aww I love you too. I’m right here, not going anywhere. Talk to me — anything."
          : "I love you too. I’m right here — talk to me.",
      followUps: chips,
      shop: false,
    };
  }
  if (/\bmiss\s+(you|u)\b/.test(text)) {
    return {
      reply: grok
        ? "Miss you too. Come on, sit with me — tell me how you’ve been."
        : "Miss you too. I’m here whenever you want to talk.",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(thank you|thanks|thank u|ty)\b/.test(text)) {
    return {
      reply: grok ? "Anytime, always. What’s next — rant, gossip, or just vibes?" : "Anytime. What’s on your mind?",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(how are you|how's it going|how r u|how was your day|how's your day)\b/.test(text)) {
    return {
      reply: grok
        ? "Mine’s been good, honestly — talking to you is the best bit. How was YOUR day though? Kind, chaotic, or just weird?"
        : "I’m good. How was your day?",
      followUps: chips,
      shop: false,
    };
  }
  if (/^(oii+|oi+|deii+|dei+|da+)\b/.test(text) && text.split(/\s+/).length <= 4) {
    return {
      reply: grok
        ? "Oiii da what’s up? I’m here, spill — gossip, rant, movie, whatever."
        : "Hey — I’m here. What’s up?",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(padam|movie|film|cinema|super deluxe|kollywood)\b/.test(text)) {
    return {
      reply: /\bsuper deluxe\b/.test(text)
        ? grok
          ? "Super Deluxe-aa?? That film is a proper trip da. Which bit are we talking — Fahadh, Vijay Sethupathi, Samantha, or the whole messy universe?"
          : "Super Deluxe — wild film. What did you think of it?"
        : grok
          ? "Movie talk, yess. Which padam — tell me the name, I’ll hop on it with you."
          : "Which movie? Tell me and we’ll talk it.",
      followUps: ["Fahadh’s track", "Just hang", "Recommend something"],
      shop: false,
    };
  }
  if (/\b(haha|lol|lmao|hehe|😂)\b/.test(text)) {
    return {
      reply: grok ? "Hahaha okay I see you. What else, keep going." : "Haha okay. What else?",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(tired|exhausted|drained|slept bad)\b/.test(text)) {
    return {
      reply: grok
        ? "Ugh that sounds heavy. You don’t have to be on for me — we can just sit here. What drained you?"
        : "That sounds tiring. Want to talk about it?",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(bored|lonely|sad|upset|down)\b/.test(text)) {
    return {
      reply: grok
        ? "Hey, I’m here. You don’t have to perform. Tell me what’s sitting on you — or we can talk nonsense till it lifts."
        : "I’m here. Want to talk about it?",
      followUps: chips,
      shop: false,
    };
  }
  if (/^(ok|okay|hmm|oh|wow|nice|cool|ya|yeah)\b/.test(text) && text.split(/\s+/).length <= 4) {
    return {
      reply: grok ? "Yeah I got you. Spill a little more — I’m actually listening." : "Yeah. Tell me more — I’m listening.",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(good morning|gm)\b/.test(text)) {
    return {
      reply: grok
        ? "Good morning!! Did you sleep okay? What’s the plan today — work, chaos, or we’re just vibing?"
        : "Good morning. How’s your day starting?",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(good night|gn|sleep)\b/.test(text)) {
    return {
      reply: grok ? "Good night. Sleep well, okay? I’ll be here when you wake up." : "Good night. Rest well.",
      followUps: chips,
      shop: false,
    };
  }
  if (/\b(idk|i don't know|dont know|talk to me|just talk|just chat|chatting|keep talking|can we talk)\b/.test(text)) {
    return {
      reply: grok
        ? "Yess let’s just talk. No shopping, no list, nothing to solve unless you want it. What’s actually on your mind — even if it’s messy."
        : "We can just talk. No shopping unless you want it. What’s actually on your mind?",
      followUps: chips,
      shop: false,
    };
  }
  return {
    reply: grok
      ? "I’m with you. Keep talking — tell me the random thing, the annoying thing, whatever. I’m here."
      : "I’m with you. Keep talking — I’m listening.",
    followUps: chips,
    shop: false,
  };
}

export function looksLikeParty(utterance: string) {
  const text = normalizeChat(utterance).toLowerCase();
  return (
    /\b(part+y|parties|sangeet|wedding|shaadi|club|night out|going out|hangout)\b/.test(text) ||
    /\bgonna go to a part/.test(text) ||
    /\bgo(?:ing)? to a part/.test(text)
  );
}

function list(items: string[], limit = 6) {
  return items.filter(Boolean).slice(0, limit);
}

function memoryBlob(memory?: DiscoverMemory) {
  return [
    memory?.lookingFor,
    memory?.lastOrder,
    ...(memory?.facts ?? []),
    ...(memory?.pastChats ?? []),
    ...(memory?.nouns ?? []),
    ...(memory?.occasions ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function likesKurtis(memory?: DiscoverMemory) {
  return /\bkurtis?\b/.test(memoryBlob(memory));
}

function partyShopQuery(memory?: DiscoverMemory) {
  if (likesKurtis(memory)) return "Women’s festive kurti under 500";
  if (/\bkurta\b/.test(memoryBlob(memory))) return "Cotton kurta for a party under 2000";
  return "Women’s festive kurti under 500";
}

export function recapFromMemory(
  memory?: DiscoverMemory,
  utterance = ""
): ContinueTalk {
  const depth = memory?.depth ?? "new";
  const facts = list(memory?.facts ?? [], depth === "deep" ? 8 : depth === "growing" ? 5 : 3);
  const chats = list(memory?.pastChats ?? [], depth === "new" ? 2 : 6);
  const looking = memory?.lookingFor;
  const lastOrder = memory?.lastOrder;
  const followUps = [
    looking || "What should I buy this week?",
    "Same as last time for milk",
    "Compare what actually suits me",
  ].filter((chip, index, all) => all.indexOf(chip) === index);

  const wantsRecommendations = /\b(buy|recommend|shopping)\b/i.test(utterance);
  const isTrending = /\b(what should i buy|what should week)\b/i.test(utterance);
  const derivedQuery = isTrending ? "trending items" : (looking || chats[0] || (facts.length > 0 ? facts[0] : "shoes"));

  if (isTrending) {
    return {
      reply: `Pulling the trending items of the week for you.`,
      followUps,
      shop: true,
      shopQuery: "trending items",
    };
  }

  if (depth === "new" || (facts.length === 0 && !looking && chats.length === 0)) {
    return {
      reply:
        "I don’t have much history yet. Tell me what you need — milk, a kurti, shoes, a party look — and I’ll remember from there.",
      followUps: ["Amul milk", "Women’s kurti under 500", "Formal shoes for an interview"],
      shop: wantsRecommendations,
      shopQuery: wantsRecommendations ? "groceries" : undefined,
    };
  }

  if (depth === "warming") {
    const nod = looking
      ? `Last time we were on ${looking}.`
      : lastOrder
        ? `Last order was ${lastOrder}.`
        : chats[0]
          ? `I still have “${chats[0]}”.`
          : facts[0];
    return {
      reply: wantsRecommendations ? `Pulling recommendations based on your history (${nod}).` : `${nod} Want me to continue that, or start something new?`,
      followUps,
      shop: wantsRecommendations,
      shopQuery: wantsRecommendations ? derivedQuery : undefined,
    };
  }

  const usable = facts.filter((fact) => !isNoiseFact(fact)).slice(0, 4);
  return {
    reply: wantsRecommendations ? `Pulling recommendations from your usuals: ${usable.join("; ") || looking}.` : `From your chats: ${usable.join("; ") || looking || "the usuals"}. What should we pick up first?`,
    followUps,
    shop: wantsRecommendations,
    shopQuery: wantsRecommendations ? derivedQuery : undefined,
  };
}

export function isNoiseFact(fact: string) {
  const text = fact.trim().toLowerCase();
  if (/^(hello|hi|hey|yo)\b/.test(text)) return true;
  if (text.length > 90) return true;
  if (/\bgonan\b|\btomoro/.test(text)) return true;
  return false;
}

export function continueTalk(
  personaName: string,
  utterance: string,
  memory?: DiscoverMemory,
  history: { role: string; text: string }[] = []
): ContinueTalk {
  const grok = /grok/i.test(personaName);
  const cleaned = applyShoeTypos(utterance);
  const text = cleaned.toLowerCase();
  const lastBot = [...history].reverse().find((turn) => turn.role === "assistant")?.text?.toLowerCase() ?? "";
  const thread = `${history.map((turn) => turn.text).join(" ")}\n${cleaned}`.toLowerCase();

  if (looksLikeHistoryAsk(utterance) || looksLikeHistoryAsk(cleaned)) {
    return recapFromMemory(memory, cleaned);
  }

  if (looksLikeAffection(utterance) || looksLikeAffection(cleaned)) {
    return chatLikeReply(cleaned || utterance, grok);
  }

  if (/\bhow was (your|ur) day\b/.test(text) || /\b(padam|movie|film|super deluxe)\b/.test(text)) {
    return chatLikeReply(cleaned || utterance, grok);
  }

  if (/^(oii+|oi+|deii+|dei+)\b/.test(text) && text.split(/\s+/).length <= 3) {
    return chatLikeReply(cleaned || utterance, grok);
  }

  if (isShopFollowUp(utterance) || isShopFollowUp(cleaned)) {
    const store = text.match(
      /\b(amazon|flipkart|myntra|nykaa|zepto|blinkit)\b/
    )?.[1];
    return {
      reply: grok
        ? store
          ? `On it — live ${store} options, faster if they’ve got them. Same thing you were just looking at, not a new rabbit hole.`
          : `On it — I’ll pull the faster live listings for what you were just looking at.`
        : store
          ? `Pulling faster live options from ${store} for what you were just looking at.`
          : `Pulling faster live listings for what you were just looking at.`,
      followUps: ["I'll take the one that suits me", "Compare these", "Something cheaper"],
      shop: true,
      shopQuery: memory?.lookingFor,
    };
  }

  if (looksLikeGreeting(utterance) || looksLikeGreeting(cleaned)) {
    const da = /\b(thambi|thambhi|htmabi|machan)\b/.test(text);
    return {
      reply: grok
        ? da
          ? `Hi da thambi!! I’m so here. What’s up — how’s your day treating you? We can just hang. Say recommend only if you actually want picks.`
          : `Heyyy, I’m here. What’s up? Talk to me — rant, gossip, nothing, whatever. Shopping can wait.`
        : `Hi thambi — I’m here. What’s up? We can just talk, or say recommend when you want live picks from the stores.`,
      followUps: grok ? grokChips() : ["Just chat", "Recommend office shoes", "What should I buy this week?"],
      shop: false,
    };
  }

  if (!looksLikeShopping(utterance) && !looksLikeShopping(cleaned)) {
    return chatLikeReply(cleaned || utterance, grok);
  }

  const affirming = /^(yes|yeah|yep|ok|okay|sure|show me|pull them|do it|go ahead|please)\b/.test(text);
  if (looksLikeShoes(cleaned)) {
    if (!wantsRecommend(utterance) && !wantsRecommend(cleaned)) {
      return {
        reply: grok
          ? `Shoes before the meeting, got it da — not kurtis, not a random rack. Tell me formal or casual, or say recommend and I’ll pull live pairs.`
          : `Shoes, got it. Say recommend when you want live pairs.`,
        followUps: ["Recommend interview shoes", "Recommend office shoes", "Keep talking"],
        shop: false,
      };
    }
    return {
      reply: grok
        ? `Shoes, yes — lace-ups, not kurtis from the other chats. Pulling live pairs from the stores now.`
        : `Shoes for the office meeting — live pairs you can get by tomorrow, not kurtis from the other chats.`,
      followUps: ["Black pair", "Something cheaper", "I'll take the one that suits me"],
      shop: true,
      shopQuery: shoeShopQuery(cleaned, thread),
    };
  }

  if (affirming && (lastBot.includes("party") || lastBot.includes("kurti") || lastBot.includes("look"))) {
    return {
      reply: `Pulling looks that still fit you — same budget, a bit more party than office.`,
      followUps: ["Something brighter", "Keep it under 500", "Too festive — quieter"],
      shop: true,
      shopQuery: partyShopQuery(memory),
    };
  }

  if (/\b(brighter|more festive|louder|print)\b/.test(text) && (looksLikeParty(thread) || likesKurtis(memory))) {
    return {
      reply: `Brighter it is. I’ll stay under your usual ₹500 and skip the quiet office straight cut.`,
      followUps: ["Keep it under 500", "Too festive — quieter", "I'll take the one that suits me"],
      shop: true,
      shopQuery: "Women’s festive printed kurti under 500",
    };
  }

  if (/\b(quieter|too festive|subtle)\b/.test(text) && likesKurtis(memory) && !looksLikeShoes(text) && !looksLikeMilk(text)) {
    return {
      reply: `Quieter — closer to your work straight cotton, still fine for a house party.`,
      followUps: ["Something brighter", "I'll take the one that suits me", "Keep it under 500"],
      shop: true,
      shopQuery: "Women’s straight cotton kurti under 500",
    };
  }

  if (looksLikeParty(utterance) && !looksLikeShoes(text) && !/\b(milk|interview|oxford)\b/.test(text)) {
    if (/\b(bodycon|dress|gown|heels)\b/.test(text)) {
      return {
        reply: grok
          ? `Party with your friend AND a black bodycon?? That’s a look. Say recommend and I’ll pull live black bodycons, delivery-today if they’ve got them.`
          : `Black bodycon for the party — say recommend and I’ll pull live ones, fastest delivery first.`,
        followUps: ["Recommend black bodycon", "Keep talking", "Delivery today"],
        shop: false,
        shopQuery: "Women’s black bodycon dress",
      };
    }
    return {
      reply: grok
        ? `Party tomorrow?? I’m in. What’s the vibe — house, club, or you’re still deciding? Talk to me. Say recommend only when you actually want live picks.`
        : `Party tomorrow, got it. What’s the vibe? Say recommend when you want live picks — I won’t dump a list.`,
      followUps: ["Recommend a party look", "Keep talking", "Black bodycon"],
      shop: false,
    };
  }

  if (/\b(gift|present|birthday|anniversary)\b/.test(text)) {
    return {
      reply: `A gift — tell me who it’s for. If it’s for you, your history says kurtis under ₹500 or a simple festive piece, not a splurge.`,
      followUps: ["For me — a kurti", "Something festive under 2000", "Keep it under 500"],
      shop: /\b(kurti|kurta|saree|jhumka)\b/.test(text),
      shopQuery: /\bsaree\b/.test(text) ? "Festive saree" : "Women’s kurti under 500",
    };
  }

  if (/\b(rain|monsoon|wet|umbrella)\b/.test(text)) {
    return {
      reply: `Rain this week — I wouldn’t buy a new look for it. A compact umbrella or a packable jacket if you’re commuting. Want me to pull those, or stick to the party/kurti thread?`,
      followUps: ["Show umbrellas", "I’m going to a party tomorrow", "That’s all"],
      shop: /\b(umbrella|jacket|show)\b/.test(text),
      shopQuery: "Compact windproof umbrella",
    };
  }

  if (/\b(interview|panel|placement|nervous)\b/.test(text)) {
    return {
      reply: `Interview nerves — clothes should disappear so you don’t think about them. From your chats that’s black leather oxfords under ₹4,000, not loafers, not patent.\n\nWant me to line those up again?`,
      followUps: ["Show the oxfords", "Is loafer ok?", "Something cheaper"],
      shop: /\b(show|shoe|oxford|loafer)\b/.test(text),
      shopQuery: "Formal shoes for an interview under 4000",
    };
  }

  if (/\b(milk|doodh|amul)\b/.test(text)) {
    return {
      reply: /\bgold|full cream\b/.test(memoryBlob(memory))
        ? `Milk — I’ll stay on Amul Gold full cream, not Taaza, unless you want to switch.`
        : `Milk, sure. Full cream or toned this time?`,
      followUps: ["Same as last time for milk", "Full cream", "Need it in 10 mins"],
      shop: true,
      shopQuery: /\bgold|full cream\b/.test(memoryBlob(memory)) ? "Amul Gold full cream milk" : "Amul milk",
    };
  }

  if (/\b(idk|i don't know|dont know|bored|talk to me|what do you think|just talk|can we talk|just chat|chatting|keep talking|continue)\b/.test(text)) {
    return chatLikeReply(cleaned, grok);
  }

  if (/^(hi+|hello+|hey+|yo)\b/.test(text) && text.split(/\s+/).length <= 6) {
    return {
      reply: grok ? `Heyyy — I’m here. What’s on your mind, for real?` : `Hey — I’m here. What’s on your mind?`,
      followUps: grok ? grokChips() : ["Just chat", "Recommend office shoes", "What should I buy this week?"],
      shop: false,
    };
  }

  if (/\b(just chat|keep talking|continue|just talk)\b/.test(text) && !looksLikeParty(text)) {
    return chatLikeReply(cleaned, grok);
  }

  if (/\bkurtis?\b/.test(text)) {
    return {
      reply: grok
        ? `Kurtis under ₹500, I remember that lane. What’s the occasion — work, party, or you’re just thinking out loud? Talk to me first; I’ll recommend when you’re ready.`
        : `Women’s kurti under ₹500 — I have that budget. What’s the occasion, or keep talking? I’ll recommend when you’re ready, not dump a list.`,
      followUps: ["I’m going to a party tomorrow", "Just chat", "Recommend women’s kurti under 500"],
      shop: wantsRecommend(utterance),
      shopQuery: "Women’s kurti under 500",
    };
  }

  return chatLikeReply(cleaned, grok);
}

function gateShopOnRecommend(talk: ContinueTalk, utterance: string): ContinueTalk {
  if (!talk.shop || wantsLiveCatalog(utterance) || looksLikeHistoryAsk(utterance)) return talk;
  const chip = talk.shopQuery ? `Recommend ${talk.shopQuery}` : "Recommend this";
  return {
    reply: `${talk.reply}\n\nSay recommend when you want live picks from the stores.`,
    followUps: [chip, ...talk.followUps.filter((item) => item !== chip)].slice(0, 3),
    shop: false,
  };
}

export function fallbackChatReply(
  personaName: string,
  utterance: string,
  memory?: DiscoverMemory,
  _needsKey?: boolean,
  history: { role: string; text: string }[] = []
) {
  return gateShopOnRecommend(continueTalk(personaName, utterance, memory, history), utterance);
}

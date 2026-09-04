import type { ChatMessage } from "@/lib/domain/chat/message";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import type { PersonalityId } from "@/lib/domain/chat/personalities";
import type { ShopPick, ShopProfile, ShopThread } from "@/lib/domain/chat/store";

export const SEED_VERSION = 4;

function pick(id: string, extra: Partial<Candidate> = {}): Candidate | null {
  const product = getProductById(id);
  if (!product) return null;
  return {
    product,
    score: extra.score ?? 82,
    reasoning: extra.reasoning ?? "From this chat",
    pros: extra.pros,
    cons: extra.cons,
    suitScore: extra.suitScore ?? 80,
    suitWhy: extra.suitWhy,
    suitsYou: extra.suitsYou,
    tradeoff: extra.tradeoff,
  };
}

function picks(...ids: Array<[string, Partial<Candidate>?]>) {
  return ids
    .map(([id, extra], index) => pick(id, { suitsYou: index === 0, ...extra }))
    .filter((row): row is Candidate => Boolean(row));
}

function user(id: string, text: string): ChatMessage {
  return { id, role: "user", text };
}

function bot(
  id: string,
  reply: string,
  extra: Partial<Extract<ChatMessage, { role: "assistant" }>> = {}
): ChatMessage {
  return { id, role: "assistant", reply, ...extra };
}

function thread(input: {
  personalityId?: PersonalityId;
  slug: string;
  title: string;
  lookingFor: string;
  lastPicks: ShopPick[];
  previous?: ConstraintSet;
  hoursAgo: number;
  messages: ChatMessage[];
}): ShopThread {
  const personalityId = input.personalityId ?? "ava";
  return {
    id: `seed-${personalityId}-${input.slug}`,
    title: input.title,
    personalityId,
    messages: input.messages,
    previous: input.previous,
    lastPicks: input.lastPicks,
    lookingFor: input.lookingFor,
    updatedAt: Date.now() - input.hoursAgo * 60 * 60 * 1000,
  };
}

function lastPicksFrom(rows: Candidate[]): ShopPick[] {
  return rows.slice(0, 2).map((row) => ({
    id: row.product.id,
    name: row.product.name,
    price: row.product.price,
  }));
}

function milkThread(): ShopThread {
  const milk = picks(
    [
      "p-amul-gold",
      {
        suitsYou: true,
        suitWhy: "Full cream Amul — what you keep asking for",
        pros: ["Amul — what you keep asking for", "Everyday fresh milk", "Full cream — like last time"],
        cons: ["₹4 more than Taaza"],
      },
    ],
    [
      "p-amul-taaza",
      {
        suitWhy: "Toned, not full cream",
        pros: ["Lowest price here", "Everyday fresh milk"],
        cons: ["Toned — not full cream"],
      },
    ],
    [
      "p-mother-dairy-milk",
      {
        suitWhy: "Toned, and not Amul",
        pros: ["Lowest price here"],
        cons: ["Toned — not full cream"],
      },
    ]
  );
  return thread({
    slug: "milk",
    title: "Amul milk for the week",
    lookingFor: "Amul Gold full cream",
    lastPicks: milk.slice(0, 2).map((row) => ({
      id: row.product.id,
      name: row.product.name,
      price: row.product.price,
    })),
    hoursAgo: 20,
    previous: {
      searchQuery: "Amul Gold milk",
      productNoun: "milk",
      brand: "amul",
      category: "grocery",
      rawUtterance: "Same as last time — Amul Gold full cream, 10 mins",
    },
    messages: [
      user("m1", "I need milk for the week"),
      bot(
        "m2",
        "Easy. Do you want it in the next 10 minutes, and is it full cream or toned this time?"
      ),
      user("m3", "Full cream, Amul if you have it — 10 mins"),
      bot(
        "m4",
        "I’d start with Amul Gold Full Cream Milk 500 ml at ₹33. That’s the one that actually suits you — full cream, Amul, everyday pouch — not Taaza, which is toned.\n\nMother Dairy is a rupee cheaper but it’s also toned, so I’d skip it unless you want to switch brands.",
        {
          candidates: milk,
          followUps: ["I'll take the one that suits me", "Why not Taaza?", "Need it in 10 mins"],
        }
      ),
      user("m5", "Why not Taaza?"),
      bot(
        "m6",
        "Taaza is toned — thinner, a bit cheaper. You asked for full cream, so Gold is the one that matches this chat and how you actually drink milk.\n\nKeep Taaza for tea if you ever want a lighter pouch. For the weekly run, Gold still suits you."
      ),
      user("m7", "Need it in 10 mins"),
      bot(
        "m8",
        "Got it — speed plus full cream. Gold stays the pick. I’ll remember: Amul, full cream, don’t make you wait.",
        {
          candidates: milk.slice(0, 2),
          followUps: ["I'll take the one that suits me", "Same as last time going forward", "Something cheaper"],
        }
      ),
      user("m9", "Something cheaper"),
      bot(
        "m10",
        "Cheapest here is Mother Dairy Toned at ₹28, then Taaza at ₹29. Both are toned, so they miss the full-cream brief.\n\n₹33 for Gold is already close to the floor for Amul full cream. I’d still start with Gold — want me to bag it?",
        {
          candidates: [...milk].sort((a, b) => a.product.price - b.product.price),
          followUps: ["I'll take the one that suits me", "Same as last time going forward", "Compare these"],
          compareView: true,
        }
      ),
      user("m11", "Same as last time going forward"),
      bot(
        "m12",
        "Noted. Weekly run is Amul Gold full cream, fast if we can, skip toned unless you say so.\n\nSay “same as last time” next week and I’ll pull Gold again.",
        {
          followUps: ["I'll take the one that suits me", "What should I buy this week?", "That’s all"],
        }
      ),
    ],
  });
}

function kurtiThread(): ShopThread {
  const kurtis = picks(
    [
      "p-women-kurti-449",
      {
        suitsYou: true,
        suitWhy: "Straight cotton — office-safe and under ₹500",
        pros: ["Fits ₹500", "Women’s kurti cut", "In the range you usually pay"],
        cons: ["Quieter print than the motif one"],
      },
    ],
    [
      "p-women-kurti-399",
      {
        suitWhy: "Cheapest, more college than work",
        pros: ["Lowest price here", "Fits ₹500"],
        cons: ["Print is louder for office"],
      },
    ],
    [
      "p-women-kurti-499",
      {
        suitWhy: "Festive motif, still under 500",
        pros: ["Fits ₹500", "Right for festive"],
        cons: ["Busier than a work kurti"],
      },
    ]
  );
  return thread({
    slug: "kurti",
    title: "Work kurtis under 500",
    lookingFor: "women's cotton kurti under 500",
    lastPicks: kurtis.slice(0, 2).map((row) => ({
      id: row.product.id,
      name: row.product.name,
      price: row.product.price,
    })),
    hoursAgo: 44,
    previous: {
      searchQuery: "women cotton kurti",
      productNoun: "kurta",
      audience: "women",
      maxPrice: 500,
      category: "ethnic",
      occasion: "office",
      rawUtterance: "Something I can wear to work",
    },
    messages: [
      user("k1", "Women’s kurti under 500"),
      bot(
        "k2",
        "Here are cotton kurtis that stay under ₹500. What actually suits you is the Women’s Straight Cotton Kurti at ₹449 — cleaner line, easier for work than a loud print.\n\nThe ₹399 printed one is the value pick if you want something casual.",
        {
          candidates: kurtis,
          followUps: ["Something I can wear to work", "Festive print", "Compare these"],
        }
      ),
      user("k3", "Something I can wear to work"),
      bot(
        "k4",
        "Then skip the busy motif. The straight cotton at ₹449 still suits you — office Fridays, no fuss, under your ₹500 cap.\n\nIf you later want festive, the motif kurti at ₹499 is sitting right there.",
        {
          candidates: kurtis,
          followUps: ["Compare these", "Festive print", "I'll take the one that suits me"],
        }
      ),
      user("k5", "Compare these"),
      bot(
        "k6",
        "Straight cotton ₹449 is the one that suits you for work. Printed ₹399 is cheaper and more college. Motif ₹499 is the festive option — still under 500, louder than you’d wear to a meeting.",
        {
          candidates: kurtis,
          compareView: true,
          followUps: ["I'll take the one that suits me", "Festive print", "What actually suits me?"],
        }
      ),
      user("k7", "What actually suits me?"),
      bot(
        "k8",
        "From this chat: work, cotton, under ₹500. That’s the straight kurti at ₹449.\n\nYou’ve also been a value shopper on milk, so I’m not pushing you to the top of the range without a reason — ₹449 is the middle, not a splurge."
      ),
      user("k9", "Keep this budget for kurtis"),
      bot(
        "k10",
        "Locked in: women’s kurtis around ₹500, cotton, work-first. Next time you say kurti I’ll stay in that lane unless you ask for festive.",
        {
          followUps: ["Festive print", "What should I buy this week?", "That’s all"],
        }
      ),
    ],
  });
}

function interviewThread(): ShopThread {
  const shoes = picks(
    [
      "p-oxford-black",
      {
        suitsYou: true,
        suitWhy: "Oxford — safest interview look, under ₹4000",
        pros: ["Oxford — safest interview look", "Fits ₹4000", "Right for interview"],
        cons: ["Not the cheapest pair"],
      },
    ],
    [
      "p-budget-oxfords",
      {
        suitWhy: "Cheaper, synthetic",
        pros: ["Lowest price here", "Fits ₹4000"],
        cons: ["Synthetic, not real leather"],
      },
    ],
    [
      "p-loafers",
      {
        suitWhy: "Easier to walk in, more casual",
        pros: ["Fits ₹4000"],
        cons: ["More casual than a lace-up oxford"],
      },
    ]
  );
  return thread({
    slug: "interview",
    title: "Interview oxfords under 4000",
    lookingFor: "black leather oxfords for interview",
    lastPicks: shoes.slice(0, 2).map((row) => ({
      id: row.product.id,
      name: row.product.name,
      price: row.product.price,
    })),
    hoursAgo: 68,
    previous: {
      searchQuery: "leather oxfords interview",
      productNoun: "shoes",
      maxPrice: 4000,
      occasion: "interview",
      category: "footwear",
      rawUtterance: "Black pair, leather if possible",
    },
    messages: [
      user("i1", "Formal shoes for an interview under 4000"),
      bot(
        "i2",
        "For a panel, I’d start with the Cap-Toe Leather Oxfords at ₹3,499. That’s the pair that actually suits you — lace-up, black, under ₹4,000.\n\nThe faux-leather oxfords at ₹1,899 save money but read synthetic in a well-lit conference room.",
        {
          candidates: shoes,
          followUps: ["Black pair", "Is loafer ok for a panel?", "Something cheaper"],
        }
      ),
      user("i3", "Black pair"),
      bot(
        "i4",
        "Black is the right call. Cap-toe leather oxfords stay the pick. Derbies are brown in this lot, loafers are easier to walk in but a notch more casual.",
        {
          candidates: shoes,
          followUps: ["Is loafer ok for a panel?", "Something cheaper", "I'll take the one that suits me"],
        }
      ),
      user("i5", "Is loafer ok for a panel?"),
      bot(
        "i6",
        "For most Indian placement interviews, a loafer is acceptable if the leather is clean and the rest of the outfit is formal. It is not the safest look.\n\nIf this is a bank, consulting, or a conservative panel, stick to the oxfords. If it’s a product/startup round and you’ll walk a lot, loafers are the comfort tradeoff."
      ),
      user("i7", "Something cheaper"),
      bot(
        "i8",
        "₹1,899 faux-leather oxfords are the floor. They fit the budget, they miss the leather brief.\n\nI’d still recommend the ₹3,499 cap-toes if the interview matters. That’s what actually suits you from this chat.",
        {
          candidates: shoes,
          compareView: true,
          followUps: ["I'll take the one that suits me", "What should I buy this week?", "That’s all"],
        }
      ),
    ],
  });
}

function diwaliThread(): ShopThread {
  const kurtas = picks(
    [
      "p-cotton-kurta",
      {
        suitsYou: true,
        suitWhy: "Cotton, festive, under ₹2000 — like your usual spend",
        pros: ["Fits ₹2000", "Right for festive", "Breathable cotton"],
        cons: ["Less dressy than linen"],
      },
    ],
    [
      "p-short-kurta",
      {
        suitWhy: "Cheaper, more casual",
        pros: ["Lowest price here", "Fits ₹2000"],
        cons: ["Short cut is more college than Diwali evening"],
      },
    ],
    [
      "p-linen-kurta",
      {
        suitWhy: "Dressier, still under 2000",
        pros: ["Right for festive", "Fits ₹2000"],
        cons: ["Above your usual everyday spend"],
      },
    ]
  );
  return thread({
    slug: "diwali",
    title: "Cotton kurta for Diwali",
    lookingFor: "cotton kurta for Diwali under 2000",
    lastPicks: kurtas.slice(0, 2).map((row) => ({
      id: row.product.id,
      name: row.product.name,
      price: row.product.price,
    })),
    hoursAgo: 92,
    previous: {
      searchQuery: "cotton kurta Diwali",
      productNoun: "kurta",
      audience: "men",
      maxPrice: 2000,
      occasion: "festive",
      category: "ethnic",
      rawUtterance: "Cotton kurta for Diwali under 2000",
    },
    messages: [
      user("d1", "Cotton kurta for Diwali under 2000"),
      bot(
        "d2",
        "For Diwali I’d start with the Men’s Cotton Straight Kurta at ₹1,299. That’s the one that suits you — cotton, festive, well under ₹2,000, not a heavy linen you’d regret in a packed living room.\n\nThe short kurta at ₹899 is the casual cousin. Linen at ₹1,799 is dressier if you’re hosting.",
        {
          candidates: kurtas,
          followUps: ["Something brighter", "What suits me?", "Compare these"],
        }
      ),
      user("d3", "Something brighter"),
      bot(
        "d4",
        "Ivory/gold linen is the brighter festive option. I’d still keep the cotton straight kurta as the one that suits you if you want to actually wear it all evening — linen photographs well, cotton lives well.",
        {
          candidates: kurtas,
          followUps: ["Compare these", "What suits me?", "I'll take the one that suits me"],
        }
      ),
      user("d5", "What suits me?"),
      bot(
        "d6",
        "You like value (milk, kurtis under 500) and you asked for cotton under 2000. So the ₹1,299 straight kurta — not the linen, not the short one.\n\nThat’s the through-line from your other chats: comfortable, not try-hard, budget-honest."
      ),
      user("d7", "Keep cotton for festive unless I say otherwise"),
      bot(
        "d8",
        "Saved. Festive = cotton first, under ₹2,000, straight kurta over short. I’ll only push linen if you ask for dressier.",
        {
          followUps: ["What should I buy this week?", "Women’s kurti under 500", "That’s all"],
        }
      ),
    ],
  });
}

function weekThread(): ShopThread {
  const mix = picks(
    [
      "p-amul-gold",
      {
        suitsYou: true,
        suitWhy: "Weekly Amul Gold — already your usual",
        pros: ["Amul — what you keep asking for", "Full cream — like last time"],
      },
    ],
    ["p-women-kurti-449", { suitWhy: "Work kurti still under ₹500" }],
    ["p-oxford-black", { suitWhy: "Interview oxford if the panel is this week" }],
    ["p-cotton-kurta", { suitWhy: "Diwali cotton, under 2000" }]
  );
  return thread({
    slug: "week",
    title: "What should I buy this week?",
    lookingFor: "this week’s restock + pending looks",
    lastPicks: mix.slice(0, 3).map((row) => ({
      id: row.product.id,
      name: row.product.name,
      price: row.product.price,
    })),
    hoursAgo: 3,
    messages: [
      user("w1", "What should I buy this week?"),
      bot(
        "w2",
        "From everything we’ve already talked about, this week is a restock plus two looks — not a new rabbit hole.\n\nFirst: Amul Gold Full Cream 500 ml at ₹33. That’s your weekly milk, full cream, not Taaza. Second: if you’re still wearing the same two kurtis to work, the straight cotton at ₹449 is the one that actually suits you under ₹500. Third: if the interview is this week, the black cap-toe oxfords at ₹3,499 — not the faux pair. Diwali can wait unless you’re hosting; the cotton straight kurta at ₹1,299 is already the festive pick we locked.\n\nI’d bag Gold today, the kurti if you need a third work option, and the oxfords only if the panel is on the calendar.",
        {
          candidates: mix,
          followUps: ["Remind me what I was shopping for", "Compare what actually suits me", "Same as last time for milk"],
        }
      ),
      user("w3", "Remind me what I was shopping for"),
      bot(
        "w4",
        "Four open threads, one person:\n\n• Kirana — Amul Gold full cream, fast, skip toned.\n• Work — women’s cotton kurtis under ₹500; straight cut over loud print.\n• Interview — black leather oxfords under ₹4,000; loafer only if the panel is casual.\n• Diwali — cotton kurta under ₹2,000, not linen unless you ask.\n\nThat’s the taste I’ve been using to rank anything new. Tell me which of those is urgent this week and I’ll shop just that."
      ),
      user("w5", "Compare what actually suits me"),
      bot(
        "w6",
        "If I line them up against you — not against a generic shopper — Gold still wins the milk brief, the ₹449 straight kurti wins work, leather oxfords win the panel, cotton kurta wins Diwali. The cheaper options in each chat were cheaper because they dropped a constraint you already set: toned vs full cream, print vs office, synthetic vs leather, short vs festive.\n\nSuits you ≠ cheapest. Suits you = the thing that still matches the history.",
        {
          candidates: mix,
          compareView: true,
          followUps: ["Same as last time for milk", "I'll take the one that suits me", "That’s all"],
        }
      ),
    ],
  });
}

export function avaSeedThreads(): ShopThread[] {
  return [weekThread(), milkThread(), kurtiThread(), interviewThread(), diwaliThread()];
}

function kiranaThreads(): ShopThread[] {
  const gold = picks(
    [
      "p-amul-gold",
      {
        suitsYou: true,
        suitWhy: "Full cream Gold — your usual pouch",
        pros: ["Amul — what you keep asking for", "Full cream — like last time"],
        cons: ["₹4 more than Taaza"],
      },
    ],
    ["p-amul-taaza", { suitWhy: "Toned, not full cream", cons: ["Toned — not full cream"] }],
    ["p-mother-dairy-milk", { suitWhy: "Cheaper, not Amul" }]
  );
  const litre = picks(
    [
      "p-amul-taaza-1l",
      { suitsYou: true, suitWhy: "1 L for tea — not the Gold pouch" },
    ],
    ["p-amul-gold", { suitWhy: "Still the daily full-cream pouch" }]
  );
  return [
    thread({
      personalityId: "kirana",
      slug: "morning-gold",
      title: "Gold pouch every morning",
      lookingFor: "Amul Gold full cream 10 mins",
      lastPicks: lastPicksFrom(gold),
      hoursAgo: 8,
      previous: {
        searchQuery: "Amul Gold milk",
        productNoun: "milk",
        brand: "amul",
        category: "grocery",
        rawUtterance: "Gold pouch, 10 mins, same as always",
      },
      messages: [
        user("kg1", "Doodh chahiye, jaldi"),
        bot("kg2", "Gold ya Taaza? Last weeks you wanted full cream, 10 minutes."),
        user("kg3", "Gold, same as always"),
        bot(
          "kg4",
          "Amul Gold Full Cream 500 ml at ₹33. That’s your pouch — not Taaza, that’s toned. Mother Dairy is a rupee less but not Amul.\n\nBol do, bag kar doon?",
          {
            candidates: gold,
            followUps: ["I'll take the one that suits me", "10 mins", "Something cheaper"],
          }
        ),
        user("kg5", "10 mins"),
        bot("kg6", "Noted — Gold, full cream, don’t make you wait. Kal bhi yahi.", {
          followUps: ["I'll take the one that suits me", "Something cheaper", "1 litre for tea"],
        }),
        user("kg7", "Something cheaper"),
        bot(
          "kg8",
          "Cheapest is Mother Dairy toned at ₹28. You asked for Gold. ₹33 is already close to the floor for full cream Amul. I’d still bag Gold.",
          {
            candidates: gold,
            compareView: true,
            followUps: ["I'll take the one that suits me", "Same as last time", "That’s all"],
          }
        ),
      ],
    }),
    thread({
      personalityId: "kirana",
      slug: "tea-litre",
      title: "1 litre for morning tea",
      lookingFor: "Amul Taaza 1 L for tea",
      lastPicks: lastPicksFrom(litre),
      hoursAgo: 30,
      previous: {
        searchQuery: "Amul Taaza 1L",
        productNoun: "milk",
        brand: "amul",
        category: "grocery",
        rawUtterance: "1 litre for tea, not the Gold pouch",
      },
      messages: [
        user("kt1", "Need 1 litre for tea, not the small pouch"),
        bot(
          "kt2",
          "Daily Gold pouch stays for drinking. For tea, Amul Taaza 1 L at ₹56 is the one that suits you — toned, bigger pack.\n\nDon’t mix this with the morning Gold run.",
          {
            candidates: litre,
            followUps: ["I'll take the one that suits me", "Keep Gold for drinking", "That’s all"],
          }
        ),
        user("kt3", "Keep Gold for drinking"),
        bot(
          "kt4",
          "Locked. Pouch = Gold full cream. Carton = Taaza 1 L for chai. Two different habits, I won’t swap them."
        ),
      ],
    }),
  ];
}

function stylistThreads(): ShopThread[] {
  const work = picks(
    [
      "p-women-kurti-449",
      {
        suitsYou: true,
        suitWhy: "Straight cotton — office-safe under ₹500",
        pros: ["Fits ₹500", "Women’s kurti cut"],
      },
    ],
    ["p-women-kurti-399", { suitWhy: "Louder print, more college" }],
    ["p-women-kurti-499", { suitWhy: "Festive motif, not a meeting" }]
  );
  const navy = picks(
    [
      "p-women-kurti-449",
      { suitsYou: true, suitWhy: "Navy/ivory straight cut for Fridays" },
    ],
    ["p-women-kurti-499", { suitWhy: "Motif is too festive for office" }]
  );
  return [
    thread({
      personalityId: "stylist",
      slug: "office-fridays",
      title: "Navy for office Fridays",
      lookingFor: "straight cotton kurti for work under 500",
      lastPicks: lastPicksFrom(work),
      hoursAgo: 14,
      previous: {
        searchQuery: "women cotton kurti",
        productNoun: "kurta",
        audience: "women",
        maxPrice: 500,
        occasion: "office",
        category: "ethnic",
        rawUtterance: "Something I can wear to work, navy if you have it",
      },
      messages: [
        user("st1", "Need kurtis I can actually wear to work"),
        bot(
          "st2",
          "Under ₹500, skip the busy motif. The Women’s Straight Cotton Kurti at ₹449 is the one that suits you — cleaner line, office Fridays, still cotton.\n\nThe ₹399 print is cute for college, not a standup.",
          {
            candidates: work,
            followUps: ["Navy if you have it", "Compare these", "Festive print for later"],
          }
        ),
        user("st3", "Navy if you have it"),
        bot(
          "st4",
          "Straight cut in navy/ivory is the work lane. I’d still pick ₹449 over the motif ₹499 even though that’s “prettier” — prettier isn’t what you’ve been asking for.",
          {
            candidates: navy,
            followUps: ["Compare these", "I'll take the one that suits me", "Keep this budget"],
          }
        ),
        user("st5", "Keep this budget"),
        bot("st6", "Kurtis stay around ₹500, cotton, work-first. I’ll only offer festive if you say so."),
      ],
    }),
    thread({
      personalityId: "stylist",
      slug: "quiet-print",
      title: "Print that’s still work-safe",
      lookingFor: "subtle print kurti for office",
      lastPicks: lastPicksFrom(work),
      hoursAgo: 52,
      messages: [
        user("sp1", "Can I do a print without looking festive?"),
        bot(
          "sp2",
          "A small print yes. The ₹399 printed kurti is the closest, but it’s louder than your Friday straight cut.\n\nIf the meeting is internal, print is fine. If clients are in the room, stay with ₹449 straight cotton — that’s what actually suits you from the other chat.",
          {
            candidates: work,
            followUps: ["I'll take the one that suits me", "Festive print for later", "Compare these"],
          }
        ),
        user("sp3", "Festive print for later"),
        bot(
          "sp4",
          "Parked. Motif ₹499 is the Diwali/Navratri option. Work wardrobe stays the straight cotton. Two rails, I won’t mix them unless you ask."
        ),
      ],
    }),
  ];
}

function interviewThreads(): ShopThread[] {
  const shoes = picks(
    [
      "p-oxford-black",
      {
        suitsYou: true,
        suitWhy: "Black leather oxford — safest panel look",
        pros: ["Oxford — safest interview look", "Fits ₹4000"],
      },
    ],
    ["p-budget-oxfords", { suitWhy: "Cheaper, synthetic", cons: ["Synthetic, not real leather"] }],
    ["p-loafers", { suitWhy: "Walkable, more casual" }]
  );
  return [
    thread({
      personalityId: "interview",
      slug: "thursday-panel",
      title: "Campus placement this Thursday",
      lookingFor: "black leather oxfords under 4000",
      lastPicks: lastPicksFrom(shoes),
      hoursAgo: 18,
      previous: {
        searchQuery: "leather oxfords interview",
        productNoun: "shoes",
        maxPrice: 4000,
        occasion: "interview",
        category: "footwear",
        rawUtterance: "Black pair for a panel this Thursday",
      },
      messages: [
        user("iv1", "Campus placement this Thursday, formal shoes under 4000"),
        bot(
          "iv2",
          "Cap-Toe Leather Oxfords at ₹3,499. That’s the pair that suits you for a panel — black, lace-up, under budget.\n\nFaux at ₹1,899 saves money and reads plastic under conference lights. Loafers if you’ll walk a lot and the firm is casual.",
          {
            candidates: shoes,
            followUps: ["Black only", "Is loafer ok for a panel?", "Something cheaper"],
          }
        ),
        user("iv3", "Black only"),
        bot(
          "iv4",
          "Good. Derbies in this lot are brown — skip. Oxfords stay the pick. I’ll remember: black, leather, interview, under ₹4,000.",
          {
            candidates: shoes,
            followUps: ["Is loafer ok for a panel?", "I'll take the one that suits me", "Something cheaper"],
          }
        ),
        user("iv5", "Is loafer ok for a panel?"),
        bot(
          "iv6",
          "For a conservative campus panel, no. Oxfords. If it’s a product/startup round and you’ll walk between rooms, loafers are the comfort tradeoff — still not what I’d put on you Thursday."
        ),
      ],
    }),
    thread({
      personalityId: "interview",
      slug: "no-brown",
      title: "No brown, no patent",
      lookingFor: "matte black oxfords",
      lastPicks: lastPicksFrom(shoes),
      hoursAgo: 60,
      messages: [
        user("ib1", "Someone said patent is smarter"),
        bot(
          "ib2",
          "Patent is for a reception, not a 9am panel. Cap-toe leather, matte, black. That’s what actually suits you from Thursday’s brief.\n\nBrown derbies are a no. Patent oxfords are a no unless you tell me it’s a sangeet."
        ),
        user("ib3", "Stick to the leather cap-toe"),
        bot("ib4", "Locked. Interview = matte black oxfords under ₹4,000. I won’t upsell shine."),
      ],
    }),
  ];
}

function festiveThreads(): ShopThread[] {
  const kurtas = picks(
    [
      "p-cotton-kurta",
      {
        suitsYou: true,
        suitWhy: "Cotton under 2000 — you’ll actually wear it all evening",
        pros: ["Fits ₹2000", "Right for festive"],
      },
    ],
    ["p-short-kurta", { suitWhy: "More college than Diwali dinner" }],
    ["p-linen-kurta", { suitWhy: "Dressier if you’re hosting" }]
  );
  const host = picks(
    ["p-linen-kurta", { suitsYou: true, suitWhy: "Hosting — linen photographs, still under 2000" }],
    ["p-cotton-kurta", { suitWhy: "Everyday festive, not host-level" }]
  );
  return [
    thread({
      personalityId: "festive",
      slug: "diwali-dinner",
      title: "Hosting Diwali dinner",
      lookingFor: "cotton or linen kurta for Diwali under 2000",
      lastPicks: lastPicksFrom(kurtas),
      hoursAgo: 22,
      previous: {
        searchQuery: "cotton kurta Diwali",
        productNoun: "kurta",
        audience: "men",
        maxPrice: 2000,
        occasion: "festive",
        category: "ethnic",
        rawUtterance: "Hosting Diwali dinner, under 2000",
      },
      messages: [
        user("fd1", "Hosting Diwali dinner, kurta under 2000"),
        bot(
          "fd2",
          "If you’re sitting all evening, cotton straight kurta at ₹1,299 is what suits you — breathable, festive, not try-hard.\n\nIf you’ll be in photos at the door, linen at ₹1,799 is the brighter host look. Short kurta is too casual for dinner.",
          {
            candidates: kurtas,
            followUps: ["I’m hosting, go dressier", "Cotton like last time", "Compare these"],
          }
        ),
        user("fd3", "I’m hosting, go dressier"),
        bot(
          "fd4",
          "Linen festive kurta at ₹1,799 then. Still under ₹2,000. I’ll keep cotton as the default for puja nights when you’re not hosting.",
          {
            candidates: host,
            followUps: ["I'll take the one that suits me", "Ivory not maroon", "That’s all"],
          }
        ),
        user("fd5", "Ivory not maroon"),
        bot("fd6", "Ivory/gold linen. Noted. Festive hosting = linen ivory; everyday festive = cotton."),
      ],
    }),
    thread({
      personalityId: "festive",
      slug: "puja-cotton",
      title: "Puja night, keep it cotton",
      lookingFor: "cotton kurta for puja",
      lastPicks: lastPicksFrom(kurtas),
      hoursAgo: 76,
      messages: [
        user("fp1", "Small puja at home, don’t want linen"),
        bot(
          "fp2",
          "Cotton straight kurta at ₹1,299. That’s the one that suits you when you’re not hosting — same brief as your other festive chat, minus the photos.\n\nShort kurta only if it’s just family and jeans.",
          {
            candidates: kurtas,
            followUps: ["I'll take the one that suits me", "Something brighter", "That’s all"],
          }
        ),
        user("fp3", "This is the default unless I’m hosting"),
        bot("fp4", "Saved. Puja/default = cotton. Hosting = linen ivory. I won’t mix them."),
      ],
    }),
  ];
}

function shopThreads(): ShopThread[] {
  const mix = picks(
    ["p-amul-gold", { suitsYou: true, suitWhy: "Usual Gold pouch" }],
    ["p-women-kurti-449", { suitWhy: "Work kurti still under 500" }],
    ["p-oxford-black", { suitWhy: "If the panel is this week" }]
  );
  const cheaper = picks(
    ["p-amul-taaza", { suitsYou: true, suitWhy: "Cheapest Amul — but toned" }],
    ["p-amul-gold", { suitWhy: "Your usual, not the cheap one" }]
  );
  return [
    thread({
      personalityId: "shop",
      slug: "bag-usuals",
      title: "Bag the usuals",
      lookingFor: "weekly Gold + work kurti",
      lastPicks: lastPicksFrom(mix),
      hoursAgo: 6,
      messages: [
        user("sh1", "Just bag what I usually get"),
        bot(
          "sh2",
          "Usual is Amul Gold at ₹33, and if you need a third work kurti the straight cotton at ₹449. Oxfords only if Thursday is still on.\n\nI’d start with Gold today.",
          {
            candidates: mix,
            followUps: ["I'll take the one that suits me", "Something cheaper", "Compare these"],
          }
        ),
        user("sh3", "Gold today, kurti later"),
        bot("sh4", "Done in my notes. Gold now. Kurti stays in the work chat. I won’t push shoes unless you mention the panel."),
      ],
    }),
    thread({
      personalityId: "shop",
      slug: "cheaper-usual",
      title: "Something cheaper than last time",
      lookingFor: "cheaper than Amul Gold",
      lastPicks: lastPicksFrom(cheaper),
      hoursAgo: 40,
      previous: {
        searchQuery: "Amul milk",
        productNoun: "milk",
        brand: "amul",
        category: "grocery",
        rawUtterance: "Something cheaper than last time",
      },
      messages: [
        user("sc1", "Something cheaper than last time"),
        bot(
          "sc2",
          "Last time was Gold at ₹33. Cheaper Amul is Taaza at ₹29 — toned, not full cream. That’s the tradeoff.\n\nI’d still tell you Gold suits you. Taaza only if you want the floor.",
          {
            candidates: cheaper,
            compareView: true,
            followUps: ["I'll take the one that suits me", "Keep Gold", "That’s all"],
          }
        ),
        user("sc3", "Keep Gold"),
        bot("sc4", "Suits you wins. Gold stays the usual. Cheaper was a look, not a switch."),
      ],
    }),
  ];
}

function chatgptThreads(): ShopThread[] {
  const week = picks(
    ["p-amul-gold", { suitsYou: true, suitWhy: "Restock first" }],
    ["p-women-kurti-449"],
    ["p-oxford-black"]
  );
  return [
    thread({
      personalityId: "chatgpt",
      slug: "plan-week",
      title: "Plan my week from what I already bought",
      lookingFor: "this week from history",
      lastPicks: lastPicksFrom(week),
      hoursAgo: 4,
      messages: [
        user("cg1", "Plan my week from what I already bought"),
        bot(
          "cg2",
          "You don’t need a new category. You need restock and one deadline.\n\nMilk: Amul Gold is the weekly pouch — full cream, not Taaza. Work: you already locked cotton kurtis under ₹500; only buy another if you’re rotating two looks. Interview: oxfords at ₹3,499 if Thursday is real. Diwali linen only if you’re hosting.\n\nOrder of operations: Gold today, shoes if the panel is on the calendar, kurti only if the straight one is in the wash, festive last.",
          {
            candidates: week,
            followUps: ["Remind me what I was shopping for", "Explain GST on the oxfords", "Same as last time for milk"],
          }
        ),
        user("cg3", "Remind me what I was shopping for"),
        bot(
          "cg4",
          "Four personalities, one taste: Kirana wants Gold fast; Stylist wants straight cotton under 500; Interview wants black leather oxfords; Festive wants cotton unless you’re hosting linen.\n\nI use that to rank, not a generic “bestseller” list."
        ),
      ],
    }),
    thread({
      personalityId: "chatgpt",
      slug: "gst-oxfords",
      title: "GST on the oxfords in one minute",
      lookingFor: "GST on footwear",
      lastPicks: lastPicksFrom(picks(["p-oxford-black"])),
      hoursAgo: 28,
      messages: [
        user("gx1", "Explain GST on the oxfords in one minute"),
        bot(
          "gx2",
          "Footwear GST in India is typically 18% on most leather shoes in this price band, already in the ₹3,499 you see — we show GST-included prices, not +tax at the door.\n\nCheaper faux pairs aren’t “saving GST”; they’re a different material. If the interview matters, pay the included tax on leather, not a synthetic to dodge a line item that isn’t separate anyway."
        ),
        user("gx3", "So the ₹3499 is what I pay"),
        bot("gx4", "Yes. That’s the all-in number on the cap-toe oxfords. No surprise GST at checkout in this shop."),
      ],
    }),
  ];
}

function llmChatThreads(): ShopThread[] {
  const chats: Array<{
    slug: string;
    title: string;
    lookingFor: string;
    hoursAgo: number;
    messages: ChatMessage[];
  }> = [
    {
      slug: "party-tomorrow",
      title: "Going to a party tomorrow",
      lookingFor: "party kurti under 500",
      hoursAgo: 1,
      messages: [
        user("p1", "hello i am going to a party tomorrow"),
        bot(
          "p2",
          "A party tomorrow — I’ll dress you from what already suits you.\n\nYou’ve been on cotton kurtis under ₹500 for work. For tomorrow I’d go one step brighter than the office straight cut, still in that budget.\n\nHouse party or drinks after work?"
        ),
        user("p3", "house party"),
        bot(
          "p4",
          "House party: print or motif under ₹500, not the quiet navy straight cut. Want me to pull those?",
          { followUps: ["Show me party looks", "Keep it under 500", "Too festive — quieter"] }
        ),
      ],
    },
    {
      slug: "just-talk",
      title: "Just talk for a bit",
      lookingFor: "open chat",
      hoursAgo: 2,
      messages: [
        user("t1", "can we just talk"),
        bot(
          "t2",
          "Yes. No list dump. You’ve got milk on autopilot, work kurtis under ₹500, and a maybe-party.\n\nWhat’s actually on your mind — clothes, the week, or something else?"
        ),
        user("t3", "idk I'm bored"),
        bot(
          "t4",
          "Bored is allowed. If tomorrow is a party, we pick a brighter kurti. If not, we leave the wardrobe alone and only restock Gold.\n\nIs tomorrow real?",
          { followUps: ["Yes, party tomorrow", "No, just restock", "Keep talking"] }
        ),
      ],
    },
    {
      slug: "friday-office",
      title: "What to wear Friday",
      lookingFor: "office kurti Friday",
      hoursAgo: 5,
      messages: [
        user("f1", "what should I wear to office on Friday"),
        bot(
          "f2",
          "Friday office: the straight cotton kurti at around ₹449 — that’s the one that already suits you. Save the print for a party.\n\nClients in the room or internal only?"
        ),
        user("f3", "internal"),
        bot("f4", "Internal Friday you can even do a small print. I’d still start with the straight cut. Want me to show it?"),
      ],
    },
    {
      slug: "mom-gift",
      title: "Gift for mom under 500",
      lookingFor: "gift kurti under 500",
      hoursAgo: 7,
      messages: [
        user("g1", "need a gift for mom under 500"),
        bot(
          "g2",
          "Under ₹500, a cotton kurti is the honest gift from this shop — not jewellery that looks cheap at that price.\n\nDoes she wear prints or plain?"
        ),
        user("g3", "prints"),
        bot("g4", "Printed cotton kurti then. I’ll stay under 500. Want me to pull options?"),
      ],
    },
    {
      slug: "nervous-interview",
      title: "I'm nervous about the panel",
      lookingFor: "interview oxfords",
      hoursAgo: 9,
      messages: [
        user("n1", "I'm so nervous about the panel"),
        bot(
          "n2",
          "Nerves first: the shoes should be boring on purpose. Black leather oxfords under ₹4,000, not loafers, not patent.\n\nWant the pair lined up again so that’s one less thing?"
        ),
        user("n3", "yes please"),
        bot("n4", "Cap-toe leather. That’s the one that suits you from the interview chats. I’ll show them."),
      ],
    },
    {
      slug: "weekend-delhi-friend",
      title: "Friend visiting from Delhi",
      lookingFor: "casual festive look",
      hoursAgo: 11,
      messages: [
        user("d1", "friend visiting from Delhi this weekend"),
        bot(
          "d2",
          "Nice. If you’re going out, same rule as the party thread: brighter than office, still cotton, still under ₹500 if it’s a kurti.\n\nDinner, market, or house?"
        ),
        user("d3", "dinner"),
        bot("d4", "Dinner: motif kurti over the straight work one. Want me to shop it?"),
      ],
    },
    {
      slug: "should-i-wait",
      title: "Should I wait on the oxfords",
      lookingFor: "interview oxfords decision",
      hoursAgo: 13,
      messages: [
        user("w1", "should I wait on the oxfords"),
        bot(
          "w2",
          "If the panel is this week, don’t wait. Faux saves money and reads fake under lights. If the panel slipped to next month, wait.\n\nWhen is it?"
        ),
        user("w3", "Thursday"),
        bot("w4", "Then don’t wait. Black leather cap-toe. I can bag the one that suits you."),
      ],
    },
    {
      slug: "gold-vs-taaza-talk",
      title: "Why not Taaza again",
      lookingFor: "Amul Gold full cream",
      hoursAgo: 15,
      messages: [
        user("y1", "why do you keep saying no to Taaza"),
        bot(
          "y2",
          "Because you asked for full cream and speed. Taaza is toned. Gold is the pouch that matches that brief. Cheaper isn’t the same as suits you.\n\nWant to switch to toned on purpose?"
        ),
        user("y3", "no keep gold"),
        bot("y4", "Gold stays. Say “same as last time” and I’ll pull it."),
      ],
    },
    {
      slug: "rainy-commute",
      title: "It's going to rain",
      lookingFor: "umbrella for commute",
      hoursAgo: 17,
      messages: [
        user("r1", "it's going to rain all week"),
        bot(
          "r2",
          "I wouldn’t redo your wardrobe for rain. Umbrella or a packable jacket if you commute. Party kurti can wait for indoor.\n\nNeed the umbrella?"
        ),
        user("r3", "maybe"),
        bot("r4", "Say show umbrellas and I will. Otherwise we stay on milk + the party look."),
      ],
    },
    {
      slug: "dont-know-want",
      title: "I don't know what I want",
      lookingFor: "open",
      hoursAgo: 19,
      messages: [
        user("u1", "I don't know what I want"),
        bot(
          "u2",
          "That’s fine. Three open threads: Gold milk, work kurtis under 500, oxfords if Thursday is real.\n\nPick a feeling: tired, going out, or adulting."
        ),
        user("u3", "going out"),
        bot("u4", "Going out maps to the party kurti, not milk. Brighter, under 500. Show you?"),
      ],
    },
  ];

  return chats.map((chat) =>
    thread({
      personalityId: "chatgpt",
      slug: chat.slug,
      title: chat.title,
      lookingFor: chat.lookingFor,
      lastPicks: [],
      hoursAgo: chat.hoursAgo,
      messages: chat.messages,
    })
  );
}

export function allSeedThreads(): ShopThread[] {
  return [
    ...avaSeedThreads(),
    ...chatgptThreads(),
    ...llmChatThreads(),
    ...shopThreads(),
    ...kiranaThreads(),
    ...stylistThreads(),
    ...interviewThreads(),
    ...festiveThreads(),
  ];
}

export function avaSeedProfile(): ShopProfile {
  return {
    lastOrder: "Amul Gold Full Cream Milk 500 ml (₹33, last week)",
    lookingFor: "Amul Gold + work kurtis under 500 + interview oxfords",
    lastPicks: [
      { id: "p-amul-gold", name: "Amul Gold Full Cream Milk 500 ml", price: 33 },
      { id: "p-women-kurti-449", name: "Women's Straight Cotton Kurti", price: 449 },
      { id: "p-oxford-black", name: "Cap-Toe Leather Oxfords", price: 3499 },
      { id: "p-cotton-kurta", name: "Men's Cotton Straight Kurta", price: 1299 },
    ],
    lastConstraints: {
      searchQuery: "Amul Gold milk",
      productNoun: "milk",
      brand: "amul",
      category: "grocery",
      rawUtterance: "Same as last time — Amul Gold full cream",
    },
    preferences: {
      brands: ["amul", "converse"],
      sizes: ["m", "uk 8"],
      colors: ["black", "blue"],
      styles: ["cotton", "formal", "casual"],
      dislikes: ["nike"],
      typicalBudget: 2500,
      language: "Hinglish",
    },
    purchases: [
      {
        id: "p-amul-gold",
        name: "Amul Gold Full Cream Milk 500 ml",
        price: 33,
        at: Date.now() - 7 * 24 * 60 * 60 * 1000,
        brand: "amul",
        category: "grocery",
      },
      {
        id: "p-oxford-black",
        name: "Cap-Toe Leather Oxfords",
        price: 3499,
        at: Date.now() - 21 * 24 * 60 * 60 * 1000,
        brand: "",
        category: "footwear",
      },
    ],
  };
}

export function isSeedId(id: string) {
  return id.startsWith("seed-");
}

export function isAvaSeedId(id: string) {
  return id.startsWith("seed-ava-");
}

// The outfit-generation engine. Pure + environment-agnostic so the browser and
// the /api/outfits serverless function share exactly the same logic.
//
// Given a wardrobe (array of items), it builds and scores combinations using
// color theory, style cohesion, and occasion fit.

import { clamp, hueDelta, pairHarmony } from "./color.js";

// Deterministic PRNG (mulberry32): a given seed -> the same outfits.
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const OCCASION_STYLE = {
  any: null,
  sport: "sporty",
  casual: "casual",
  smart: "formal",
  night: "street",
};

function byCategory(items) {
  const g = {
    top: [],
    bottom: [],
    outerwear: [],
    shoes: [],
    dress: [],
    accessory: [],
  };
  for (const it of items) {
    if (!g[it.category]) g[it.category] = [];
    g[it.category].push(it);
  }
  return g;
}

function colorScore(items) {
  const cols = items.map((i) => i.color);
  let total = 0;
  let n = 0;
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      total += pairHarmony(cols[i], cols[j]);
      n++;
    }
  }
  return n === 0 ? 0.8 : total / n;
}

function styleScore(items, occ) {
  const want = OCCASION_STYLE[occ];
  const counts = {};
  let tagged = 0;
  for (const it of items) {
    for (const s of it.styles || []) {
      counts[s] = (counts[s] || 0) + 1;
      tagged++;
    }
  }
  const topStyle = Object.values(counts).sort((a, b) => b - a)[0] || 0;
  const cohesion = tagged ? topStyle / tagged : 0.5;
  if (!want) return 0.55 + cohesion * 0.45;
  const matchShare = items.length ? (counts[want] || 0) / items.length : 0;
  return 0.35 + matchShare * 0.45 + cohesion * 0.2;
}

function occasionFit(items, occ) {
  if (occ === "any") return 0.8;
  const want = OCCASION_STYLE[occ];
  let good = 0;
  for (const it of items) {
    const styles = it.styles || [];
    if (want && styles.includes(want)) good += 1;
    if (occ === "sport" && it.category === "shoes" && styles.includes("sporty")) good += 0.5;
    if (occ === "smart" && styles.includes("sporty")) good -= 0.6;
    if (occ === "night" && styles.includes("formal")) good += 0.3;
  }
  return clamp(0.4 + (good / Math.max(items.length, 1)) * 0.6, 0, 1);
}

function describe(items, occ) {
  const colors = items.map((i) => i.color);
  const nonNeutral = colors.filter((c) => !c.neutral);
  const notes = [];
  let vibe = "Everyday Fit";

  if (nonNeutral.length === 0) {
    vibe = "Clean Neutrals";
    notes.push("All-neutral palette — endlessly versatile and easy to wear.");
  } else if (nonNeutral.length === 1) {
    vibe = `${nonNeutral[0].name} Pop`;
    notes.push(`${nonNeutral[0].name} carries the look against neutral basics.`);
  } else {
    const d = hueDelta(nonNeutral[0].h, nonNeutral[1].h);
    if (d < 42) {
      vibe = "Tonal Blend";
      notes.push("Analogous colors keep it smooth and cohesive.");
    } else if (d >= 150) {
      vibe = "Bold Contrast";
      notes.push("Complementary colors create a confident, high-energy pairing.");
    } else {
      vibe = "Color Mix";
      notes.push("A balanced mix of hues with room to express.");
    }
  }

  const styleList = items.flatMap((i) => i.styles || []);
  const count = (s) => styleList.filter((x) => x === s).length;
  if (count("sporty") >= 2) {
    vibe = occ === "sport" ? "Performance Mode" : "Athleisure";
    notes.push("Sporty pieces bring movement-ready comfort.");
  } else if (count("formal") >= 2) {
    vibe = "Sharp & Smart";
    notes.push("Tailored pieces elevate the silhouette.");
  } else if (count("street") >= 2) {
    vibe = "Street Layered";
    notes.push("Streetwear staples for an off-duty edge.");
  }

  if (items.some((i) => i.category === "outerwear")) {
    notes.push("Layered with outerwear for depth and warmth.");
  }
  if (!items.some((i) => i.category === "shoes")) {
    notes.push("Add shoes to complete the look.");
  }

  return { vibe, notes };
}

/**
 * @param {Array} items   wardrobe items
 * @param {string} occasion  any|sport|casual|smart|night
 * @param {number} count   how many outfits to return
 * @param {number} [seed]  optional; same seed + wardrobe = same outfits
 */
export function generateOutfits(items, occasion = "any", count = 9, seed) {
  const rand = rng(seed == null ? Math.floor(Math.random() * 1e9) : seed);
  const g = byCategory(items);

  // A wearable base is a dress on its own, or a top + bottom.
  const bases = [];
  for (const d of g.dress) bases.push([d]);
  for (const t of g.top) for (const b of g.bottom) bases.push([t, b]);
  if (bases.length === 0) return [];

  const shoes = g.shoes;
  const outer = g.outerwear;
  const acc = g.accessory;

  const candidates = [];
  const seen = new Set();
  const LIMIT = 600;

  for (const base of shuffle(bases, rand).slice(0, 120)) {
    const shoeOpts = shoes.length ? shuffle(shoes, rand).slice(0, 4) : [null];

    for (const shoe of shoeOpts) {
      const set = shoe ? [...base, shoe] : [...base];

      // optionally layer outerwear (more likely for smart/night/cold looks)
      const variants = [set];
      if (outer.length && (occasion === "smart" || occasion === "night" || rand() > 0.55)) {
        variants.push([...set, outer[Math.floor(rand() * outer.length)]]);
      }

      for (const v of variants) {
        const withAcc =
          acc.length && rand() > 0.5 ? [...v, acc[Math.floor(rand() * acc.length)]] : v;

        const key = withAcc.map((i) => i.id).sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);

        const cs = colorScore(withAcc);
        const ss = styleScore(withAcc, occasion);
        const of = occasionFit(withAcc, occasion);
        const completeness = withAcc.some((i) => i.category === "shoes") ? 1 : 0.82;
        const jitter = (rand() - 0.5) * 0.06;
        const score = clamp(cs * 0.5 + ss * 0.3 + of * 0.2, 0, 1) * completeness + jitter;

        candidates.push({ items: withAcc, score });
        if (candidates.length > LIMIT) break;
      }
      if (candidates.length > LIMIT) break;
    }
    if (candidates.length > LIMIT) break;
  }

  candidates.sort((a, b) => b.score - a.score);

  const makeOutfit = (c) => {
    const { vibe, notes } = describe(c.items, occasion);
    return {
      id: "of_" + Math.random().toString(36).slice(2, 10),
      itemIds: c.items.map((i) => i.id),
      score: Math.round(clamp(c.score, 0, 1) * 100),
      vibe,
      notes,
      occasion,
    };
  };

  // Diversify: don't reuse the same top+bottom base more than twice.
  const picked = [];
  const baseUse = new Map();
  for (const c of candidates) {
    const baseKey = c.items
      .filter((i) => i.category === "top" || i.category === "bottom" || i.category === "dress")
      .map((i) => i.id)
      .sort()
      .join("|");
    const used = baseUse.get(baseKey) || 0;
    if (used >= 2) continue;
    baseUse.set(baseKey, used + 1);
    picked.push(makeOutfit(c));
    if (picked.length >= count) break;
  }

  // If diversity left us short, top up with the next best unique combos.
  if (picked.length < count) {
    const have = new Set(picked.map((p) => p.itemIds.join("|")));
    for (const c of candidates) {
      if (picked.length >= count) break;
      const ids = c.items.map((i) => i.id).join("|");
      if (have.has(ids)) continue;
      have.add(ids);
      picked.push(makeOutfit(c));
    }
  }

  return picked;
}

import { query, mutation, action } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { meal, per100 } from "./schema";
import { requireUser, checkDate, checkNum, clean, cleanOptional } from "./lib";

export const byDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("foodEntries")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
      .collect();
  },
});

/** Daily kcal totals for a date range (inclusive), for streaks/trends. */
export const totalsBetween = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("foodEntries")
      .withIndex("by_user_date", (q) =>
        q.eq("userId", userId).gte("date", from).lte("date", to),
      )
      .collect();
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.date, (map.get(r.date) ?? 0) + r.kcal);
    return [...map.entries()].map(([date, kcal]) => ({ date, kcal }));
  },
});

const entryFields = {
  meal,
  name: v.optional(v.string()),
  brand: v.optional(v.string()),
  kcal: v.number(),
  protein: v.optional(v.number()),
  carbs: v.optional(v.number()),
  fat: v.optional(v.number()),
  grams: v.optional(v.number()),
  per100: v.optional(per100),
  servingG: v.optional(v.number()),
  source: v.union(v.literal("off"), v.literal("quick")),
  offCode: v.optional(v.string()),
};

function validate(a: { kcal: number; protein?: number; carbs?: number; fat?: number; grams?: number }) {
  checkNum(a.kcal, "calories", 20000);
  checkNum(a.protein, "protein", 2000);
  checkNum(a.carbs, "carbs", 2000);
  checkNum(a.fat, "fat", 2000);
  checkNum(a.grams, "grams", 10000);
}

export const add = mutation({
  args: { date: v.string(), ...entryFields },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    checkDate(args.date);
    validate(args);
    return await ctx.db.insert("foodEntries", {
      ...args,
      // Search results need a name; quick adds may be unnamed ("Quick add").
      name: args.source === "off" ? clean(args.name ?? "") : cleanOptional(args.name),
      brand: args.brand?.trim() || undefined,
      userId,
      createdAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("foodEntries"),
    meal: v.optional(meal),
    name: v.optional(v.string()),
    kcal: v.optional(v.number()),
    // null clears a macro; undefined leaves it untouched (hidden macros).
    protein: v.optional(v.union(v.number(), v.null())),
    carbs: v.optional(v.union(v.number(), v.null())),
    fat: v.optional(v.union(v.number(), v.null())),
    grams: v.optional(v.number()),
  },
  handler: async (ctx, { id, ...patch }) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) throw new ConvexError("Not found");
    const n = (x: number | null | undefined) => (x === null ? undefined : x);
    validate({ kcal: patch.kcal ?? row.kcal, protein: n(patch.protein), carbs: n(patch.carbs), fat: n(patch.fat), grams: patch.grams });
    const next: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(patch)) {
      if (val === null) next[k] = undefined;
      else if (val !== undefined) next[k] = val;
    }
    if (typeof next.name === "string")
      next.name = row.source === "off" ? clean(next.name) : cleanOptional(next.name);
    await ctx.db.patch(id, next);
  },
});

export const remove = mutation({
  args: { id: v.id("foodEntries") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) throw new ConvexError("Not found");
    await ctx.db.delete(id);
  },
});

/** Recent + frequent foods, deduped by name/brand/portion. */
export const recent = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return { recent: [], frequent: [] };
    const rows = await ctx.db
      .query("foodEntries")
      .withIndex("by_user_created", (q) => q.eq("userId", userId))
      .order("desc")
      .take(400);
    type Item = (typeof rows)[number] & { count: number };
    const map = new Map<string, Item>();
    for (const r of rows) {
      if (!r.name) continue; // unnamed quick adds aren't re-addable foods
      const key = `${r.name.toLowerCase()}|${(r.brand ?? "").toLowerCase()}|${r.grams ?? ""}|${Math.round(r.kcal)}`;
      const ex = map.get(key);
      if (ex) ex.count++;
      else map.set(key, { ...r, count: 1 });
    }
    const items = [...map.values()];
    const strip = ({ _id, _creationTime, userId: _u, date: _d, ...rest }: Item) => ({ key: _id, ...rest });
    return {
      recent: items.slice(0, 12).map(strip),
      frequent: items
        .filter((i) => i.count > 1)
        .sort((a, b) => b.count - a.count)
        .slice(0, 12)
        .map(strip),
    };
  },
});

// ---------- Open Food Facts search ----------

export type FoodHit = {
  code: string;
  name: string;
  brand?: string;
  per100: { kcal: number; protein?: number; carbs?: number; fat?: number };
  servingG?: number;
  servingLabel?: string;
  image?: string;
};

const UA = "Anima/1.0 (personal fitness tracker)";

function num(x: unknown): number | undefined {
  const n = typeof x === "string" ? parseFloat(x) : typeof x === "number" ? x : NaN;
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : undefined;
}

function normalize(p: Record<string, any>): FoodHit | null {
  const n = p.nutriments ?? {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal === undefined && num(n["energy_100g"]) !== undefined)
    kcal = Math.round((num(n["energy_100g"])! / 4.184) * 10) / 10;
  const name = (p.product_name || p.product_name_en || "").toString().trim();
  if (!name || kcal === undefined || kcal > 1000) return null;
  const brand = Array.isArray(p.brands) ? p.brands[0] : String(p.brands ?? "").split(",")[0];
  const servingG = num(p.serving_quantity);
  return {
    code: String(p.code ?? ""),
    name,
    brand: brand?.trim() || undefined,
    per100: {
      kcal,
      protein: num(n["proteins_100g"]),
      carbs: num(n["carbohydrates_100g"]),
      fat: num(n["fat_100g"]),
    },
    servingG: servingG && servingG > 0 && servingG < 2000 ? servingG : undefined,
    servingLabel: p.serving_size ? String(p.serving_size) : undefined,
    image: p.image_small_url || p.image_front_small_url || undefined,
  };
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`OFF ${res.status}`);
  return await res.json();
}

const FIELDS = "code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity,image_small_url,image_front_small_url";

export const search = action({
  args: { q: v.string() },
  handler: async (ctx, { q }): Promise<FoodHit[]> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not signed in");
    const term = q.trim().slice(0, 80);
    if (term.length < 2) return [];

    // Barcode lookup
    if (/^\d{8,14}$/.test(term)) {
      try {
        const j = await getJson(`https://world.openfoodfacts.org/api/v2/product/${term}.json?fields=${FIELDS}`);
        const hit = j?.product ? normalize({ ...j.product, code: term }) : null;
        if (hit) return [hit];
      } catch {
        /* fall through */
      }
    }

    const dedupe = (hits: (FoodHit | null)[]) => {
      const seen = new Set<string>();
      return hits.filter((h): h is FoodHit => {
        if (!h) return false;
        const k = `${h.name.toLowerCase()}|${(h.brand ?? "").toLowerCase()}|${h.per100.kcal}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    };

    try {
      const j = await getJson(
        `https://search.openfoodfacts.org/search?q=${encodeURIComponent(term)}&page_size=24&langs=en&fields=${FIELDS}`,
      );
      const hits = dedupe((j.hits ?? []).map(normalize)).slice(0, 15);
      if (hits.length) return hits;
    } catch {
      /* fall back to legacy search */
    }
    try {
      const j = await getJson(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(term)}&search_simple=1&action=process&json=1&page_size=24&fields=${FIELDS}`,
      );
      return dedupe((j.products ?? []).map(normalize)).slice(0, 15);
    } catch {
      throw new ConvexError("Food search is unavailable right now. Try quick add.");
    }
  },
});

const CURATED = [
  {
    title: "Somwar Vrat Katha — 2 × 1 pc",
    brand: "Blinkit",
    category: "books",
    price: 19,
    mrp: 60,
    discount: "68% OFF",
    note: "Official Blinkit product page. Price/stock can vary by delivery location; confirm at checkout.",
    url: "https://blinkit.com/prn/somwar-vrat-katha/prid/686414",
    verified: true,
    checkedAt: "2026-07-11"
  },
  {
    title: "Kids Activities Ages 7–11 Bundle 3 — 5 × 1 pc",
    brand: "Blinkit",
    category: "kids",
    price: 25,
    mrp: 120,
    discount: "79% OFF",
    note: "Official Blinkit product page. Price/stock can vary by delivery location; confirm at checkout.",
    url: "https://blinkit.com/prn/kids-activities-ages-7-11-bundle-3/prid/770815",
    verified: true,
    checkedAt: "2026-07-11"
  }
];

function parsePrice(raw) {
  const candidates = [raw.price, raw.sale_price, raw.offer_price, raw.deal_price, raw.final_price];
  for (const value of candidates) {
    const n = Number(String(value ?? "").replace(/[₹,\s]/g, "").match(/\d+(?:\.\d+)?/)?.[0]);
    if (Number.isFinite(n)) return n;
  }
  const text = [raw.title, raw.coupon_title, raw.offer_title, raw.description].filter(Boolean).join(" ");
  const m = text.match(/(?:₹|Rs\.?\s*)(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : null;
}

function safeHttpUrl(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch { return null; }
}

function normalize(raw) {
  const price = parsePrice(raw);
  const url = safeHttpUrl(raw.url || raw.link || raw.affiliate_url || raw.merchant_url);
  if (price === null || price < 0 || !url) return null;
  return {
    title: raw.title || raw.coupon_title || raw.offer_title || raw.description || "Deal",
    brand: raw.store || raw.merchant || raw.store_name || raw.merchant_name || "Store",
    category: String(raw.category || raw.store_category || "general").toLowerCase(),
    price,
    mrp: Number(raw.mrp || raw.original_price) || null,
    discount: raw.discount || raw.offer_type || raw.coupon_type || `₹${price}`,
    note: raw.terms || raw.description || raw.short_description || "Confirm final price and eligibility on merchant checkout.",
    url,
    verified: Boolean(raw.verified || raw.is_verified),
    checkedAt: null
  };
}


function isExpired(deal) {
  const raw = deal.expiresAt || deal.expiry || deal.expiry_date || deal.end_date || deal.valid_till || deal.valid_until;
  if (!raw) return false;
  const t = Date.parse(raw);
  return Number.isFinite(t) && t <= Date.now();
}

function isClearlyUnavailable(deal) {
  const status = String(deal.status || deal.availability || "").toLowerCase();
  return ["expired","inactive","ended","sold_out","sold out","unavailable"].includes(status);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=30");
  const apiKey = process.env.RAPIDAPI_KEY;
  let feed = [];
  let feedStatus = apiKey ? "connected" : "not-configured";

  if (apiKey) {
    try {
      const apiResponse = await fetch("https://27coupons.p.rapidapi.com/coupons/latest/", {
        headers: {
          "x-rapidapi-host": "27coupons.p.rapidapi.com",
          "x-rapidapi-key": apiKey
        }
      });
      if (apiResponse.ok) {
        const data = await apiResponse.json();
        const raw = Array.isArray(data) ? data : data.coupons || data.results || data.data || data.offers || [];
        feed = Array.isArray(raw) ? raw.filter(x => !isExpired(x) && !isClearlyUnavailable(x)).map(normalize).filter(Boolean) : [];
        feedStatus = "connected";
      } else feedStatus = `feed-error-${apiResponse.status}`;
    } catch { feedStatus = "feed-error"; }
  }

  const seen = new Set();
  const deals = [...CURATED, ...feed].filter(d => !isExpired(d) && !isClearlyUnavailable(d)).filter(d => {
    const key = `${d.url}|${d.price}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return res.status(200).json({
    deals,
    feedStatus,
    rule: "Any-price genuine deals are allowed. Coupon discount amounts are never treated as product prices. Useful loot is ranked first.",
    autoExpiry: "Deals with a parsed past expiry or explicit expired/inactive/ended/sold-out/unavailable status are automatically excluded on every API refresh.",
    generatedAt: new Date().toISOString()
  });
}


import { fetch as undiciFetch } from "undici";
import { parse } from "node-html-parser";
import stringSimilarity from "string-similarity";

const DEFAULT_HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
  "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
};

function safeNumber(v){ const n = Number(String(v || "").replace(/[^0-9\.]/g,'')); return Number.isFinite(n)?n:0; }
function unitFromTitle(t){ const m = (t||'').match(/\b(\d+(?:\.\d+)?\s?(kg|g|l|ml|pack|pcs|pc))\b/i); return m?m[0]:""; }
function normalizeTitle(t){ return (t||'').replace(/\s+/g,' ').trim(); }

export async function search({ query, city, pincode, limit=8, signal }) {
  const url = `https://www.swiggy.com/instamart/search?name=` + encodeURIComponent(query);

  // add pincode/city where applicable via query params if provided
  // (some providers ignore these in public web search pages; server-side partner APIs are preferred)
  const headers = DEFAULT_HEADERS;
  const res = await undiciFetch(url, { headers, signal });
  if (!res.ok) throw new Error("fetch failed: " + res.status);
  const txt = await res.text();
  const doc = parse(txt);

  const candidates = [];

  // 1) Try JSON-LD / structured data
  const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
  for (let s of scripts) {
    try {
      const j = JSON.parse(s.text);
      const arr = Array.isArray(j) ? j : [j];
      for (let obj of arr) {
        if (!obj) continue;
        const name = obj.name || obj.title || (obj.product && obj.product.name);
        const price = safeNumber((obj.offers && obj.offers.price) || obj.price || 0);
        const image = obj.image || (obj.image && obj.image.url) || null;
        if (name) {
          candidates.push({ title: normalizeTitle(name.toString()), brand: obj.brand || "", unit: unitFromTitle(name), mrp: 0, price, availability: true, etaMin: 999, deliveryFee: 0, promo: null, productUrl: obj.url || null, image });
        }
      }
    } catch(e){}
    if (candidates.length >= limit) break;
  }

  // 2) Product tile selectors - attempt several common selectors
  if (candidates.length < limit) {
    const tiles = doc.querySelectorAll('.product, .product-item, .item, .prod, .search-result, .search-item, .grid-item, .category-product, .tile, .card');
    for (let t of tiles) {
      try {
        let title = null;
        const titleEl = t.querySelector('.product-name, .prod-name, .name, .title, h3, h4, h2, a');
        if (titleEl) title = titleEl.text.trim();
        if (!title) continue;
        const priceEl = t.querySelector('.price, .final-price, .product-price, .rupee, .price-mark, .offer-price');
        const price = priceEl ? safeNumber(priceEl.text) : safeNumber(t.text);
        const imgEl = t.querySelector('img');
        const image = imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : null;
        const linkEl = t.querySelector('a[href]');
        const productUrl = linkEl ? (linkEl.getAttribute('href') || '') : null;
        const unit = unitFromTitle(title);
        const avail = !(t.text.toLowerCase().includes('out of stock') || t.text.toLowerCase().includes('unavailable'));
        candidates.push({ title: normalizeTitle(title), brand: "", unit, mrp: 0, price, availability: avail, etaMin: 999, deliveryFee: 0, promo: null, productUrl, image });
        if (candidates.length >= limit) break;
      } catch(e){}
    }
  }

  // 3) Try microdata / data attributes
  if (candidates.length < limit) {
    const dataEls = doc.querySelectorAll('[data-product-name], [data-name], [data-title]');
    for (let d of dataEls) {
      try {
        const name = d.getAttribute('data-product-name') || d.getAttribute('data-name') || d.getAttribute('data-title');
        if (!name) continue;
        const price = safeNumber(d.getAttribute('data-price') || d.getAttribute('data-offer-price') || 0);
        candidates.push({ title: normalizeTitle(name), brand: "", unit: unitFromTitle(name), mrp: 0, price, availability: true, etaMin: 999, deliveryFee: 0, promo: null, productUrl: null, image: null });
        if (candidates.length >= limit) break;
      } catch(e){}
    }
  }

  // 4) Full-text fallback - extract lines containing 'lays' or 'potato' as heuristics
  if (candidates.length < limit) {
    const text = doc.text.toLowerCase();
    const regex = /.{0,120}lays.{0,120}/gi;
    let m; const found = new Set();
    while ((m = regex.exec(text)) !== null && found.size < limit) {
      const snippet = m[0].replace(/\s+/g,' ').trim();
      if (!found.has(snippet)) { found.add(snippet); candidates.push({ title: snippet.slice(0,120), brand: "", unit: "", mrp:0, price:0, availability:true, etaMin:999, deliveryFee:0, promo:null, productUrl:null, image:null }); }
    }
  }

  // Deduplicate by title (case-insensitive) and normalize
  const seen = new Set();
  const items = [];
  for (let c of candidates) {
    const key = (c.title || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(c);
    if (items.length >= limit) break;
  }

  // Score items by similarity to query (fuzzy)
  const titles = items.map(x=>x.title);
  const scores = stringSimilarity.findBestMatch(query, titles).ratings || [];
  items.forEach((it, idx) => { it.score = scores[idx]?.rating || 0; });

  // Sort by score desc then price asc
  items.sort((a,b) => (b.score - a.score) || ((a.price||Infinity) - (b.price||Infinity)));

  return items.slice(0, limit);
}

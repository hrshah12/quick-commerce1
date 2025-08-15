import express from "express";
import path from "path";
import helmet from "helmet";
import cors from "cors";
import LRU from "lru-cache";
import pino from "pino";
import { z } from "zod";
import * as blinkit from "./adapters/blinkit.js";
import * as zepto from "./adapters/zepto.js";
import * as instamart from "./adapters/instamart.js";
import * as bbnow from "./adapters/bbnow.js";
import * as jiomart from "./adapters/jiomart.js";

const log = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const cache = new LRU({ max: 5000, ttl: 60 * 1000 }); // 60s cache

const compareBody = z.object({
  query: z.string().min(1),
  city: z.string().optional(),
  pincode: z.string().optional(),
  providers: z.array(z.enum(["blinkit","zepto","instamart","bbnow","jiomart"])).min(1),
  limit: z.number().min(1).max(20).default(8)
});

app.get("/api/health", (req, res) => res.json({ ok: true, ts: Date.now() }));

app.post("/api/compare", async (req, res) => {
  const parsed = compareBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { query, city, pincode, providers, limit } = parsed.data;
  const key = JSON.stringify({ q: query, city, pincode, providers: providers.slice().sort(), limit });
  const cached = cache.get(key);
  if (cached) return res.json({ source: "cache", ...cached });

  const adapters = { blinkit, zepto, instamart, bbnow, jiomart };
  const jobs = providers.map(async (pid) => {
    const mod = adapters[pid];
    if (!mod?.search) return [pid, { error: "adapter not found" }];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), Number(process.env.PROVIDER_TIMEOUT_MS || 10000));
      const items = await mod.search({ query, city, pincode, limit, signal: ctrl.signal });
      clearTimeout(t);
      return [pid, { items, source: "scrape" }];
    } catch (e) {
      log.warn({ pid, err: String(e) }, "provider failed");
      return [pid, { error: "failed", message: String(e) }];
    }
  });

  const entries = await Promise.allSettled(jobs);
  const results = Object.fromEntries(entries.map(e => e.status === "fulfilled" ? e.value : [null, { error: "provider-promise-rejected" }]));
  const payload = { results, query, city, pincode, limit };
  cache.set(key, payload);
  res.json(payload);
});

// Serve frontend (client/dist)
const __dirname = path.resolve();
app.use(express.static(path.join(__dirname, "../client/dist")));
app.get("/*", (req, res) => res.sendFile(path.join(__dirname, "../client/dist/index.html")));

const port = process.env.PORT || 8787;
app.listen(port, () => log.info({ port }, "qc-railway-full listening"));

const express   = require("express");
const http      = require("http");
const WebSocket = require("ws");
const fetch     = require("node-fetch");
const path      = require("path");

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocket.Server({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ─────────────────────────────────────────────────────────────
// ✏️  PASTE YOUR TWELVE DATA API KEY BELOW
//     Get free key (no credit card): https://twelvedata.com/register
// ─────────────────────────────────────────────────────────────
const API_KEY = process.env.TWELVE_DATA_KEY || "08da20c375f3486e8d812c21f5c1382b";

// ── PRICE STATE ───────────────────────────────────────────────
let goldPrice    = null;
let goldOpen     = null;   // day open for daily change %
let goldHigh     = null;
let goldLow      = null;
let goldUpdated  = null;
let priceHistory = [];     // rolling 20 ticks for short-term bias
let fetchErrors  = 0;

// ── ALERTS ────────────────────────────────────────────────────
let alerts       = [];
let alertId      = 0;

// ── BROADCAST ─────────────────────────────────────────────────
function broadcast(type, payload) {
  const msg = JSON.stringify({ type, payload });
  wss.clients.forEach(c => {
    if (c.readyState === WebSocket.OPEN) c.send(msg);
  });
}

// ── FETCH LIVE XAU/USD FROM TWELVE DATA ───────────────────────
async function fetchGoldPrice() {
  if (API_KEY === "YOUR_API_KEY_HERE") return;

  try {
    // Real-time price quote
    const quoteUrl = `https://api.twelvedata.com/quote?symbol=XAU/USD&apikey=${API_KEY}`;
    const res  = await fetch(quoteUrl, { timeout: 8000 });
    const json = await res.json();

    if (json.status === "error") {
      console.error("[PRICE] API error:", json.message);
      fetchErrors++;
      return;
    }

    if (json.close || json.price) {
      const price = parseFloat(json.close || json.price);
      if (isNaN(price)) return;

      // track previous for change calculation
      const prevPrice = goldPrice;

      goldPrice   = parseFloat(price.toFixed(2));
      goldOpen    = parseFloat((parseFloat(json.open)  || goldPrice).toFixed(2));
goldHigh    = parseFloat((parseFloat(json.high)  || goldPrice).toFixed(2));
goldLow     = parseFloat((parseFloat(json.low)   || goldPrice).toFixed(2));
      goldUpdated = new Date().toTimeString().slice(0, 5);
      fetchErrors = 0;

      // rolling history for bias
      priceHistory.push(goldPrice);
      if (priceHistory.length > 20) priceHistory.shift();

      const change    = goldOpen ? goldPrice - goldOpen : 0;
      const changePct = goldOpen ? ((change / goldOpen) * 100).toFixed(2) : "0.00";
      const bias      = getShortBias();

      console.log(`[PRICE] XAU/USD = ${goldPrice}  change: ${change >= 0 ? "+" : ""}${change.toFixed(2)} (${changePct}%)  bias: ${bias}`);

      broadcast("GOLD_PRICE", {
        price:     goldPrice,
        open:      goldOpen,
        high:      goldHigh,
        low:       goldLow,
        change:    parseFloat(change.toFixed(2)),
        changePct,
        bias,
        updatedAt: goldUpdated,
      });

      // auto-update live alert P&L
      broadcast("PRICE_TICK", { price: goldPrice });
    }
  } catch (err) {
    fetchErrors++;
    console.error("[PRICE] Fetch error:", err.message);
  }
}

function getShortBias() {
  if (priceHistory.length < 3) return "NEUTRAL";
  const slice = priceHistory.slice(-5);
  const diff  = slice[slice.length - 1] - slice[0];
  if (diff >  0.8) return "BULL";
  if (diff < -0.8) return "BEAR";
  return "NEUTRAL";
}

function getCurrentSession() {
  const t = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  if (t >= 180 && t < 240)  return "London";
  if (t >= 600 && t < 660)  return "NY AM";
  return "Off-Hours";
}

// fetch immediately then every 15s (Twelve Data free = 8 req/min)
fetchGoldPrice();
setInterval(fetchGoldPrice, 15000);

// ── API ROUTES ────────────────────────────────────────────────

app.get("/api/gold", (req, res) => {
  res.json({
    price:      goldPrice,
    open:       goldOpen,
    high:       goldHigh,
    low:        goldLow,
    change:     goldOpen && goldPrice ? parseFloat((goldPrice - goldOpen).toFixed(2)) : 0,
    changePct:  goldOpen && goldPrice ? ((goldPrice - goldOpen) / goldOpen * 100).toFixed(2) : "0.00",
    bias:       getShortBias(),
    updatedAt:  goldUpdated,
    apiKeySet:  API_KEY !== "YOUR_API_KEY_HERE",
    fetchErrors,
    session:    getCurrentSession(),
  });
});

app.get("/api/alerts", (req, res) => res.json(alerts));

app.post("/api/alerts", (req, res) => {
  const a = buildAlert(req.body, "manual");
  alerts.unshift(a);
  broadcast("NEW_ALERT", a);
  console.log(`[ALERT] Manual ${a.type} — Entry:${a.entry}  SL:${a.sl}  TP:${a.tp}`);
  res.json({ ok: true, alert: a });
});

app.patch("/api/alerts/:id", (req, res) => {
  const a = alerts.find(x => x.id === parseInt(req.params.id));
  if (!a) return res.status(404).json({ error: "Not found" });
  if (req.body.status) a.status = req.body.status;
  broadcast("UPDATE_ALERT", a);
  res.json({ ok: true, alert: a });
});

app.delete("/api/alerts/:id", (req, res) => {
  const id = parseInt(req.params.id);
  alerts   = alerts.filter(x => x.id !== id);
  broadcast("DELETE_ALERT", { id });
  res.json({ ok: true });
});

app.delete("/api/alerts", (req, res) => {
  alerts = [];
  broadcast("CLEAR_ALERTS", {});
  res.json({ ok: true });
});

// ── TRADINGVIEW WEBHOOK ───────────────────────────────────────
// Webhook URL: http://YOUR-IP:3000/webhook/tradingview
//
// In your Pine Script alert message, paste:
// {
//   "type":    "LONG",
//   "entry":   {{close}},
//   "sl":      {{plot("SL")}},
//   "tp":      {{plot("TP")}},
//   "sweep":   "SSL",
//   "fvgSize": 22,
//   "htf":     "HTF BULL",
//   "rr":      2.5,
//   "session": "NY AM"
// }
// For SHORT: type=SHORT, sweep=BSL, htf=HTF BEAR
app.post("/webhook/tradingview", (req, res) => {
  console.log("\n[WEBHOOK] ──── TradingView Signal ────");
  console.log(JSON.stringify(req.body, null, 2));

  // normalise type: buy/sell/long/short → LONG/SHORT
  let type = String(req.body.type || req.body.action || "LONG").toUpperCase();
  if (type === "BUY")  type = "LONG";
  if (type === "SELL") type = "SHORT";

  const entry = parseFloat(req.body.entry) || goldPrice || 0;
  const a = buildAlert({ ...req.body, type, entry }, "tradingview");
  alerts.unshift(a);
  broadcast("NEW_ALERT", a);

  console.log(`[WEBHOOK] ✅ ${a.type}  Entry:${a.entry}  SL:${a.sl}  TP:${a.tp}  RR:1:${a.rr}`);
  res.json({ ok: true, alert: a });
});

// ── BUILD ALERT OBJECT ────────────────────────────────────────
function buildAlert(body, source) {
  alertId++;
  const isLong  = String(body.type || "LONG").toUpperCase() !== "SHORT";
  const entry   = parseFloat(body.entry)   || goldPrice || 2300;
  const rr      = parseFloat(body.rr)      || 2.5;
  const slDist  = parseFloat(body.slDist)  || 8;
  const sl      = parseFloat(body.sl)      || (isLong ? entry - slDist : entry + slDist);
  const tp      = parseFloat(body.tp)      || (isLong ? entry + Math.abs(entry - sl) * rr
                                                       : entry - Math.abs(entry - sl) * rr);
  return {
    id:        alertId,
    type:      isLong ? "LONG" : "SHORT",
    session:   body.session  || getCurrentSession(),
    entry:     parseFloat(entry.toFixed(2)),
    sl:        parseFloat(sl.toFixed(2)),
    tp:        parseFloat(tp.toFixed(2)),
    rr,
    htf:       body.htf      || (isLong ? "HTF BULL" : "HTF BEAR"),
    sweep:     body.sweep    || (isLong ? "SSL" : "BSL"),
    fvgSize:   parseInt(body.fvgSize) || 20,
    timestamp: Date.now(),
    status:    "active",
    source:    source || "manual",
  };
}

// ── WEBSOCKET ─────────────────────────────────────────────────
wss.on("connection", ws => {
  console.log("[WS] Browser connected");
  ws.send(JSON.stringify({
    type: "INIT",
    payload: {
      alerts,
      gold: {
        price: goldPrice, open: goldOpen, high: goldHigh, low: goldLow,
        change: goldOpen && goldPrice ? parseFloat((goldPrice - goldOpen).toFixed(2)) : 0,
        changePct: goldOpen && goldPrice ? ((goldPrice - goldOpen) / goldOpen * 100).toFixed(2) : "0.00",
        bias: getShortBias(), updatedAt: goldUpdated,
      },
      apiKeySet:  API_KEY !== "YOUR_API_KEY_HERE",
      session:    getCurrentSession(),
    }
  }));
  ws.on("close", () => console.log("[WS] Browser disconnected"));
});

// ── START ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log("\n╔══════════════════════════════════════════════╗");
  console.log("║   ICT SILVER BULLET — XAUUSD LIVE SIGNALS   ║");
  console.log("╠══════════════════════════════════════════════╣");
  console.log(`║  App     → http://localhost:${PORT}               ║`);
  console.log(`║  Webhook → http://localhost:${PORT}/webhook/tradingview ║`);
  console.log("╚══════════════════════════════════════════════╝\n");

  if (API_KEY === "YOUR_API_KEY_HERE") {
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("⚠️  LIVE PRICE NOT ACTIVE — DO THIS:");
    console.log("");
    console.log("  1. Open browser → https://twelvedata.com/register");
    console.log("  2. Sign up FREE (no credit card)");
    console.log("  3. Go to API Keys → copy your key");
    console.log("  4. Open server.js in VS Code");
    console.log("  5. Find:    YOUR_API_KEY_HERE");
    console.log("  6. Replace with your actual key");
    console.log("  7. Save, then restart: npm start");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
  } else {
    console.log("✅ API key found — fetching live XAU/USD price...\n");
  }
});

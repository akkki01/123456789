# ICT Silver Bullet — XAUUSD Alert App
### Node.js App for VS Code

---

## STEP 1 — Check if Node.js is installed

Open the **VS Code Terminal** (`Ctrl + `` ` `` ` or Terminal → New Terminal) and type:

```
node --version
```

**If you see a number like `v18.0.0` or higher** → Node.js is installed. Skip to Step 3.

**If you see an error** → Install Node.js first (Step 2).

---

## STEP 2 — Install Node.js (if needed)

1. Go to **https://nodejs.org**
2. Click the big **LTS** (green) button to download
3. Run the installer, click Next all the way through
4. Restart VS Code after installation
5. Run `node --version` again to confirm

---

## STEP 3 — Open the project in VS Code

1. In VS Code, go to **File → Open Folder**
2. Select the `xauusd-silver-bullet` folder
3. Open the Terminal (`Ctrl + `` ` ```)

---

## STEP 4 — Install dependencies

In the terminal, type:

```
npm install
```

Wait for it to finish (downloads express, ws, node-fetch).

---

## STEP 5 — Start the app

```
npm start
```

You will see:

```
╔════════════════════════════════════════╗
║   ICT SILVER BULLET — XAUUSD ALERTS   ║
╠════════════════════════════════════════╣
║  App  →  http://localhost:3000         ║
║  API  →  http://localhost:3000/api     ║
║  WH   →  http://localhost:3000/webhook ║
╚════════════════════════════════════════╝
```

---

## STEP 6 — Open in browser

Open your browser and go to:

```
http://localhost:3000
```

The app opens with live XAUUSD price fetching automatically.

---

## USING WITH TRADINGVIEW WEBHOOKS

To receive alerts automatically from your Pine Script:

1. In TradingView, set up an alert on your ICT Silver Bullet indicator
2. In the alert settings, set **Webhook URL** to:
   ```
   http://YOUR-IP:3000/webhook/tradingview
   ```
3. Set the alert **Message** to this JSON (TradingView fills in `{{close}}`):
   ```json
   {"type":"LONG","entry":{{close}},"sl":0,"tp":0,"session":"NY AM","sweep":"SSL","fvgSize":22,"htf":"HTF BULL","rr":2.5}
   ```
   For SHORT alerts use `"type":"SHORT"` and `"sweep":"BSL"`.

**Note:** For TradingView webhooks to reach your computer, you need to either:
- Use **ngrok** (free): run `npx ngrok http 3000` and use the ngrok URL as webhook
- Or deploy the server to a free host like Railway.app

---

## API REFERENCE

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/alerts` | Get all alerts |
| POST | `/api/alerts` | Add new alert |
| PATCH | `/api/alerts/:id` | Update alert status |
| DELETE | `/api/alerts/:id` | Delete alert |
| DELETE | `/api/alerts` | Clear all alerts |
| GET | `/api/gold` | Get current gold price |
| POST | `/webhook/tradingview` | TradingView webhook |

---

## PROJECT STRUCTURE

```
xauusd-silver-bullet/
├── server.js          ← Node.js backend (Express + WebSocket)
├── package.json       ← Dependencies
├── README.md          ← This file
└── public/
    └── index.html     ← Full UI (HTML + CSS + JS)
```

# ⚡ Outfit Studio

Upload photos of your clothes and get sleek, sporty outfit combinations built for you — powered by a real outfit-generation API.

- **Auto color detection** — drop a photo, the app pulls the garment's dominant color from the image.
- **Smart combinations** — outfits are scored on color harmony (monochrome / analogous / complementary), style cohesion, and the occasion you pick.
- **Private by default** — your photos live in your browser (IndexedDB). No accounts, no uploads to a server, no bills.
- **A genuine API** — `POST /api/outfits` returns ranked outfits as JSON. Use it from anywhere.
- **Zero build step** — plain HTML/CSS/JS. Nothing to compile, no `npm install` required.

---

## Run it locally

**Easiest:** just double-click `index.html` — the whole app works (it uses the
bundled engine when the API isn't reachable).

**Better (so links/modules behave exactly like production)** — serve the folder
with any static server. A couple of options that need no setup:

```bash
# If you have Python installed:
python -m http.server 5173
# then open http://localhost:5173

# Or, if you ever install Node and want the live API too:
npx vercel dev
```

> Opened directly as a file, outfit generation runs **locally in your browser**.
> The actual `/api/outfits` HTTP endpoint runs once you deploy (below) or use `vercel dev`.

---

## Deploy for free (GitHub + Vercel)

1. **Push this folder to a GitHub repo:**
   ```bash
   git init
   git add .
   git commit -m "Outfit Studio"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/outfit-picker.git
   git push -u origin main
   ```
2. Go to **[vercel.com](https://vercel.com)** → sign in with GitHub → **Add New… → Project**.
3. Import your `outfit-picker` repo. Framework Preset will say **Other** — leave it.
   Leave Build Command empty. Click **Deploy**.
4. You get a free `https://your-project.vercel.app` URL. Every `git push` redeploys it.

Vercel automatically turns `api/outfits.js` into a live serverless endpoint and
serves the rest as a static site — all on the free Hobby tier.

> Prefer **Netlify**? It works too, but put the function in `netlify/functions/`
> instead. Vercel is the smoothest path for this layout.

---

## The API

### `POST /api/outfits`

```jsonc
// request body
{
  "items": [ /* array of clothing items, see shape below */ ],
  "occasion": "any",   // "any" | "sport" | "casual" | "smart" | "night"
  "count": 9,           // 1-24, optional
  "seed": 12345         // optional; same seed + wardrobe = same outfits
}
```

```jsonc
// response
{
  "outfits": [
    {
      "id": "of_x1y2",
      "itemIds": ["it_a", "it_b", "it_c"],
      "score": 88,                 // 0-100 match score
      "vibe": "Athleisure",
      "notes": ["Sporty pieces bring movement-ready comfort."],
      "occasion": "sport"
    }
  ],
  "generatedAt": 1733760000000
}
```

A clothing item looks like:

```jsonc
{
  "id": "it_a",
  "name": "Black hoodie",
  "category": "top",          // top | bottom | outerwear | shoes | dress | accessory
  "color": { "hex": "#111111", "h": 0, "s": 0, "l": 7, "name": "Black", "neutral": true },
  "styles": ["sporty"],        // sporty | casual | formal | street
  "warmth": "mid"              // light | mid | warm
}
```

`GET /api/outfits` returns this documentation as JSON. CORS is open, so you can
call it from any site or script.

Quick test once deployed:

```bash
curl -X POST https://your-project.vercel.app/api/outfits \
  -H "Content-Type: application/json" \
  -d '{"items":[
    {"id":"a","name":"White tee","category":"top","color":{"hex":"#ffffff","h":0,"s":0,"l":100,"name":"White","neutral":true},"styles":["casual"],"warmth":"light"},
    {"id":"b","name":"Black jeans","category":"bottom","color":{"hex":"#111111","h":0,"s":0,"l":7,"name":"Black","neutral":true},"styles":["casual"],"warmth":"mid"},
    {"id":"c","name":"White sneakers","category":"shoes","color":{"hex":"#eeeeee","h":0,"s":0,"l":93,"name":"White","neutral":true},"styles":["sporty"],"warmth":"light"}
  ],"occasion":"casual"}'
```

---

## How outfits are scored

Each candidate outfit gets a 0–1 score, shown as 0–100:

- **Color (50%)** — average color-wheel harmony across the pieces. Neutrals (black/white/gray/navy/beige) pair with anything; analogous and complementary hues score high; the awkward in-between gap scores low.
- **Style (30%)** — how cohesive the style tags are, and whether they match the occasion.
- **Occasion (20%)** — e.g. Sport favors sporty pieces and sneakers; Smart avoids sporty items.

A small random "jitter" keeps results varied, and the **Shuffle** button reseeds for a fresh set.

---

## Project structure

```
index.html      # markup shell
styles.css      # the design system
app.js          # UI logic (vanilla ES module)
db.js           # IndexedDB wrapper (your wardrobe)
color.js        # color math + harmony   (shared with the API)
engine.js       # the scoring engine     (shared with the API)
api/outfits.js  # the serverless endpoint
favicon.svg
```

`color.js` and `engine.js` are imported by **both** the website and the API, so
the outfits you see locally and the ones the endpoint returns are identical.

No frameworks, no paid services.

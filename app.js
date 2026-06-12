// Outfit Studio — UI logic (vanilla ES module, no build step).
// Talks to /api/outfits when deployed; falls back to the bundled engine so the
// site also works opened locally or offline.

import { getAllItems, putItem, deleteItem } from "./db.js";
import { makeColorInfo, rgbToHex } from "./color.js";
import { generateOutfits } from "./engine.js";

/* ------------------------------------------------------------------ config */

const CATEGORIES = [
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "outerwear", label: "Outerwear" },
  { value: "shoes", label: "Shoes" },
  { value: "dress", label: "Dress" },
  { value: "accessory", label: "Accessory" },
];
const STYLES = [
  { value: "sporty", label: "Sporty" },
  { value: "casual", label: "Casual" },
  { value: "formal", label: "Formal" },
  { value: "street", label: "Street" },
];
const OCCASIONS = [
  { value: "any", label: "Any" },
  { value: "sport", label: "Sport" },
  { value: "casual", label: "Casual" },
  { value: "smart", label: "Smart" },
  { value: "night", label: "Night Out" },
];
const WARMTH = [
  { value: "light", label: "Light" },
  { value: "mid", label: "Mid" },
  { value: "warm", label: "Warm" },
];
const SAVED_KEY = "outfit-studio:saved";

/* ------------------------------------------------------------------- icons */

const ICONS = {
  bolt: '<path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  hanger:
    '<path d="M12 7a2 2 0 1 1 2-2c0 1-1 1.5-2 2.2L3.5 13.5A1.5 1.5 0 0 0 4.5 16h15a1.5 1.5 0 0 0 1-2.5L12 7z"/>',
  sparkle:
    '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 3v3M20.5 4.5h-3"/>',
  trash:
    '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  heart:
    '<path d="M19 14c1.5-1.5 3-3.3 3-5.5A3.5 3.5 0 0 0 18.5 5 4 4 0 0 0 12 6a4 4 0 0 0-6.5-1A3.5 3.5 0 0 0 2 8.5C2 10.7 3.5 12.5 5 14l7 7 7-7z"/>',
  heartFill:
    '<path d="M19 14c1.5-1.5 3-3.3 3-5.5A3.5 3.5 0 0 0 18.5 5 4 4 0 0 0 12 6a4 4 0 0 0-6.5-1A3.5 3.5 0 0 0 2 8.5C2 10.7 3.5 12.5 5 14l7 7 7-7z" fill="currentColor"/>',
  upload: '<path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
};

function ic(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

/* ------------------------------------------------------------------- state */

const state = {
  items: [],
  view: "wardrobe",
  occasion: "any",
  outfits: [],
  generating: false,
  saved: loadSaved(),
};

let seed = Math.floor(Math.random() * 1e9);
const urlCache = new Map(); // itemId -> object URL
let toastTimer = null;

const main = document.getElementById("main");
const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

/* --------------------------------------------------------------- utilities */

function esc(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function loadSaved() {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistSaved() {
  localStorage.setItem(SAVED_KEY, JSON.stringify(state.saved));
}

function syncUrls(list) {
  const ids = new Set(list.map((i) => i.id));
  for (const [id, url] of urlCache) {
    if (!ids.has(id)) {
      URL.revokeObjectURL(url);
      urlCache.delete(id);
    }
  }
  for (const it of list) {
    if (!urlCache.has(it.id) && it.image) urlCache.set(it.id, URL.createObjectURL(it.image));
  }
}

function itemUrl(id) {
  return urlCache.get(id) || "";
}

function meta() {
  // strip the image Blob before sending to the API
  return state.items.map((it) => ({
    id: it.id,
    name: it.name,
    category: it.category,
    color: it.color,
    styles: it.styles,
    warmth: it.warmth,
    createdAt: it.createdAt,
  }));
}

function toast(msg) {
  toastRoot.innerHTML = `<div class="toast">${ic("check")}${esc(msg)}</div>`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastRoot.innerHTML = ""), 2200);
}

async function reload() {
  state.items = await getAllItems();
  syncUrls(state.items);
}

/* ----------------------------------------------------------------- render */

function render() {
  // nav active + counts
  document.querySelectorAll("#nav button").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === state.view);
  });
  setCount("count-items", state.items.length);
  setCount("count-saved", state.saved.length);

  if (state.view === "wardrobe") main.innerHTML = viewWardrobe();
  else if (state.view === "studio") main.innerHTML = viewStudio();
  else main.innerHTML = viewSaved();
}

function setCount(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = n;
  el.hidden = n === 0;
}

function viewWardrobe() {
  const head = `
    <div class="section-head">
      <div>
        <span class="eyebrow">Your closet</span>
        <h1>Wardrobe</h1>
        <p>Upload each piece once. We auto-detect its color so the studio can build outfits that actually go together.</p>
      </div>
      ${state.items.length ? `<button class="btn btn-primary" data-action="open-add">${ic("plus")}Add piece</button>` : ""}
    </div>`;

  if (!state.items.length) {
    return (
      head +
      `<div class="empty">
        <div class="icon">${ic("hanger")}</div>
        <h3>Your wardrobe is empty</h3>
        <p>Add a few tops, bottoms, and shoes to get started. The more you add, the better the outfits get.</p>
        <button class="btn btn-primary btn-lg" data-action="open-add">${ic("plus")}Add your first piece</button>
      </div>`
    );
  }

  const tile = `
    <button class="upload-tile" data-action="open-add">
      <span class="plus">${ic("plus")}</span>
      <strong>Add piece</strong>
      <small>Upload a photo</small>
    </button>`;

  const cards = state.items
    .map(
      (it) => `
    <div class="item-card">
      <img class="item-thumb" src="${itemUrl(it.id)}" alt="${esc(it.name)}" />
      <span class="item-chip">${esc(it.category)}</span>
      <button class="item-del" data-action="delete-item" data-id="${it.id}" aria-label="Delete">${ic("trash")}</button>
      <div class="item-meta">
        <span class="color-dot" style="background:${esc(it.color.hex)}"></span>
        <span class="item-name">${esc(it.name)}</span>
      </div>
    </div>`
    )
    .join("");

  return head + `<div class="grid">${tile}${cards}</div>`;
}

function canGenerate() {
  const has = (c) => state.items.some((i) => i.category === c);
  return (has("top") && has("bottom")) || has("dress");
}

function viewStudio() {
  const head = `
    <div class="section-head">
      <div>
        <span class="eyebrow">Outfit generation</span>
        <h1>Studio</h1>
        <p>Pick an occasion and let the engine assemble your best looks.</p>
      </div>
    </div>`;

  const bar = `
    <div class="studio-bar">
      <div>
        <label class="field-label">Occasion</label>
        <div class="segmented">
          ${OCCASIONS.map(
            (o) =>
              `<button data-action="set-occasion" data-value="${o.value}" class="${
                state.occasion === o.value ? "active" : ""
              }">${o.label}</button>`
          ).join("")}
        </div>
      </div>
      <div class="studio-actions">
        ${
          state.outfits.length
            ? `<button class="btn btn-ghost" data-action="shuffle" ${
                state.generating ? "disabled" : ""
              }>${ic("shuffle")}Shuffle</button>`
            : ""
        }
        <button class="btn btn-primary" data-action="generate" ${
          !canGenerate() || state.generating ? "disabled" : ""
        }>${state.generating ? '<span class="spinner"></span>' : ic("bolt")}${
    state.generating ? "Generating…" : "Generate outfits"
  }</button>
      </div>
    </div>`;

  let body;
  if (!canGenerate()) {
    body = `<div class="empty">
      <div class="icon">${ic("sparkle")}</div>
      <h3>Add a little more first</h3>
      <p>You need at least a top and a bottom (or a dress) before the studio can build outfits. Shoes and outerwear make them even better.</p>
      <button class="btn btn-primary btn-lg" data-action="nav" data-view="wardrobe">${ic("plus")}Go to wardrobe</button>
    </div>`;
  } else if (state.generating) {
    body = `<div class="outfit-grid">${Array.from({ length: 6 })
      .map(() => '<div class="skeleton"></div>')
      .join("")}</div>`;
  } else if (!state.outfits.length) {
    body = `<div class="empty">
      <div class="icon">${ic("bolt")}</div>
      <h3>Ready when you are</h3>
      <p>Hit “Generate outfits” to see combinations ranked just for you.</p>
    </div>`;
  } else {
    body = `<div class="outfit-grid">${state.outfits
      .map((o, i) => outfitCard(o, i))
      .join("")}</div>`;
  }

  const hint = `
    <div class="api-hint">
      ${ic("bolt")}
      <span>These outfits come from a real endpoint: <code>POST /api/outfits</code>. Call it from anything — it returns scored combinations as JSON.</span>
    </div>`;

  return head + bar + body + hint;
}

function scoreRing(score) {
  const r = 21;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - score / 100);
  return `<div class="score" title="${score}/100 match">
    <svg viewBox="0 0 50 50">
      <circle class="track" cx="25" cy="25" r="${r}"></circle>
      <circle class="bar" cx="25" cy="25" r="${r}" stroke-dasharray="${circ.toFixed(
    2
  )}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
    </svg>
    <span class="num">${score}</span>
  </div>`;
}

function thumbs(itemIds) {
  const pieces = itemIds.map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
  if (!pieces.length)
    return `<p style="color:var(--text-faint);font-size:13px">Some pieces from this look are no longer in your wardrobe.</p>`;
  return `<div class="outfit-items">${pieces
    .map(
      (p) => `<div class="outfit-thumb">
        <img src="${itemUrl(p.id)}" alt="${esc(p.name)}" />
        <span class="role">${esc(p.category)}</span>
      </div>`
    )
    .join("")}</div>`;
}

function outfitCard(o, index) {
  const isSaved = state.saved.some((s) => s.id === o.id);
  const occ = o.occasion === "any" ? "Versatile" : o.occasion;
  const notes = o.notes
    .map((n) => `<div class="note">${ic("check")}<span>${esc(n)}</span></div>`)
    .join("");
  const foot = isSaved
    ? `<button class="chip-btn saved" data-action="remove-look" data-id="${o.id}">${ic(
        "heartFill"
      )}Saved</button>`
    : `<button class="chip-btn" data-action="save-look" data-id="${o.id}">${ic(
        "heart"
      )}Save look</button>`;

  return `<div class="outfit-card" style="animation-delay:${index * 0.05}s">
    <div class="outfit-top">
      <div>
        <div class="vibe">${esc(o.vibe)}</div>
        <div class="occasion-tag">${esc(occ)} look</div>
      </div>
      ${scoreRing(o.score)}
    </div>
    ${thumbs(o.itemIds)}
    <div class="notes">${notes}</div>
    <div class="outfit-foot">${foot}</div>
  </div>`;
}

function viewSaved() {
  const head = `
    <div class="section-head">
      <div>
        <span class="eyebrow">Your lookbook</span>
        <h1>Saved looks</h1>
        <p>Outfits you’ve starred, ready to throw on.</p>
      </div>
    </div>`;

  if (!state.saved.length) {
    return (
      head +
      `<div class="empty">
        <div class="icon">${ic("heart")}</div>
        <h3>No saved looks yet</h3>
        <p>Generate some outfits and tap the heart to keep your favorites here.</p>
        <button class="btn btn-primary btn-lg" data-action="nav" data-view="studio">${ic("sparkle")}Open the studio</button>
      </div>`
    );
  }

  const cards = state.saved
    .map(
      (look) => `<div class="outfit-card">
      <div class="outfit-top">
        <div>
          <div class="vibe">${esc(look.vibe)}</div>
          <div class="occasion-tag">${esc(
            look.occasion === "any" ? "Versatile" : look.occasion
          )} look</div>
        </div>
        <button class="chip-btn saved" data-action="remove-look" data-id="${look.id}">${ic(
        "heartFill"
      )}</button>
      </div>
      ${thumbs(look.itemIds)}
    </div>`
    )
    .join("");

  return head + `<div class="outfit-grid">${cards}</div>`;
}

/* ------------------------------------------------------------- generation */

async function runGeneration() {
  const payload = { items: meta(), occasion: state.occasion, count: 9, seed };
  try {
    const res = await fetch("/api/outfits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("api " + res.status);
    const data = await res.json();
    if (!Array.isArray(data.outfits)) throw new Error("bad shape");
    return data.outfits;
  } catch {
    // Local fallback (file://, offline, or no API host) — same engine.
    return generateOutfits(payload.items, state.occasion, 9, seed);
  }
}

async function generate(reshuffle) {
  if (reshuffle) seed = Math.floor(Math.random() * 1e9);
  state.generating = true;
  state.view = "studio";
  render();
  try {
    state.outfits = await runGeneration();
  } catch {
    toast("Generation failed — try again");
    state.outfits = [];
  }
  state.generating = false;
  render();
}

/* ----------------------------------------------------------------- modal */

let modalState = null;

function openModal() {
  modalState = {
    file: null,
    previewUrl: "",
    color: makeColorInfo("#888888"),
    name: "",
    nameTouched: false,
    category: null,
    styles: new Set(),
    warmth: "mid",
    detecting: false,
  };
  renderModal();
}

function closeModal() {
  if (modalState && modalState.previewUrl) URL.revokeObjectURL(modalState.previewUrl);
  modalState = null;
  modalRoot.innerHTML = "";
}

function suggestedName() {
  if (modalState.nameTouched && modalState.name) return modalState.name;
  const cat = modalState.category
    ? CATEGORIES.find((c) => c.value === modalState.category).label
    : "";
  return `${modalState.color.name}${cat ? " " + cat : ""}`.trim();
}

function chipRow(field, options, isActive) {
  return options
    .map(
      (o) =>
        `<button class="chip ${isActive(o.value) ? "active" : ""}" data-action="pick" data-field="${field}" data-value="${o.value}">${o.label}</button>`
    )
    .join("");
}

function renderModal() {
  if (!modalState) return;
  const m = modalState;
  const canSave = m.file && m.category;

  modalRoot.innerHTML = `
    <div class="overlay" data-action="overlay">
      <div class="modal">
        <div class="modal-head">
          <h2>Add a piece</h2>
          <button class="icon-btn" data-action="close-modal" aria-label="Close">${ic("x")}</button>
        </div>

        <input type="file" id="file-input" accept="image/*" hidden />
        <div class="drop" data-action="pick-file" id="drop">
          ${
            m.previewUrl
              ? `<img src="${m.previewUrl}" alt="preview" />`
              : `<div class="placeholder">${ic("upload")}<strong>Drop a photo or click to upload</strong><small>A clean shot on a plain background works best</small></div>`
          }
        </div>

        <div class="field">
          <label class="field-label">Detected color</label>
          <div class="color-row">
            <div class="color-swatch" style="background:${esc(m.color.hex)}">
              <input type="color" id="color-input" value="${esc(m.color.hex)}" aria-label="Adjust color" />
            </div>
            <div class="color-info">
              <strong>${m.detecting ? "Detecting…" : esc(m.color.name)}</strong><br />
              <span>${esc(m.color.hex.toUpperCase())} · tap swatch to adjust</span>
            </div>
          </div>
        </div>

        <div class="field">
          <label class="field-label">Category *</label>
          <div class="chips">${chipRow("category", CATEGORIES, (v) => m.category === v)}</div>
        </div>

        <div class="field">
          <label class="field-label">Name</label>
          <input class="text-input" id="name-input" value="${esc(suggestedName())}" placeholder="e.g. Black hoodie" />
        </div>

        <div class="field">
          <label class="field-label">Style (optional)</label>
          <div class="chips">${chipRow("style", STYLES, (v) => m.styles.has(v))}</div>
        </div>

        <div class="field">
          <label class="field-label">Warmth (optional)</label>
          <div class="chips">${chipRow("warmth", WARMTH, (v) => m.warmth === v)}</div>
        </div>

        <div class="modal-foot">
          <button class="btn btn-ghost" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" data-action="save-item" ${canSave ? "" : "disabled"}>${ic(
    "check"
  )}Add to wardrobe</button>
        </div>
      </div>
    </div>`;

  wireModal();
}

function wireModal() {
  const fileInput = document.getElementById("file-input");
  const drop = document.getElementById("drop");
  const nameInput = document.getElementById("name-input");
  const colorInput = document.getElementById("color-input");

  if (fileInput) {
    fileInput.addEventListener("change", (e) => handleFile(e.target.files && e.target.files[0]));
  }
  if (drop) {
    drop.addEventListener("dragover", (e) => e.preventDefault());
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      handleFile(e.dataTransfer.files && e.dataTransfer.files[0]);
    });
  }
  if (nameInput) {
    nameInput.addEventListener("input", (e) => {
      modalState.nameTouched = true;
      modalState.name = e.target.value;
    });
  }
  if (colorInput) {
    colorInput.addEventListener("input", (e) => {
      modalState.color = makeColorInfo(e.target.value);
      renderModal();
    });
  }
}

async function handleFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  if (modalState.previewUrl) URL.revokeObjectURL(modalState.previewUrl);
  modalState.file = file;
  modalState.previewUrl = URL.createObjectURL(file);
  modalState.detecting = true;
  renderModal();
  try {
    modalState.color = await extractDominantColor(file);
  } finally {
    modalState.detecting = false;
    renderModal();
  }
}

async function saveItem() {
  const m = modalState;
  if (!m.file || !m.category) return;
  const item = {
    id: "it_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: suggestedName() || "Untitled",
    category: m.category,
    color: m.color,
    styles: [...m.styles],
    warmth: m.warmth,
    createdAt: Date.now(),
    image: m.file,
  };
  await putItem(item);
  closeModal();
  await reload();
  render();
  toast("Added to wardrobe");
}

/* ---------------------------------------------------- color from a photo */

function extractDominantColor(source) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 56;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(makeColorInfo("#888888"));
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const bins = new Map();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 200) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const l = (max + min) / 510;
          const sat = max === 0 ? 0 : (max - min) / max;
          let w = 0.3 + sat * 1.4;
          if (l > 0.93) w *= 0.25;
          if (l < 0.05) w *= 0.4;
          const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
          const bin = bins.get(key) || { r: 0, g: 0, b: 0, w: 0 };
          bin.r += r * w;
          bin.g += g * w;
          bin.b += b * w;
          bin.w += w;
          bins.set(key, bin);
        }

        let best = null;
        for (const bin of bins.values()) if (!best || bin.w > best.w) best = bin;
        if (!best || best.w === 0) return resolve(makeColorInfo("#888888"));
        resolve(makeColorInfo(rgbToHex(best.r / best.w, best.g / best.w, best.b / best.w)));
      } catch {
        resolve(makeColorInfo("#888888"));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(makeColorInfo("#888888"));
    };
    img.src = url;
  });
}

/* -------------------------------------------------------------- saved ops */

function saveLook(id) {
  const o = state.outfits.find((x) => x.id === id);
  if (!o || state.saved.some((s) => s.id === id)) return;
  state.saved = [
    { id: o.id, itemIds: o.itemIds, vibe: o.vibe, score: o.score, occasion: o.occasion, savedAt: Date.now() },
    ...state.saved,
  ];
  persistSaved();
  render();
  toast("Look saved");
}

function removeLook(id) {
  state.saved = state.saved.filter((s) => s.id !== id);
  persistSaved();
  render();
}

async function handleDelete(id) {
  await deleteItem(id);
  await reload();
  state.outfits = state.outfits.filter((o) => !o.itemIds.includes(id));
  render();
}

/* --------------------------------------------------------- event routing */

document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const { action, view, id, value, field } = target.dataset;

  switch (action) {
    case "overlay":
      if (e.target === target) closeModal();
      break;
    case "nav":
      state.view = view;
      render();
      break;
    case "open-add":
      openModal();
      break;
    case "close-modal":
      closeModal();
      break;
    case "pick-file":
      document.getElementById("file-input")?.click();
      break;
    case "save-item":
      saveItem();
      break;
    case "pick":
      handlePick(field, value);
      break;
    case "delete-item":
      handleDelete(id);
      break;
    case "set-occasion":
      state.occasion = value;
      render();
      break;
    case "generate":
      generate(false);
      break;
    case "shuffle":
      generate(true);
      break;
    case "save-look":
      saveLook(id);
      break;
    case "remove-look":
      removeLook(id);
      break;
  }
});

function handlePick(field, value) {
  if (field === "category") modalState.category = value;
  else if (field === "warmth") modalState.warmth = value;
  else if (field === "style") {
    if (modalState.styles.has(value)) modalState.styles.delete(value);
    else modalState.styles.add(value);
  }
  renderModal();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modalState) closeModal();
});

/* ------------------------------------------------------------------ boot */

(async function init() {
  render(); // paint shell immediately
  try {
    await reload();
  } catch {
    /* IndexedDB may be unavailable in some contexts */
  }
  render();
})();

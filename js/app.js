// ------------------------------
// js/app.js
// UI handling: generate names, render results, safe copy, cute status badges
// ------------------------------

import { initWordlists, generateMany } from "./generator.js";

// ------------------------------
// Helpers
// ------------------------------

// Shortcut for querySelector
const qs = (s, root = document) => root.querySelector(s);

// Status icons (emoji-based, for fun!)
const STATUS_ICONS = {
  loading: "📦",
  ready:   "🟢",
  gen:     "🐾",
  ok:      "😺",
  copy:    "📋",
  error:   "😿",
};

// Update status element with icon + message
function setStatus(el, kind, text) {
  if (!el) return;
  el.textContent = `${STATUS_ICONS[kind] || "ℹ️"} ${text}`;
}

// ------------------------------
// Clipboard Copy (safe fallback)
// ------------------------------
// Uses navigator.clipboard if available, otherwise falls back to textarea hack.
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "absolute";
    ta.style.left = "-9999px"; // hide off-screen
    document.body.appendChild(ta);

    ta.select();
    ta.setSelectionRange(0, ta.value.length);

    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

// ------------------------------
// UI Components
// ------------------------------

// Build HTML for one name card (name + copy button)
function nameCardHTML(n) {
  return `
    <div class="name" role="group" aria-label="${n}">
      <span class="label">${n}</span>
      <button class="neo-btn copy" data-n="${n}" type="button" aria-label="Copy ${n}">Copy</button>
    </div>
  `;
}

// ------------------------------
// Main Wiring
// ------------------------------
function wire() {
  const BTN     = qs("#generate");
  const STATUS  = qs("#status");
  const RESULTS = qs("#results");

  if (!BTN || !STATUS || !RESULTS) {
    console.error("Controls not found yet");
    return;
  }

  // Initially disabled until wordlists are loaded
  BTN.disabled = true;
  setStatus(STATUS, "loading", "Loading wordlists…");

  // Initialize wordlists (adjust path if needed)
  initWordlists("./wordlists.jsonl")
    .then(() => {
      setStatus(STATUS, "ready", "Ready to purr");
      BTN.disabled = false;
    })
    .catch(err => {
      console.error(err);
      setStatus(STATUS, "error", "Failed to load wordlists");
    });

  // Generate button handler
  BTN.addEventListener("click", async () => {
    try {
      // Collect options from controls
      const theme   = qs("#theme").value;
      const count   = parseInt(qs("#count")?.value || "10", 10);
      const neoseed = qs("#neoseed").value.trim();
      const seedStr = qs("#seed").value.trim();
      const seed    = seedStr === "" ? undefined : Number(seedStr);

      const allit   = qs("#optAllit").checked;
      const trochee = qs("#optTrochee").checked;
      const dimin   = qs("#optDiminutive").checked;
      const title   = qs("#optTitle").checked;
      const redup   = qs("#optRedup").checked;

      setStatus(STATUS, "gen", "Batting names around…");

      // Generate names
      const names = generateMany({ count, seed, theme, allit, trochee, dimin, title, redup, neoseed });

      // Render names into results area
      RESULTS.innerHTML = names.map(nameCardHTML).join("");

      // Wire copy buttons
      RESULTS.querySelectorAll(".copy").forEach(btn => {
        btn.addEventListener("click", async () => {
          const ok = await copyText(btn.dataset.n || "");
          if (ok) setStatus(STATUS, "copy", `Copied “${btn.dataset.n}”`);
          else    setStatus(STATUS, "error", "Copy not supported here");
        });
      });

      setStatus(STATUS, "ok", `${names.length} names generated`);
    } catch (e) {
      console.error(e);
      setStatus(STATUS, "error", e.message || "Error generating");
    }
  });
}

// ------------------------------
// Bootstrapping
// ------------------------------

// Wait for shared frame injection before wiring
document.addEventListener("pg:frame-ready", wire);

// Fallback: wire immediately if controls already exist
if (document.readyState !== "loading") {
  if (qs("#generate")) wire();
} else {
  document.addEventListener("DOMContentLoaded", () => {
    if (qs("#generate")) wire();
  });
}

// Surface runtime errors in the status badge (instead of silent fail)
window.addEventListener("error", e => {
  const s = qs("#status");
  setStatus(s, "error", (e.error?.message || e.message || "Script error"));
});

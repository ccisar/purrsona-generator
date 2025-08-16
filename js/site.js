// ------------------------------
// js/site.js
// Site-wide configuration and shared layout logic
// ------------------------------

// ---- Global site config ----
window.PG_CONFIG = {
  // Path to the favicon used across all pages
  faviconPath: "./css/fav-icon.png",

  // Fun rotating phrases for the footer
  footerPhrases: [
    "Thunder Muffin Approved.",
    "We salute your chaos.",
    "Purrs per minute is off the charts.",
    "Now with 30% more organic catnip.",
    "Captain Noodles!",
    "Duke Biscotti sits regally.",
    "Sir Patrick Stewart would like a treat.",
    "Never Give Up, Never Surrender!"
  ]
};

// ------------------------------
// Favicon Loader
// Ensures a favicon exists and points to PG_CONFIG.faviconPath
// ------------------------------
(function ensureFavicon() {
  const href = window.PG_CONFIG.faviconPath;
  let link = document.querySelector('link[rel="icon"]');

  // If no favicon link exists, create one
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "icon");
    document.head.appendChild(link);
  }

  // Update or set the favicon path
  link.setAttribute("href", href);
})();

// ------------------------------
// Frame Loader
// Loads frame.html, injects page template, sets footer phrase
// ------------------------------
async function loadFrameAndInject() {
  const mount = document.getElementById("app");
  if (!mount) return; // Exit if no mount point found

  try {
    // Fetch and insert the shared frame HTML
    const frameHtml = await fetch("frame.html").then(r => r.text());
    mount.innerHTML = frameHtml;

    // Move the page template into the frame's #page container
    const tpl = document.getElementById("page-template");
    if (tpl) {
      const container = document.getElementById("page");
      container.appendChild(tpl.content.cloneNode(true));
    }

    // Pick a random footer catchphrase from config
    const phrases = window.PG_CONFIG.footerPhrases || [];
    const line = phrases.length
      ? phrases[Math.floor(Math.random() * phrases.length)]
      : "";

    // Insert chosen phrase into footer span
    const span = document.getElementById("footer-catchphrase");
    if (span) span.textContent = line;

    // Signal to page-specific scripts that frame + content are ready
    document.dispatchEvent(new CustomEvent("pg:frame-ready"));

  } catch (err) {
    console.error("Error loading frame.html:", err);
  }
}

// ------------------------------
// Boot script
// Run loadFrameAndInject once DOM is fully loaded
// ------------------------------
document.addEventListener("DOMContentLoaded", loadFrameAndInject);

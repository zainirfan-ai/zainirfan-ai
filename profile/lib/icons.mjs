import * as simpleIcons from "simple-icons";

// Clean custom line icons (24x24 viewBox) used when simple-icons doesn't ship a slug
const FALLBACK_LINE_ICONS = {
  // Search/SEO bars motif for Ahrefs
  ahrefs: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l5 5"/><path d="M8 11.5v-2M10.5 11.5v-3.5M13 11.5v-1.5"/></g>`,
  // Frog/spider crawler motif for Screaming Frog
  screamingfrog: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.2"/><circle cx="16" cy="8" r="2.2"/><path d="M5 14c0-3 3-4.5 7-4.5s7 1.5 7 4.5c0 3.2-3.2 5.5-7 5.5S5 17.2 5 14z"/><path d="M9.5 15.2c1.5 1 3.5 1 5 0"/></g>`,
  // LinkedIn (simple-icons removed some brand icons in recent majors)
  linkedin: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v5"/><path d="M8 8v.01"/><path d="M12 16v-5"/><path d="M16 16v-3a2 2 0 0 0-4 0"/></g>`,
  // CSS3 fallback
  css: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3h16l-1.5 15L12 21l-6.5-3L4 3z"/><path d="M8 8h8l-.5 4H9l.3 3 2.7 1 2.7-1 .3-2"/></g>`,
  // Email fallback
  gmail: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></g>`,
  // Default code/cube fallback
  default: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.5 9l-2.5 3 2.5 3M14.5 9l2.5 3-2.5 3"/></g>`,
};

const iconMap = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === "object" && value.slug && value.path) {
    iconMap.set(value.slug.toLowerCase(), value);
  }
}

/**
 * Returns an inline SVG markup string inside a 24x24 viewBox positioned at (x, y) with given size and fill/stroke color.
 */
export function renderIcon(slug, { x, y, size, color }) {
  const key = String(slug ?? "").toLowerCase();
  const si = iconMap.get(key);
  if (si) {
    return `<g transform="translate(${x}, ${y}) scale(${(size / 24).toFixed(4)})"><path d="${si.path}" fill="${color}"/></g>`;
  }
  const fallback = (FALLBACK_LINE_ICONS[key] ?? FALLBACK_LINE_ICONS.default).replaceAll(
    "currentColor",
    color,
  );
  return `<g transform="translate(${x}, ${y}) scale(${(size / 24).toFixed(4)})">${fallback}</g>`;
}

export function hasSimpleIcon(slug) {
  return iconMap.has(String(slug ?? "").toLowerCase());
}

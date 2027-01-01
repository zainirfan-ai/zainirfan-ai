import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEmbeddedFontCss } from "./lib/font.mjs";
import { renderIcon } from "./lib/icons.mjs";
import { buildPhotoGrid } from "./lib/photo.mjs";
import { textToPixelMatrix } from "./lib/pixelfont.mjs";
import {
  allocateHundredSquares,
  buildSampleData,
  buildShadeRamp,
  computeStreaks,
  esc,
  formatMonthShort,
  formatNumber,
  formatShortDate,
  seededRandom,
  shortHash,
  wrapText,
} from "./lib/utils.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(__dirname, "config.json");
const dataPath = path.join(__dirname, "data", "github.json");
const cardsDir = path.join(__dirname, "cards");
const readmePath = path.join(rootDir, "README.md");

const FULL_W = 1280;
const HALF_W = 630;
const LINK_W = 298;

const LANG_DOT_COLORS = {
  TypeScript: "#3178C6",
  JavaScript: "#F1E05A",
  HTML: "#E34C26",
  CSS: "#663399",
  Python: "#3572A5",
  Shell: "#89E051",
};

function cardShell({ width, height, title, theme, fontCss, extraCss, body }) {
  const safeTitle = esc(title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${safeTitle}">
  <title>${safeTitle}</title>
  <style>
${fontCss}
    svg { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
    text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
    .card-bg { fill: ${theme.card}; stroke: ${theme.border}; stroke-width: 1.5; }
    .t-primary { fill: ${theme.text}; }
    .t-secondary { fill: ${theme.secondary}; }
    .t-accent { fill: ${theme.squares[3]}; }
    .t-strong { font-weight: 700; }
    .sq { shape-rendering: geometricPrecision; }
${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect class="card-bg" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" ry="16"/>
${body}
</svg>
`;
}

function sampleBadge(x, y, theme) {
  return `  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="96" height="22" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="8" y="8" width="6" height="6" rx="1.5" fill="${theme.squares[2]}"/>
    <text x="19" y="14.5" font-size="10.5" class="t-secondary">Sample data</text>
  </g>`;
}

/**
 * 1. HEADER CARD (1280x420)
 * Left: 40x40 portrait in 7 shades of accent (flipped between light & dark).
 * Right: 5x7 pixel name on a random contribution graph grid with left-to-right reveal + soft light sweep.
 */
async function renderHeader({ config, theme, mode, photoGrid }) {
  const W = FULL_W;
  const H = 420;
  const cycle = "12s";
  const ramp = buildShadeRamp(theme.squares, 7);

  // Portrait grid (64x64, same outer frame size as 40x40)
  const pSize = photoGrid.length;
  const pTotalTarget = 338.9;
  const pGap = 0.7;
  const pCell = Number(((pTotalTarget - (pSize - 1) * pGap) / pSize).toFixed(2));
  const pTotal = pSize * pCell + (pSize - 1) * pGap;
  const pX = 48;
  const pY = Math.round((H - pTotal) / 2);

  // Dark mode: lift the lowest visible shade slightly above the empty background (#24100F)
  // so the dark jacket and hair silhouette never disappear.
  const darkRamp =
    mode === "dark"
      ? buildShadeRamp(["#24100F", "#6E141A", "#A81820", "#E1141A", "#FF6B6F"], 7)
      : ramp;

  // Group opaque pixels into 24 diagonal wave classes for silky smooth CSS animation
  const waveCount = 24;
  const waveCss = Array.from({ length: waveCount }, (_, i) => {
    const delay = ((i / (waveCount - 1)) * 1.9).toFixed(2);
    return `    .pw${i}{animation-delay:${delay}s}`;
  }).join("\n");

  const portraitBgRects = [];
  const portraitFgRects = [];
  for (let r = 0; r < pSize; r++) {
    for (let c = 0; c < pSize; c++) {
      const level = photoGrid[r][c]; // 0 = transparent bg, 1..7 = lightest..darkest
      const x = (pX + c * (pCell + pGap)).toFixed(1);
      const y = (pY + r * (pCell + pGap)).toFixed(1);

      if (level === 0) {
        portraitBgRects.push(`<rect x="${x}" y="${y}" width="${pCell}" height="${pCell}" rx="1"/>`);
      } else {
        // Light mode: darker features -> darker crimson (ramp[0..6])
        // Dark mode: flipped so bright skin pops & darkest jacket stays clearly visible (darkRamp[0..6])
        const idx = mode === "light" ? level - 1 : 7 - level;
        const fill = mode === "light" ? ramp[idx] : darkRamp[idx];
        const wave = Math.min(
          waveCount - 1,
          Math.floor(((r + c) / (pSize * 2 - 2)) * waveCount),
        );
        portraitFgRects.push(
          `<rect class="p-sq pw${wave}" x="${x}" y="${y}" width="${pCell}" height="${pCell}" rx="1" fill="${fill}"/>`,
        );
      }
    }
  }

  // Right panel: 5x7 pixel font name on a contribution graph grid
  const rX = 442;
  const rW = W - rX - 52;
  const handle = `// ${config.username}`;
  const { matrix, rows, cols } = textToPixelMatrix(config.name, {
    padX: 3,
    padY: 1,
    letterGap: 1,
  });

  // Fit grid comfortably into right panel width with generous space for role + location below
  const nGap = 4;
  const nCell = Math.min(20, Math.floor((rW - (cols - 1) * nGap) / cols));
  const nTotalW = cols * nCell + (cols - 1) * nGap;
  const nTotalH = rows * nCell + (rows - 1) * nGap;
  const nX = rX;
  const nY = 74;

  const rng = seededRandom(`${config.username}-header-grid`);
  const nameRects = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isLetter = matrix[r][c];
      const x = nX + c * (nCell + nGap);
      const y = nY + r * (nCell + nGap);
      const randLevel = rng() < 0.42 ? 0 : rng() < 0.72 ? 1 : rng() < 0.9 ? 2 : 3;
      const bgFill = theme.squares[randLevel];
      const letterFill = mode === "light" ? theme.squares[4] : theme.squares[4];
      const sweepDelay = (c * 0.055 + r * 0.012).toFixed(3);

      if (isLetter) {
        nameRects.push(
          `    <rect class="sq n-letter" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${letterFill}" style="animation-delay:${sweepDelay}s"/>`,
        );
      } else {
        const bgOpacity = randLevel === 0 ? "0.7" : mode === "light" ? "0.42" : "0.52";
        nameRects.push(
          `    <rect class="sq n-bg" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${bgFill}" fill-opacity="${bgOpacity}" style="animation-delay:${(rng() * 0.5).toFixed(3)}s"/>`,
        );
      }
    }
  }

  // Soft light sweep gradient overlay clipped to right grid
  const roleLines = wrapText(config.role, 54);
  const roleStartY = nY + nTotalH + 38;
  const locationY = roleStartY + roleLines.length * 26 + 18;

  const regularText = `${handle} ${config.role} ${config.location}`;
  const fontCss = await buildEmbeddedFontCss(regularText, config.location);

  const extraCss = `
    .p-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: popInOut ${cycle} ease-in-out infinite;
    }
${waveCss}
    .n-bg {
      transform-box: fill-box;
      transform-origin: center;
      animation: bgPulse ${cycle} ease-in-out infinite;
    }
    .n-letter {
      transform-box: fill-box;
      transform-origin: center;
      animation: letterPop ${cycle} ease-in-out infinite;
    }
    .sweep-bar {
      animation: sweepAcross ${cycle} ease-in-out infinite;
    }
    .hdr-meta {
      animation: metaHold ${cycle} ease-in-out infinite;
    }
    @keyframes popInOut {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      10%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes bgPulse {
      0%, 4% { opacity: 0.15; transform: scale(0.6); }
      14%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0.15; transform: scale(0.6); }
    }
    @keyframes letterPop {
      0%, 8% { opacity: 0.18; transform: scale(0.55); fill: ${theme.squares[1]}; }
      18% { opacity: 1; transform: scale(1.12); fill: ${theme.squares[3]}; }
      24%, 83% { opacity: 1; transform: scale(1); fill: ${mode === "light" ? theme.squares[4] : theme.squares[4]}; }
      93%, 100% { opacity: 0.18; transform: scale(0.55); fill: ${theme.squares[1]}; }
    }
    @keyframes sweepAcross {
      0%, 34% { transform: translateX(-180px) skewX(-18deg); opacity: 0; }
      38% { opacity: 0.85; }
      58% { opacity: 0.85; }
      62%, 100% { transform: translateX(${nTotalW + 160}px) skewX(-18deg); opacity: 0; }
    }
    @keyframes metaHold {
      0%, 6% { opacity: 0; transform: translateY(6px); }
      18%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `  <defs>
    <clipPath id="name-clip">
      <rect x="${nX}" y="${nY}" width="${nTotalW}" height="${nTotalH}" rx="4"/>
    </clipPath>
    <linearGradient id="sweep-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${mode === "light" ? "#FFFFFF" : "#FF9B9E"}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${mode === "light" ? "#FFFFFF" : "#FFE5E6"}" stop-opacity="${mode === "light" ? "0.65" : "0.42"}"/>
      <stop offset="100%" stop-color="${mode === "light" ? "#FFFFFF" : "#FF9B9E"}" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <!-- Portrait Frame -->
  <rect x="${pX - 10}" y="${pY - 10}" width="${(pTotal + 20).toFixed(1)}" height="${(pTotal + 20).toFixed(1)}" rx="12" fill="none" stroke="${theme.border}" stroke-width="1.2"/>
  <g fill="${theme.squares[0]}" fill-opacity="${mode === "light" ? "0.42" : "0.28"}">
    ${portraitBgRects.join("")}
  </g>
  <g>
    ${portraitFgRects.join("")}
  </g>

  <!-- Divider -->
  <line x1="414" y1="36" x2="414" y2="${H - 36}" stroke="${theme.border}" stroke-width="1.2" stroke-dasharray="4 6"/>

  <!-- Top handle -->
  <g class="hdr-meta">
    <rect x="${rX}" y="44" width="10" height="10" rx="2" fill="${theme.squares[3]}"/>
    <text x="${rX + 18}" y="53" font-size="14" class="t-secondary">${esc(handle)}</text>
  </g>

  <!-- Name pixel grid -->
  <g>
${nameRects.join("\n")}
  </g>
  <g clip-path="url(#name-clip)">
    <rect class="sweep-bar" x="${nX}" y="${nY}" width="120" height="${nTotalH}" fill="url(#sweep-grad)" opacity="0"/>
  </g>

  <!-- Role & Location -->
  <g class="hdr-meta">
${roleLines
  .map(
    (line, i) =>
      `    <text x="${rX}" y="${roleStartY + i * 26}" font-size="18.5" class="t-primary">${esc(line)}</text>`,
  )
  .join("\n")}
    <g transform="translate(${rX}, ${locationY - 13})">
      <rect x="0" y="2" width="10" height="10" rx="2" fill="${theme.squares[2]}"/>
      <rect x="3" y="5" width="4" height="4" rx="1" fill="${theme.card}"/>
      <text x="19" y="12" font-size="15" class="t-secondary t-strong">${esc(config.location)}</text>
    </g>
  </g>`;

  return cardShell({
    width: W,
    height: H,
    title: `${config.name} - ${config.role}`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 2. ABOUT CARD (1280 x dynamic)
 * git log --graph panel with short SHA-1 hash, message, date, (HEAD -> main), and animated branch line.
 */
async function renderAbout({ config, theme, mode }) {
  const W = FULL_W;
  const entries = config.about ?? [];
  const rowH = 54;
  const topPad = 76;
  const H = topPad + entries.length * rowH + 34;
  const cycle = "12s";

  const lineX = 56;
  const firstY = topPad + 22;
  const lastY = firstY + (entries.length - 1) * rowH;
  const lineLen = Math.max(10, lastY - firstY);

  const hashes = entries.map((e) => shortHash(`${e.message}|${e.date}`));

  const regularChars = [
    "$ git log --graph --oneline --decorate",
    "(HEAD -> main)",
    ...entries.map((e) => `${e.message} ${e.date}`),
    ...hashes,
  ].join(" ");
  const boldChars = "HEAD main $ git log";
  const fontCss = await buildEmbeddedFontCss(regularChars, boldChars);

  const rowsMarkup = entries.map((entry, idx) => {
    const y = firstY + idx * rowH;
    const hash = hashes[idx];
    const isHead = idx === 0;
    const delay = (0.35 + idx * 0.42).toFixed(2);
    const nodeColor = isHead ? theme.squares[4] : theme.squares[Math.max(1, 3 - idx)];
    const headBadgeX = 186;
    const msgX = isHead ? 336 : 186;

    return `  <g class="commit-row" style="animation-delay:${delay}s">
    <rect x="${lineX - 7}" y="${y - 7}" width="14" height="14" rx="3" fill="${nodeColor}" stroke="${theme.card}" stroke-width="2"/>
    <text x="92" y="${y + 5}" font-size="15" fill="${theme.squares[3]}">${esc(hash)}</text>
${
  isHead
    ? `    <g transform="translate(${headBadgeX}, ${y - 12})">
      <rect x="0" y="0" width="136" height="24" rx="5" fill="${theme.squares[0]}" stroke="${theme.squares[2]}" stroke-width="1"/>
      <text x="10" y="16" font-size="13" fill="${theme.squares[mode === "light" ? 4 : 4]}" class="t-strong">(HEAD -&gt; main)</text>
    </g>`
    : ""
}
    <text x="${msgX}" y="${y + 5}" font-size="16" class="t-primary">${esc(entry.message)}</text>
    <text x="${W - 44}" y="${y + 5}" font-size="14" text-anchor="end" class="t-secondary">${esc(entry.date)}</text>
  </g>`;
  });

  const extraCss = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch ${cycle} ease-in-out infinite;
    }
    .commit-row {
      animation: commitFade ${cycle} ease-in-out infinite;
    }
    @keyframes drawBranch {
      0%, 2% { stroke-dashoffset: ${lineLen}; opacity: 0.25; }
      22%, 85% { stroke-dashoffset: 0; opacity: 1; }
      95%, 100% { stroke-dashoffset: ${lineLen}; opacity: 0.25; }
    }
    @keyframes commitFade {
      0%, 4% { opacity: 0; transform: translateX(-10px); }
      14%, 85% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-10px); }
    }
  `;

  const body = `  <!-- Terminal header bar -->
  <line x1="1" y1="54" x2="${W - 1}" y2="54" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="28" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[4]}"/>
  <rect x="46" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[2]}"/>
  <rect x="64" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[1]}"/>
  <text x="94" y="32" font-size="14" class="t-secondary">$ git log --graph --oneline --decorate</text>

  <!-- Vertical branch line -->
  <line class="branch-line" x1="${lineX}" y1="${firstY}" x2="${lineX}" y2="${lastY}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>

  <!-- Commit entries -->
${rowsMarkup.join("\n")}`;

  return cardShell({
    width: W,
    height: H,
    title: "About - git log",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 3. STACK CARD (1280 x dynamic)
 * 8 square tiles per row, with logo and name, flipping in one by one.
 */
async function renderStack({ config, theme }) {
  const W = FULL_W;
  const items = config.stack ?? [];
  const cols = 8;
  const rows = Math.ceil(items.length / cols);
  const padX = 36;
  const gap = 14;
  const tileW = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 104;
  const startY = 74;
  const H = startY + rows * tileH + (rows - 1) * gap + 34;
  const cycle = "11s";

  const regularText = `STACK ${items.length} tools & technologies ${items.map((i) => i.name).join(" ")}`;
  const fontCss = await buildEmbeddedFontCss(regularText, "STACK");

  const tiles = items.map((item, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const delay = (idx * 0.11).toFixed(2);
    const iconSvg = renderIcon(item.slug, {
      x: Math.round((tileW - 34) / 2),
      y: 22,
      size: 34,
      color: theme.text,
    });
    const label = item.name.length > 14 ? `${item.name.slice(0, 12)}..` : item.name;
    const cx = x + tileW / 2;

    return `  <g transform="translate(${x}, ${y})">
    <g class="stack-tile" style="animation-delay:${delay}s; transform-origin:${Math.round(tileW / 2)}px ${Math.round(tileH / 2)}px">
      <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
      <rect x="${tileW - 14}" y="9" width="6" height="6" rx="1.5" fill="${theme.squares[1 + (idx % 3)]}"/>
${iconSvg}
      <text x="${Math.round(tileW / 2)}" y="82" text-anchor="middle" font-size="12.5" class="t-primary">${esc(label)}</text>
    </g>
  </g>`;
  });

  const extraCss = `
    .stack-tile {
      animation: tileFlip ${cycle} ease-in-out infinite;
    }
    @keyframes tileFlip {
      0%, 2% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      11%, 85% { opacity: 1; transform: scaleX(1) scaleY(1); }
      94%, 100% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
    }
  `;

  const body = `  <rect x="36" y="29" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <text x="56" y="40" font-size="16" class="t-primary t-strong">STACK</text>
  <text x="${W - 36}" y="40" text-anchor="end" font-size="13.5" class="t-secondary">${items.length} tools &amp; technologies</text>

${tiles.join("\n")}`;

  return cardShell({
    width: W,
    height: H,
    title: "Tech Stack",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 4. STATS CARD (630x350, half width)
 * Commits, PRs, issues, stars, repos as towers of stacked blocks on a log scale.
 */
async function renderStats({ data, theme, isSample }) {
  const W = HALF_W;
  const H = 350;
  const cycle = "12s";

  const metrics = [
    { label: "Commits", value: data.stats.commits },
    { label: "PRs", value: data.stats.pullRequests },
    { label: "Issues", value: data.stats.issues },
    { label: "Stars", value: data.stats.stars },
    { label: "Repos", value: data.stats.repos },
  ];

  const maxLog = Math.max(1, ...metrics.map((m) => Math.log10((m.value ?? 0) + 1)));
  const maxBlocks = 10;
  const blockW = 54;
  const blockH = 14;
  const blockGap = 5;
  const baseLineY = 286;
  const slotW = (W - 72) / metrics.length;

  const regularText = `STATS Sample data ${metrics.map((m) => `${m.label} ${formatNumber(m.value)}`).join(" ")} log scale`;
  const boldText = `STATS ${metrics.map((m) => formatNumber(m.value)).join(" ")}`;
  const fontCss = await buildEmbeddedFontCss(regularText, boldText);

  const towers = metrics.map((m, idx) => {
    const logVal = Math.log10((m.value ?? 0) + 1);
    const blockCount = m.value > 0 ? Math.max(1, Math.round((logVal / maxLog) * maxBlocks)) : 0;
    const centerX = 36 + slotW * idx + slotW / 2;
    const x = Math.round(centerX - blockW / 2);

    const blocks = [];
    for (let b = 0; b < blockCount; b++) {
      const y = baseLineY - (b + 1) * blockH - b * blockGap;
      const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.5));
      const delay = (idx * 0.16 + b * 0.09).toFixed(2);
      blocks.push(
        `    <rect class="sq block-drop" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`,
      );
    }

    const numY = baseLineY - blockCount * (blockH + blockGap) - 10;
    const numDelay = (idx * 0.16 + blockCount * 0.09 + 0.1).toFixed(2);
    return `  <g>
    <rect x="${x}" y="${baseLineY - 2}" width="${blockW}" height="3" rx="1.5" fill="${theme.border}"/>
${blocks.join("\n")}
    <text class="stat-num" x="${centerX}" y="${numY}" text-anchor="middle" font-size="16" style="animation-delay:${numDelay}s">${esc(formatNumber(m.value))}</text>
    <text x="${centerX}" y="314" text-anchor="middle" font-size="13" class="t-secondary">${esc(m.label)}</text>
  </g>`;
  });

  const extraCss = `
    .block-drop {
      animation: dropIn ${cycle} cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .stat-num {
      fill: ${theme.text};
      font-weight: 700;
      animation: numFade ${cycle} ease-in-out infinite;
    }
    @keyframes dropIn {
      0%, 2% { opacity: 0; transform: translateY(-28px); }
      14%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(10px); }
    }
    @keyframes numFade {
      0%, 6% { opacity: 0; }
      18%, 85% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `  <rect x="30" y="29" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <text x="50" y="40" font-size="16" class="t-primary t-strong">STATS</text>
  <text x="${isSample ? W - 138 : W - 30}" y="40" text-anchor="end" font-size="11.5" class="t-secondary">log scale</text>
${isSample ? sampleBadge(W - 126, 23, theme) : ""}
${towers.join("\n")}`;

  return cardShell({
    width: W,
    height: H,
    title: "GitHub Stats",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 5. LANGUAGES CARD (630x350, half width)
 * 10x10 grid where each square is 1%, filling in square by square, with a legend.
 */
async function renderLanguages({ data, theme, isSample }) {
  const W = HALF_W;
  const H = 350;
  const cycle = "13s";

  const alloc = allocateHundredSquares(data.languages);
  const paletteOrder = [
    theme.squares[4],
    theme.squares[3],
    theme.squares[2],
    theme.squares[1],
    theme.secondary,
    theme.border,
    theme.squares[0],
  ];

  // Expand 100 squares in color order
  const squareColors = [];
  alloc.forEach((item, idx) => {
    const color = paletteOrder[idx % paletteOrder.length];
    for (let i = 0; i < item.count; i++) {
      squareColors.push({ color, group: idx });
    }
  });
  while (squareColors.length < 100) {
    squareColors.push({ color: theme.squares[0], group: alloc.length });
  }

  const gridSize = 10;
  const cell = 20;
  const gap = 4;
  const gX = 34;
  const gY = 74;

  const rects = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / gridSize);
    const c = i % gridSize;
    const x = gX + c * (cell + gap);
    const y = gY + r * (cell + gap);
    const delay = (i * 0.022).toFixed(3);
    rects.push(
      `    <rect class="sq lang-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${squareColors[i].color}" style="animation-delay:${delay}s"/>`,
    );
  }

  const legendX = gX + gridSize * (cell + gap) + 34;
  const legendStartY = gY + 14;
  const legendItems = alloc.map((item, idx) => {
    const y = legendStartY + idx * 34;
    const color = paletteOrder[idx % paletteOrder.length];
    const delay = (0.3 + idx * 0.14).toFixed(2);
    return `  <g class="legend-row" style="animation-delay:${delay}s">
    <rect x="${legendX}" y="${y - 11}" width="13" height="13" rx="3" fill="${color}"/>
    <text x="${legendX + 22}" y="${y}" font-size="14" class="t-primary">${esc(item.name)}</text>
    <text x="${W - 34}" y="${y}" text-anchor="end" font-size="14" class="t-secondary t-strong">${item.count}%</text>
  </g>`;
  });

  const regularText = `LANGUAGES Sample data 100 squares = 100% ${alloc.map((a) => `${a.name} ${a.count}%`).join(" ")}`;
  const fontCss = await buildEmbeddedFontCss(regularText, `LANGUAGES ${alloc.map((a) => `${a.count}%`).join("")}`);

  const extraCss = `
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: langPop ${cycle} ease-in-out infinite;
    }
    .legend-row {
      animation: legendFade ${cycle} ease-in-out infinite;
    }
    @keyframes langPop {
      0%, 2% { opacity: 0.12; transform: scale(0.35); }
      10%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0.12; transform: scale(0.35); }
    }
    @keyframes legendFade {
      0%, 4% { opacity: 0; transform: translateX(6px); }
      16%, 84% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(6px); }
    }
  `;

  const body = `  <rect x="30" y="29" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <text x="50" y="40" font-size="16" class="t-primary t-strong">LANGUAGES</text>
${isSample ? sampleBadge(W - 126, 23, theme) : ""}
  <g>
${rects.join("\n")}
  </g>
${legendItems.join("\n")}
  <text x="${gX}" y="${H - 22}" font-size="11.5" class="t-secondary">1 square = 1% of code</text>`;

  return cardShell({
    width: W,
    height: H,
    title: "Languages Breakdown",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 6. STREAK CARD (1280x320)
 * Full-year contribution graph; longest streak lights up one day at a time.
 * Beside it: total contributions, current streak, longest streak with dates.
 */
async function renderStreak({ data, theme, mode, isSample }) {
  const W = FULL_W;
  const H = 334;
  const cycle = "14s";

  const weeks = data.calendar?.weeks ?? [];
  const { longest, current, firstDate, lastDate } = computeStreaks(weeks);
  const totalContrib = data.calendar?.totalContributions ?? 0;

  const cell = 13.5;
  const gap = 3.2;
  const gX = 56;
  const gY = 98;

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };

  // Month labels (avoid colliding labels at the edge like DecJan)
  const monthLabels = [];
  let prevMonth = "";
  let lastLabelWeek = -10;
  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (!firstDay) return;
    const m = formatMonthShort(firstDay.date);
    if (m && m !== prevMonth && wIdx < weeks.length - 1) {
      if (wIdx - lastLabelWeek >= 3) {
        // Skip partial Dec/leading month on week 0 if next week starts a new month
        const nextFirst = weeks[wIdx + 1]?.contributionDays?.[0];
        const nextM = nextFirst ? formatMonthShort(nextFirst.date) : m;
        if (!(wIdx === 0 && nextM !== m)) {
          monthLabels.push(
            `  <text x="${(gX + wIdx * (cell + gap)).toFixed(1)}" y="${gY - 12}" font-size="11.5" class="t-secondary">${m}</text>`,
          );
          lastLabelWeek = wIdx;
        }
      }
      prevMonth = m;
    }
  });

  // Track order of longest streak days so they light up one day at a time
  const longestDatesOrdered = [...longest.dates].sort();
  const longestIndexMap = new Map(longestDatesOrdered.map((d, i) => [d, i]));

  const graphRects = [];
  weeks.forEach((week, wIdx) => {
    (week.contributionDays ?? []).forEach((day, dIdx) => {
      const x = (gX + wIdx * (cell + gap)).toFixed(1);
      const y = (gY + dIdx * (cell + gap)).toFixed(1);
      const level = levelMap[day.contributionLevel] ?? (day.contributionCount > 0 ? 2 : 0);
      const fill = theme.squares[level];
      const isStreakDay = longestIndexMap.has(day.date);

      if (isStreakDay) {
        const sIdx = longestIndexMap.get(day.date);
        const sDelay = (1.6 + sIdx * 0.14).toFixed(2);
        const ringColor = mode === "light" ? theme.text : "#FFFFFF";
        graphRects.push(
          `    <rect class="sq streak-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}" stroke="${ringColor}" stroke-width="1.6" style="animation-delay:${sDelay}s"/>`,
        );
      } else {
        const delay = ((wIdx / Math.max(1, weeks.length)) * 1.1).toFixed(2);
        graphRects.push(
          `    <rect class="sq cal-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}" style="animation-delay:${delay}s"/>`,
        );
      }
    });
  });

  const panelX = 966;
  const totalRange = `${formatShortDate(firstDate)} – ${formatShortDate(lastDate)}`;
  const currRange =
    current.count > 0
      ? `${formatShortDate(current.start)} – ${formatShortDate(current.end)}`
      : "No active streak";
  const longRange =
    longest.count > 0
      ? `${formatShortDate(longest.start)} – ${formatShortDate(longest.end)}`
      : "No streak recorded";

  const regularText = `CONTRIBUTION STREAK Sample data Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec M W F Total contributions Current streak Longest streak days ${totalRange} ${currRange} ${longRange}`;
  const boldText = `CONTRIBUTION STREAK ${formatNumber(totalContrib)} ${current.count} ${longest.count}`;
  const fontCss = await buildEmbeddedFontCss(regularText, boldText);

  const extraCss = `
    .cal-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: calIn ${cycle} ease-in-out infinite;
    }
    .streak-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLight ${cycle} ease-in-out infinite;
    }
    @keyframes calIn {
      0%, 2% { opacity: 0.15; transform: scale(0.5); }
      10%, 86% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.15; transform: scale(0.5); }
    }
    @keyframes streakLight {
      0%, 2% { opacity: 0.15; stroke-opacity: 0; transform: scale(0.6); }
      10% { opacity: 1; stroke-opacity: 0; transform: scale(1); }
      16% { opacity: 1; stroke-opacity: 1; transform: scale(1.16); fill: ${theme.squares[4]}; }
      22%, 85% { opacity: 1; stroke-opacity: 0.9; transform: scale(1); fill: ${theme.squares[4]}; }
      95%, 100% { opacity: 0.15; stroke-opacity: 0; transform: scale(0.6); }
    }
  `;

  const body = `  <rect x="34" y="29" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <text x="54" y="40" font-size="16" class="t-primary t-strong">CONTRIBUTION STREAK</text>
${isSample ? sampleBadge(W - 130, 23, theme) : ""}

  <!-- Month & Day labels -->
${monthLabels.join("\n")}
  <text x="34" y="${gY + (cell + gap) * 1 + 10}" font-size="10.5" class="t-secondary">M</text>
  <text x="34" y="${gY + (cell + gap) * 3 + 10}" font-size="10.5" class="t-secondary">W</text>
  <text x="34" y="${gY + (cell + gap) * 5 + 10}" font-size="10.5" class="t-secondary">F</text>

  <!-- Calendar Grid -->
  <g>
${graphRects.join("\n")}
  </g>

  <!-- Divider -->
  <line x1="${panelX - 24}" y1="68" x2="${panelX - 24}" y2="${H - 32}" stroke="${theme.border}" stroke-width="1.2" stroke-dasharray="4 6"/>

  <!-- Summary stats beside calendar -->
  <g transform="translate(${panelX}, 84)">
    <text x="0" y="0" font-size="12" class="t-secondary">TOTAL CONTRIBUTIONS</text>
    <text x="0" y="30" font-size="28" class="t-primary t-strong">${esc(formatNumber(totalContrib))}</text>
    <text x="0" y="48" font-size="11.5" class="t-secondary">${esc(totalRange)}</text>

    <text x="0" y="86" font-size="12" class="t-secondary">CURRENT STREAK</text>
    <text x="0" y="114" font-size="26" fill="${theme.squares[3]}" class="t-strong">${current.count} ${current.count === 1 ? "day" : "days"}</text>
    <text x="0" y="132" font-size="11.5" class="t-secondary">${esc(currRange)}</text>

    <text x="0" y="168" font-size="12" class="t-secondary">LONGEST STREAK</text>
    <text x="0" y="196" font-size="26" fill="${theme.squares[4]}" class="t-strong">${longest.count} ${longest.count === 1 ? "day" : "days"}</text>
    <text x="0" y="214" font-size="11.5" class="t-secondary">${esc(longRange)}</text>
  </g>`;

  return cardShell({
    width: W,
    height: H,
    title: "Contribution Streak",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 7a. PROJECTS HEADING CARD (1280x68)
 */
async function renderProjectsHeading({ config, theme }) {
  const W = FULL_W;
  const H = 68;
  const count = config.projects?.length ?? 0;
  const fontCss = await buildEmbeddedFontCss(`PROJECTS ${count} repositories`, "PROJECTS");
  const cycle = "12s";

  const extraCss = `
    .ph-sq {
      animation: phPulse ${cycle} ease-in-out infinite;
    }
    @keyframes phPulse {
      0%, 2% { opacity: 0.2; }
      10%, 86% { opacity: 1; }
      95%, 100% { opacity: 0.2; }
    }
  `;

  const body = `  <rect class="sq ph-sq" x="30" y="28" width="12" height="12" rx="3" fill="${theme.squares[4]}" style="animation-delay:0s"/>
  <rect class="sq ph-sq" x="46" y="28" width="12" height="12" rx="3" fill="${theme.squares[2]}" style="animation-delay:0.12s"/>
  <rect class="sq ph-sq" x="62" y="28" width="12" height="12" rx="3" fill="${theme.squares[1]}" style="animation-delay:0.24s"/>
  <text x="88" y="40" font-size="16" class="t-primary t-strong">PROJECTS</text>
  <text x="${W - 32}" y="40" text-anchor="end" font-size="13.5" class="t-secondary">${count} repositories</text>`;

  return cardShell({
    width: W,
    height: H,
    title: "Projects",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 7b. PROJECT CARD (630x208, half width)
 */
async function renderProjectCard({ project, index, theme }) {
  const W = HALF_W;
  const H = 208;
  const cycle = `${11 + (index % 3)}s`;
  const descLines = wrapText(project.description, 52).slice(0, 2);
  const dotColor = LANG_DOT_COLORS[project.language] ?? theme.squares[3];

  const tags = project.tags ?? [];
  let tagX = 140;
  const tagMarkup = tags.map((tag, tIdx) => {
    const textW = tag.length * 7.4;
    const pillW = Math.round(textW + 20);
    const delay = (0.28 + tIdx * 0.1).toFixed(2);
    const svg = `  <g class="proj-in" style="animation-delay:${delay}s">
    <rect x="${tagX}" y="152" width="${pillW}" height="26" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <text x="${tagX + 10}" y="169" font-size="12" class="t-secondary">${esc(tag)}</text>
  </g>`;
    tagX += pillW + 8;
    return svg;
  });

  const regularText = `${project.name} ${descLines.join(" ")} ${project.language} ${tags.join(" ")}`;
  const fontCss = await buildEmbeddedFontCss(regularText, project.name);

  const cornerSquares = [];
  for (let i = 0; i < 4; i++) {
    cornerSquares.push(
      `  <rect class="sq proj-sq" x="${W - 30 - i * 13}" y="26" width="9" height="9" rx="2" fill="${theme.squares[Math.max(1, 4 - i)]}" style="animation-delay:${(i * 0.09).toFixed(2)}s"/>`,
    );
  }

  const extraCss = `
    .proj-in {
      animation: projFade ${cycle} ease-in-out infinite;
    }
    .proj-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: projPop ${cycle} ease-in-out infinite;
    }
    @keyframes projFade {
      0%, 2% { opacity: 0; transform: translateY(5px); }
      14%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(5px); }
    }
    @keyframes projPop {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      12%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.3); }
    }
  `;

  const body = `  ${cornerSquares.join("\n  ")}
  <g class="proj-in" style="animation-delay:0.06s">
    <text x="30" y="42" font-size="20" class="t-primary t-strong">${esc(project.name)}</text>
  </g>
  <g class="proj-in" style="animation-delay:0.16s">
${descLines
  .map((line, i) => `    <text x="30" y="${80 + i * 24}" font-size="14.5" class="t-secondary">${esc(line)}</text>`)
  .join("\n")}
  </g>
  <line x1="30" y1="136" x2="${W - 30}" y2="136" stroke="${theme.border}" stroke-width="1"/>
  <g class="proj-in" style="animation-delay:0.24s">
    <rect x="30" y="159" width="11" height="11" rx="2.5" fill="${dotColor}"/>
    <text x="48" y="169" font-size="13" class="t-primary">${esc(project.language)}</text>
  </g>
${tagMarkup.join("\n")}`;

  return cardShell({
    width: W,
    height: H,
    title: `${project.name} - ${project.description}`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 8. LINK BUTTON CARD (298x84, width 23% in README)
 */
async function renderLinkCard({ link, index, theme }) {
  const W = LINK_W;
  const H = 84;
  const cycle = `${10 + (index % 4)}s`;
  const fontCss = await buildEmbeddedFontCss(`${link.label} ${link.handle}`, link.label);
  const iconSvg = renderIcon(link.slug, {
    x: 28,
    y: 28,
    size: 28,
    color: theme.text,
  });
  const handle = link.handle.length > 24 ? `${link.handle.slice(0, 22)}..` : link.handle;

  const extraCss = `
    .lnk-pop {
      transform-box: fill-box;
      transform-origin: center;
      animation: lnkPop ${cycle} ease-in-out infinite;
    }
    @keyframes lnkPop {
      0%, 2% { opacity: 0.2; transform: scale(0.8); }
      14%, 86% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.2; transform: scale(0.8); }
    }
  `;

  const body = `  <rect class="lnk-pop" x="18" y="18" width="48" height="48" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" style="animation-delay:${(index * 0.08).toFixed(2)}s"/>
${iconSvg}
  <text x="80" y="38" font-size="16" class="t-primary t-strong">${esc(link.label)}</text>
  <text x="80" y="57" font-size="11.5" class="t-secondary">${esc(handle)}</text>
  <rect class="sq lnk-pop" x="${W - 24}" y="18" width="7" height="7" rx="1.8" fill="${theme.squares[3]}" style="animation-delay:${(index * 0.1 + 0.15).toFixed(2)}s"/>`;

  return cardShell({
    width: W,
    height: H,
    title: `${link.label} - ${link.handle}`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

/**
 * 9. FOOTER CARD (1280x92)
 * "git push origin main", a bar of squares filling up, then "Everything up-to-date".
 */
async function renderFooter({ theme }) {
  const W = FULL_W;
  const H = 92;
  const cycle = "11s";
  const barCount = 30;
  const barX = 320;
  const barCell = 15;
  const barGap = 4;

  const fontCss = await buildEmbeddedFontCss("$ git push origin main Everything up-to-date", "Everything up-to-date");

  const squares = [];
  for (let i = 0; i < barCount; i++) {
    const x = barX + i * (barCell + barGap);
    const delay = (0.3 + i * 0.065).toFixed(3);
    const fill = theme.squares[1 + Math.min(3, Math.floor((i / barCount) * 4))];
    squares.push(
      `  <rect class="sq push-track" x="${x}" y="38" width="${barCell}" height="${barCell}" rx="3" fill="${theme.squares[0]}"/>`,
      `  <rect class="sq push-sq" x="${x}" y="38" width="${barCell}" height="${barCell}" rx="3" fill="${fill}" style="animation-delay:${delay}s"/>`,
    );
  }

  const extraCss = `
    .push-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: pushFill ${cycle} ease-in-out infinite;
    }
    .done-msg {
      animation: doneReveal ${cycle} ease-in-out infinite;
    }
    @keyframes pushFill {
      0%, 4% { opacity: 0; transform: scale(0.3); }
      10%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes doneReveal {
      0%, 22% { opacity: 0; transform: translateX(-8px); }
      30%, 84% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `  <text x="36" y="51" font-size="16" class="t-secondary">$ <tspan class="t-primary">git push origin main</tspan></text>
${squares.join("\n")}
  <g class="done-msg">
    <rect x="916" y="41" width="9" height="9" rx="2" fill="${theme.squares[3]}"/>
    <text x="934" y="51" font-size="16" fill="${theme.squares[3]}" class="t-strong">Everything up-to-date</text>
  </g>`;

  return cardShell({
    width: W,
    height: H,
    title: "Footer - git push origin main",
    theme,
    fontCss,
    extraCss,
    body,
  });
}

function pictureHtml(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;
}

function buildReadme(config) {
  const projectPairs = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    const p1 = config.projects[i];
    const p2 = config.projects[i + 1];
    const a1 = `<a href="${esc(p1.url)}">${pictureHtml(`project-${i}`, `${p1.name}: ${p1.description}`, "49%")}</a>`;
    const a2 = p2
      ? `<a href="${esc(p2.url)}">${pictureHtml(`project-${i + 1}`, `${p2.name}: ${p2.description}`, "49%")}</a>`
      : "";
    projectPairs.push(`<p align="center">\n  ${a1}\n  ${a2}\n</p>`);
  }

  const linkButtons = config.links
    .map(
      (link, i) =>
        `  <a href="${esc(link.url)}">${pictureHtml(`link-${i}`, `${link.label} (${link.handle})`, "23%")}</a>`,
    )
    .join("\n");

  return `<p align="center">
  ${pictureHtml("header", `${config.name} - ${config.role}`, "100%")}
</p>

<p align="center">
  ${pictureHtml("about", `About ${config.name} as git log`, "100%")}
</p>

<p align="center">
  ${pictureHtml("stack", `Tech stack: ${config.stack.map((s) => s.name).join(", ")}`, "100%")}
</p>

<p align="center">
  ${pictureHtml("stats", `${config.name}'s GitHub stats`, "49%")}
  ${pictureHtml("languages", `${config.name}'s top languages`, "49%")}
</p>

<p align="center">
  ${pictureHtml("streak", `${config.name}'s GitHub contribution streak`, "100%")}
</p>

<p align="center">
  ${pictureHtml("projects-heading", `Projects by ${config.name}`, "100%")}
</p>

${projectPairs.join("\n\n")}

<p align="center">
${linkButtons}
</p>

<p align="center">
  ${pictureHtml("footer", "git push origin main - Everything up-to-date", "100%")}
</p>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  let data;
  try {
    const raw = await fs.readFile(dataPath, "utf8");
    data = JSON.parse(raw);
    console.log(`Loaded fetched GitHub data from profile/data/github.json (${data.fetchedAt ?? "unknown time"}).`);
  } catch {
    data = buildSampleData(config.username);
    console.log("No profile/data/github.json found; using sample data and adding 'Sample data' badge to data cards.");
  }

  const isSample = data.source !== "github";
  const photoPath = path.resolve(rootDir, config.photo);
  const photoGrid = await buildPhotoGrid(photoPath, 64);

  await fs.mkdir(cardsDir, { recursive: true });

  const cards = [];
  for (const mode of ["light", "dark"]) {
    const theme = config.colors[mode];
    const items = [
      ["header", await renderHeader({ config, theme, mode, photoGrid })],
      ["about", await renderAbout({ config, theme, mode })],
      ["stack", await renderStack({ config, theme })],
      ["stats", await renderStats({ data, theme, isSample })],
      ["languages", await renderLanguages({ data, theme, isSample })],
      ["streak", await renderStreak({ data, theme, mode, isSample })],
      ["projects-heading", await renderProjectsHeading({ config, theme })],
      ["footer", await renderFooter({ theme })],
    ];

    for (let i = 0; i < config.projects.length; i++) {
      items.push([
        `project-${i}`,
        await renderProjectCard({ project: config.projects[i], index: i, theme }),
      ]);
    }
    for (let i = 0; i < config.links.length; i++) {
      items.push([`link-${i}`, await renderLinkCard({ link: config.links[i], index: i, theme })]);
    }

    for (const [name, svg] of items) {
      const outFile = path.join(cardsDir, `${name}-${mode}.svg`);
      await fs.writeFile(outFile, svg, "utf8");
      cards.push(`${name}-${mode}.svg`);
    }
  }

  const readme = buildReadme(config);
  await fs.writeFile(readmePath, readme, "utf8");

  console.log(`Generated ${cards.length} SVG cards in profile/cards/ and updated README.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

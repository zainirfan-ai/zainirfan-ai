import crypto from "node:crypto";

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function shortHash(text) {
  return crypto.createHash("sha1").update(String(text)).digest("hex").slice(0, 7);
}

export function seededRandom(seed) {
  let s = typeof seed === "number" ? seed : 0;
  if (typeof seed === "string") {
    for (let i = 0; i < seed.length; i++) {
      s = (s * 31 + seed.charCodeAt(i)) >>> 0;
    }
  }
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

/**
 * Interpolate a 5-color palette ramp into `count` distinct shades (default 7).
 */
export function buildShadeRamp(squares, count = 7) {
  const stops = squares.slice(1); // exclude empty background square
  if (stops.length === 0) return Array(count).fill("#E1141A");
  if (stops.length === 1) return Array(count).fill(stops[0]);

  const result = [];
  for (let i = 0; i < count; i++) {
    const pos = (i / (count - 1)) * (stops.length - 1);
    const low = Math.floor(pos);
    const high = Math.min(stops.length - 1, low + 1);
    const frac = pos - low;
    result.push(lerpColor(stops[low], stops[high], frac));
  }
  return result;
}

export function wrapText(text, maxChars) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function formatShortDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!y || !m || !d) return isoDate;
  return `${months[m - 1]} ${d}, ${y}`;
}

export function formatMonthShort(isoDate) {
  if (!isoDate) return "";
  const m = Number(isoDate.split("-")[1]);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return months[m - 1] ?? "";
}

export function formatNumber(n) {
  return Number(n ?? 0).toLocaleString("en-US");
}

/**
 * Computes current streak, longest streak, and exact date ranges from GitHub calendar weeks.
 */
export function computeStreaks(weeks) {
  const days = [];
  for (const week of weeks ?? []) {
    for (const day of week.contributionDays ?? []) {
      days.push(day);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { count: 0, start: null, end: null, dates: new Set() };
  let runCount = 0;
  let runStart = null;
  let runDates = [];

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount++;
      runDates.push(day.date);
      if (runCount > longest.count) {
        longest = {
          count: runCount,
          start: runStart,
          end: day.date,
          dates: new Set(runDates),
        };
      }
    } else {
      runCount = 0;
      runStart = null;
      runDates = [];
    }
  }

  // Current streak: walk backwards from the last day (allowing today to be 0 if yesterday had a contribution)
  let current = { count: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0) {
    idx--;
  }
  if (idx >= 0 && days[idx].contributionCount > 0) {
    current.end = days[idx].date;
    while (idx >= 0 && days[idx].contributionCount > 0) {
      current.start = days[idx].date;
      current.count++;
      idx--;
    }
  }

  const firstDate = days[0]?.date ?? null;
  const lastDate = days[days.length - 1]?.date ?? null;
  return { days, longest, current, firstDate, lastDate };
}

/**
 * Allocate 100 grid squares across languages using largest remainder method.
 */
export function allocateHundredSquares(languages) {
  if (!languages?.length) return [];
  const total = languages.reduce((s, l) => s + (l.size ?? l.percentage ?? 0), 0);
  if (total <= 0) return [];

  const items = languages.slice(0, 6).map((l) => ({
    name: l.name,
    raw: ((l.size ?? l.percentage ?? 0) / total) * 100,
    color: l.color,
  }));

  // If there are more than 6 languages, group remaining into "Other"
  if (languages.length > 6) {
    const restSize = languages
      .slice(6)
      .reduce((s, l) => s + (l.size ?? l.percentage ?? 0), 0);
    if (restSize > 0) {
      items.push({ name: "Other", raw: (restSize / total) * 100, color: null });
    }
  }

  // Re-normalize to sum to 100
  const rawSum = items.reduce((s, i) => s + i.raw, 0);
  const exact = items.map((i) => ({
    ...i,
    exact: (i.raw / rawSum) * 100,
    floor: Math.floor((i.raw / rawSum) * 100),
  }));

  let remaining = 100 - exact.reduce((s, i) => s + i.floor, 0);
  const byRemainder = [...exact]
    .map((item, idx) => ({ idx, rem: item.exact - item.floor }))
    .sort((a, b) => b.rem - a.rem);

  for (let i = 0; i < remaining; i++) {
    exact[byRemainder[i % byRemainder.length].idx].floor++;
  }

  return exact
    .filter((i) => i.floor > 0)
    .map((i) => ({ name: i.name, count: i.floor, percent: i.exact }));
}

export function buildSampleData(username) {
  const rng = seededRandom(`${username}-sample-v1`);
  const end = new Date("2027-01-01T00:00:00Z");
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);

  // Move start back to Sunday so weeks align cleanly like GitHub
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const weeks = [];
  let cursor = new Date(start);
  let totalContributions = 0;

  // Deterministic sample streak of 18 days in mid-autumn
  const sampleStreakStartIdx = 265;
  const sampleStreakLen = 18;
  let dayIdx = 0;

  while (cursor <= end) {
    const weekDays = [];
    for (let d = 0; d < 7; d++) {
      if (cursor > end) break;
      const iso = cursor.toISOString().slice(0, 10);
      let count = 0;

      const inSampleStreak = dayIdx >= sampleStreakStartIdx && dayIdx < sampleStreakStartIdx + sampleStreakLen;
      const inCurrentStreak = dayIdx >= 360;

      if (inSampleStreak) {
        count = 3 + Math.floor(rng() * 7);
      } else if (inCurrentStreak) {
        count = 2 + Math.floor(rng() * 5);
      } else {
        const roll = rng();
        if (roll > 0.62) count = 1 + Math.floor(rng() * 2);
        if (roll > 0.80) count = 3 + Math.floor(rng() * 4);
        if (roll > 0.93) count = 7 + Math.floor(rng() * 6);
      }

      const level =
        count === 0
          ? "NONE"
          : count <= 2
            ? "FIRST_QUARTILE"
            : count <= 5
              ? "SECOND_QUARTILE"
              : count <= 8
                ? "THIRD_QUARTILE"
                : "FOURTH_QUARTILE";

      weekDays.push({
        date: iso,
        contributionCount: count,
        contributionLevel: level,
      });
      totalContributions += count;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx++;
    }
    if (weekDays.length) weeks.push({ contributionDays: weekDays });
  }

  return {
    source: "sample",
    username,
    stats: {
      commits: 248,
      pullRequests: 14,
      issues: 9,
      stars: 18,
      repos: 12,
      followers: 24,
    },
    languages: [
      { name: "TypeScript", size: 38, color: "#3178C6" },
      { name: "JavaScript", size: 24, color: "#F1E05A" },
      { name: "HTML", size: 17, color: "#E34C26" },
      { name: "CSS", size: 13, color: "#663399" },
      { name: "Python", size: 8, color: "#3572A5" },
    ],
    calendar: {
      totalContributions,
      weeks,
    },
  };
}

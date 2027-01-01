import sharp from "sharp";

/**
 * Reads the user's photo, crops to the face region, resizes to `gridSize x gridSize`,
 * flood-fills the plain light background from the corners, and returns a 2D array of
 * shade levels: 0 = empty background, 1..7 = 7 shades of the accent (lightness mapped).
 *
 * In light mode, darker features (hair, eyes, beard, suit) use higher shade indices (deeper crimson).
 * In dark mode, we flip the shade indices so bright skin reads bright coral/red and dark hair/shadows
 * stay deep dark maroon—ensuring the portrait reads as a face in both themes.
 */
export async function buildPhotoGrid(photoPath, gridSize = 40) {
  const meta = await sharp(photoPath).metadata();
  const w = meta.width ?? 1000;
  const h = meta.height ?? 1000;

  // Tight square crop centered on the face (for portraits with headroom and shoulders)
  const cropSize = Math.round(Math.min(w, h) * 0.72);
  const left = Math.max(0, Math.round((w - cropSize) / 2));
  const top = Math.max(0, Math.round(h * 0.06));

  const { data, info } = await sharp(photoPath)
    .extract({
      left,
      top: Math.min(top, h - cropSize),
      width: cropSize,
      height: cropSize,
    })
    .resize(gridSize, gridSize, { fit: "cover", kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const total = info.width * info.height;
  const luma = new Float32Array(total);
  const sat = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    sat[i] = max === 0 ? 0 : (max - min) / max;
  }

  // Flood-fill from outer border to mark plain white / light-grey background pixels
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = [];

  const isPlainBgPixel = (idx) => luma[idx] >= 210 && sat[idx] <= 0.12;

  for (let x = 0; x < gridSize; x++) {
    const topIdx = x;
    const botIdx = (gridSize - 1) * gridSize + x;
    if (isPlainBgPixel(topIdx)) queue.push(topIdx);
    if (isPlainBgPixel(botIdx)) queue.push(botIdx);
  }
  for (let y = 0; y < gridSize; y++) {
    const lIdx = y * gridSize;
    const rIdx = y * gridSize + (gridSize - 1);
    if (isPlainBgPixel(lIdx)) queue.push(lIdx);
    if (isPlainBgPixel(rIdx)) queue.push(rIdx);
  }

  while (queue.length > 0) {
    const idx = queue.pop();
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (!isPlainBgPixel(idx)) continue;
    isBg[idx] = 1;

    const x = idx % gridSize;
    const y = Math.floor(idx / gridSize);
    if (x > 0) queue.push(idx - 1);
    if (x < gridSize - 1) queue.push(idx + 1);
    if (y > 0) queue.push(idx - gridSize);
    if (y < gridSize - 1) queue.push(idx + gridSize);
  }

  // Gather foreground luminance values for contrast stretching (5th to 95th percentile)
  const fgValues = [];
  for (let i = 0; i < total; i++) {
    if (!isBg[i]) fgValues.push(luma[i]);
  }
  fgValues.sort((a, b) => a - b);
  const pLow = fgValues[Math.floor(fgValues.length * 0.04)] ?? 10;
  const pHigh = fgValues[Math.floor(fgValues.length * 0.96)] ?? 240;
  const span = Math.max(1, pHigh - pLow);

  const grid = [];
  for (let y = 0; y < gridSize; y++) {
    const row = [];
    for (let x = 0; x < gridSize; x++) {
      const idx = y * gridSize + x;
      if (isBg[idx]) {
        row.push(0); // empty background square
      } else {
        // Normalize luminance 0 (darkest) -> 1 (brightest)
        const norm = Math.max(0, Math.min(1, (luma[idx] - pLow) / span));
        // Quantize to 1..7 (1 = lightest, 7 = darkest)
        const darkness = 1 - norm;
        const level = Math.max(1, Math.min(7, Math.floor(darkness * 7) + 1));
        row.push(level);
      }
    }
    grid.push(row);
  }

  return grid;
}

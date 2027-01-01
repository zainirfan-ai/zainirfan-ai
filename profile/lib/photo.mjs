import sharp from "sharp";

/**
 * Reads a transparent cutout PNG (zain-cutout.png), enhances local contrast and sharpens
 * BEFORE downscaling to `gridSize x gridSize` (64x64) so eyes, eyebrows, nose, lips, and
 * beard stay sharp and recognisable.
 *
 * Uses the alpha channel as the exact mask:
 *   - transparent pixels (alpha < 80) => 0 (empty background square)
 *   - every opaque pixel => 1..7 (7 visible shades of the accent, never 0)
 *
 * In light mode: 1 = brightest skin/shirt, 7 = darkest hair/eyes/beard/jacket.
 * In dark mode: flipped in render.mjs so bright skin pops and darkest jacket still maps
 * to a clearly visible low shade (never disappearing into the background).
 */
export async function buildPhotoGrid(photoPath, gridSize = 64) {
  const { data: srcData, info: srcInfo } = await sharp(photoPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = srcInfo.width;
  const h = srcInfo.height;

  // Find opaque bounding box from alpha channel so we frame head + beard + shoulders cleanly
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = srcData[(y * w + x) * 4 + 3];
      if (a >= 80) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback to full image if alpha is empty
  if (minX >= maxX || minY >= maxY) {
    minX = 0;
    minY = 0;
    maxX = w - 1;
    maxY = h - 1;
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  // Build a tight square crop with slight padding around the subject
  const side = Math.min(Math.max(w, h), Math.round(Math.max(bw, bh) * 0.96));
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round(minY + bh * 0.48);
  const cropW = Math.min(w, side);
  const cropH = Math.min(h, side);
  const cropLeft = Math.max(0, Math.min(w - cropW, Math.round(cx - cropW / 2)));
  const cropTop = Math.max(0, Math.min(h - cropH, Math.round(cy - cropH / 2)));

  // 1. Crop first to a standalone buffer so CLAHE window size always fits the cropped image
  const croppedRgbBuf = await sharp(photoPath)
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .flatten({ background: { r: 235, g: 235, b: 235 } })
    .grayscale()
    .toBuffer();

  // Compute safe CLAHE window (~1/6 of cropped side, clamped between 16 and 160)
  const claheWin = Math.max(16, Math.min(160, Math.round(Math.min(cropW, cropH) / 6)));

  // Apply CLAHE + contrast + sharpen at FULL resolution before downscaling
  const sharpenedFullBuf = await sharp(croppedRgbBuf)
    .clahe({ width: claheWin, height: claheWin, maxSlope: 3 })
    .linear(1.12, -14)
    .sharpen({ sigma: 1.4, m1: 1.1, m2: 2.2 })
    .toBuffer();

  // Then downscale cleanly to 64x64 and read true luminance with explicit channel stride
  const { data: enhancedRgbBuf, info: rgbInfo } = await sharp(sharpenedFullBuf)
    .toColourspace("b-w")
    .resize(gridSize, gridSize, { fit: "cover", kernel: sharp.kernel.lanczos3 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // 2. Downscale the alpha channel cleanly as the exact cutout mask
  const { data: alphaBuf, info: alphaInfo } = await sharp(photoPath)
    .ensureAlpha()
    .extractChannel("alpha")
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize(gridSize, gridSize, { fit: "cover", kernel: sharp.kernel.lanczos3 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgbStride = rgbInfo.channels;
  const alphaStride = alphaInfo.channels;
  const total = gridSize * gridSize;
  const fgLuma = [];
  for (let i = 0; i < total; i++) {
    if (alphaBuf[i * alphaStride] >= 80) {
      fgLuma.push(enhancedRgbBuf[i * rgbStride]);
    }
  }
  fgLuma.sort((a, b) => a - b);

  // Percentile range for strong, natural tonal separation without crushing features
  const pLow = fgLuma[Math.floor(fgLuma.length * 0.02)] ?? 8;
  const pHigh = fgLuma[Math.floor(fgLuma.length * 0.98)] ?? 248;
  const span = Math.max(1, pHigh - pLow);

  const grid = [];
  for (let y = 0; y < gridSize; y++) {
    const row = [];
    for (let x = 0; x < gridSize; x++) {
      const idx = y * gridSize + x;
      if (alphaBuf[idx * alphaStride] < 80) {
        // Transparent pixel -> empty background square
        row.push(0);
      } else {
        // Every opaque pixel stays visible (levels 1..7)
        const norm = Math.max(0, Math.min(1, (enhancedRgbBuf[idx * rgbStride] - pLow) / span));
        // Slight gamma so dark jacket & mid-tone skin separate cleanly while keeping eyes/beard sharp
        const darkness = 1 - Math.pow(norm, 0.92);
        const level = Math.max(1, Math.min(7, Math.floor(darkness * 7) + 1));
        row.push(level);
      }
    }
    grid.push(row);
  }

  return grid;
}

"use client";

/** Claude reads images at up to about this many pixels on the long edge. */
const MAX_EDGE = 1568;
const MAX_BASE64 = 1_400_000;

/**
 * Shrinks a screenshot before upload: quicker on a slow connection, and
 * re-encoding also strips metadata such as the photo's location.
 */
export async function shrinkImage(
  file: File,
  { maxEdge = MAX_EDGE, maxBase64 = MAX_BASE64 } = {},
): Promise<{ mediaType: "image/jpeg"; data: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5]) {
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (data && data.length <= maxBase64) return { mediaType: "image/jpeg", data };
    }
    throw new Error("Image is too large");
  } finally {
    bitmap.close();
  }
}

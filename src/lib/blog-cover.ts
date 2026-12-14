"use client";

export const MAX_COVER_BYTES = 320 * 1024;
const PREFIX = "data:image/webp;base64,";
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp"]);

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (!blob || blob.type !== "image/webp") reject(new Error("Este navegador no pudo preparar la portada."));
    else resolve(blob);
  }, "image/webp", quality));
}

export async function prepareCover(file: File): Promise<string> {
  if (!ACCEPTED.has(file.type)) throw new Error("Elegí una imagen JPG, PNG o WebP.");
  if (file.size < 1 || file.size > 20 * 1024 * 1024) throw new Error("Elegí una imagen de hasta 20 MB.");
  const image = await createImageBitmap(file).catch(() => { throw new Error("No pude abrir esa imagen."); });
  try {
    const canvas = document.createElement("canvas");
    for (const [size, quality] of [[1600, .85], [1280, .82], [1024, .74], [800, .62], [640, .56]]) {
      const scale = Math.min(1, size / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No pude preparar la portada.");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvasBlob(canvas, quality);
      if (blob.size > MAX_COVER_BYTES) continue;
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("No pude leer la imagen."));
        reader.onerror = () => reject(new Error("No pude leer la imagen."));
        reader.readAsDataURL(blob);
      });
    }
    throw new Error("No pude reducir la portada. Probá con una imagen más chica.");
  } finally {
    image.close();
  }
}

export function coverBytes(data: string): Uint8Array {
  if (!data.startsWith(PREFIX) || data.length > PREFIX.length + Math.ceil(MAX_COVER_BYTES / 3) * 4) throw new Error("Portada inválida.");
  const raw = atob(data.slice(PREFIX.length));
  if (raw.length < 12 || raw.length > MAX_COVER_BYTES || raw.slice(0, 4) !== "RIFF" || raw.slice(8, 12) !== "WEBP") {
    throw new Error("Portada inválida.");
  }
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export async function coverFilename(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const key = Array.from(hash.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return "cover-" + key + ".webp";
}

// Lectura de fotos del celular o la compu, igual para fichas, admin y comentarios.

const MAX_BYTES = 40 * 1024 * 1024;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

/** Algunos celulares (Android, WhatsApp) entregan la foto sin tipo: en ese caso se intenta abrirla igual. */
const looksLikeImage = (f: File) => !f.type || f.type.startsWith("image/") || IMAGE_EXT.test(f.name);

async function decode(f: File): Promise<CanvasImageSource & { width: number; height: number }> {
  // createImageBitmap respeta la orientación de la cámara y usa menos memoria en fotos grandes.
  if ("createImageBitmap" in window) {
    try { return await createImageBitmap(f, { imageOrientation: "from-image" }); } catch { /* probar con <img> */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode")); };
    img.src = url;
  });
}

function unreadable(f: File) {
  return /\.(heic|heif)$/i.test(f.name) || /hei[cf]/i.test(f.type)
    ? "Esta foto está en formato HEIC y este navegador no la abre. Sacale una captura de pantalla y subí la captura, o elegila desde la galería en JPG."
    : "No se pudo leer la foto. Probá con un JPG o PNG, o subí una captura de pantalla.";
}

/** Valida y dibuja la foto en un canvas. `draw` recibe la imagen ya decodificada. */
async function render(f: File, draw: (img: CanvasImageSource & { width: number; height: number }) => HTMLCanvasElement, quality: number) {
  if (!looksLikeImage(f)) throw new Error("Ese archivo no es una foto. Elegí una imagen JPG o PNG.");
  if (f.size > MAX_BYTES) throw new Error("La foto pesa demasiado (más de 40 MB). Probá con otra o con una captura.");
  let img;
  try { img = await decode(f); } catch { throw new Error(unreadable(f)); }
  if (!img.width || !img.height) throw new Error(unreadable(f));
  const out = draw(img).toDataURL("image/jpeg", quality);
  if ("close" in img && typeof img.close === "function") img.close();
  if (!out.startsWith("data:image/jpeg")) throw new Error(unreadable(f));
  return out;
}

/** Recorte cuadrado de 400px para la carta, un poco hacia arriba (las caras suelen estar arriba). */
export const squarePhoto = (f: File) => render(f, img => {
  const c = document.createElement("canvas"), size = c.width = c.height = 400, crop = Math.min(img.width, img.height);
  c.getContext("2d")!.drawImage(img, (img.width - crop) / 2, (img.height - crop) * .3, crop, crop, 0, 0, size, size);
  return c;
}, .85);

/** Foto para comentarios: lado mayor de hasta 1280px. */
export const chatPhoto = (f: File) => render(f, img => {
  const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}, .82);

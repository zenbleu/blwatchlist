export interface ImageOptimizeOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

/**
 * Computes scaled dimensions that fit inside `maxWidth` x `maxHeight` while
 * preserving aspect ratio and never upscaling smaller images.
 */
export function fitDimensions(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || maxWidth <= 0 || maxHeight <= 0) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image.'));
    img.src = src;
  });
}

/**
 * Reads an uploaded image file and optimizes oversized raster uploads into a
 * compact WebP (or JPEG fallback) data URL so growing collections stay lean
 * without sacrificing visual sharpness. Preserves GIF/SVG files verbatim and
 * keeps the original if re-encoding is larger.
 */
export async function readAndOptimizeImage(
  file: File,
  options: ImageOptimizeOptions = {},
): Promise<string> {
  const originalDataUrl = await readFileAsDataUrl(file);
  if (!originalDataUrl) return '';

  // Preserve animated GIFs and vector SVGs verbatim.
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return originalDataUrl;
  }

  const maxWidth = options.maxWidth ?? 600;
  const maxHeight = options.maxHeight ?? 900;
  const quality = options.quality ?? 0.82;

  try {
    const img = await loadImageElement(originalDataUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) return originalDataUrl;

    const target = fitDimensions(naturalWidth, naturalHeight, maxWidth, maxHeight);
    const needsResize = target.width < naturalWidth || target.height < naturalHeight;
    // Skip re-encoding already tiny images (< 80 KB) that don't need resizing.
    if (!needsResize && originalDataUrl.length <= 110_000) {
      return originalDataUrl;
    }

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return originalDataUrl;

    ctx.drawImage(img, 0, 0, target.width, target.height);

    let encoded = canvas.toDataURL('image/webp', quality);
    if (!encoded.startsWith('data:image/webp')) {
      encoded = canvas.toDataURL('image/jpeg', quality);
    }

    return encoded.length > 0 && encoded.length < originalDataUrl.length
      ? encoded
      : originalDataUrl;
  } catch {
    return originalDataUrl;
  }
}

/*
 * How a picture is written out as an address. One rule for the door, which keeps a picture so
 * (src/commands/images.ts), and for the place that hands a drawer the pixels that a room drew (./drawn.ts).
 */

const JPEG_QUALITY = 0.85
const WEBP_QUALITY = 0.9

/** True when any pixel is not fully opaque (RGBA bytes, as from `getImageData`). */
export function hasTransparency(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) return true
  }
  return false
}

/**
 * A see-through picture as it is kept: a PNG, and where it is kept light the shorter of that and a WebP (the
 * browser dithers a gradient, which makes a PNG of it hundreds of thousands of characters long). A browser that
 * writes no WebP answers with a PNG, and the PNG stays.
 */
function seeThrough(canvas: HTMLCanvasElement, light: boolean): string {
  const png = canvas.toDataURL('image/png')
  if (!light) return png
  const webp = canvas.toDataURL('image/webp', WEBP_QUALITY)
  return webp.length < png.length ? webp : png
}

/** How a picture is written: on white, kept light where it is see-through, or of a kind that has no see-through pixel. */
interface Writing {
  onWhite: boolean
  lightly: boolean
  opaque: boolean
}

/**
 * A picture as it is stored: drawn once on a canvas of `pixels`, on white where that is asked, and written as a
 * JPEG unless a pixel of it is see-through.
 */
export function written(picture: CanvasImageSource, pixels: { width: number; height: number }, { onWhite, lightly, opaque }: Writing): string {
  const canvas = document.createElement('canvas')
  canvas.width = pixels.width
  canvas.height = pixels.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw pictures')
  context.imageSmoothingQuality = 'high'
  if (onWhite) {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, pixels.width, pixels.height)
  }
  context.drawImage(picture, 0, 0, pixels.width, pixels.height)
  // JPEG has no transparency, so a JPEG source needs no look at its pixels; neither does a picture laid on white.
  const transparent = !onWhite && !opaque && hasTransparency(context.getImageData(0, 0, pixels.width, pixels.height).data)
  return transparent ? seeThrough(canvas, lightly) : canvas.toDataURL('image/jpeg', JPEG_QUALITY)
}

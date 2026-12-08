import * as THREE from 'three'
import { glyphDataUrl, hasGlyph } from './index'

/**
 * Glyphs as textures for the 3D scene: the icon is rasterised once per (id, colour) onto a transparent canvas
 * and shared by every shape that shows it.
 */

const SIZE = 256
const cache = new Map<string, THREE.CanvasTexture>()

/**
 * A texture showing the glyph in the given colour on a transparent background, or null for an unknown id.
 * The picture is drawn asynchronously: `onReady` fires when it has arrived (ask for a re-render there).
 * Calls for the same id and colour share one texture, so never dispose it.
 */
export function glyphTexture(id: string, color: string, onReady?: () => void): THREE.CanvasTexture | null {
  if (!hasGlyph(id) || typeof document === 'undefined') return null
  const key = `${id}|${color.toLowerCase()}`
  const existing = cache.get(key)
  if (existing) return existing

  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  cache.set(key, texture)

  const url = glyphDataUrl(id, { color, size: SIZE, strokeWidth: 2 })
  const image = new Image()
  image.onload = () => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, SIZE, SIZE)
    ctx.drawImage(image, 0, 0, SIZE, SIZE)
    texture.needsUpdate = true
    onReady?.()
  }
  if (url) image.src = url
  return texture
}

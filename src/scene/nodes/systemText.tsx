import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, PlaneGeometry, SRGBColorSpace } from 'three'
import type { MeshBasicMaterial } from 'three'
import type { WordFont } from '../../look/brandType'
import type { Color } from '../../model/types'
import { invalidate } from '../bridge'
import { useGraphicsEpoch } from '../stageSurface'
import { noRaycast } from './constants'
import { systemFont, wrapLines } from './labelText'
import { usePresencePaint } from './presence'
import { LINE_HEIGHT } from './textFit'

/**
 * Text the bundled label font cannot draw (arrows, Greek, Hebrew, Chinese, emoji, …), drawn with the fonts of
 * the machine the app runs on.
 *
 * The scene's text renderer only knows the font files it is given. For any other character it looks up and
 * downloads a font from a public CDN, and a label that cannot reach it never appears. A diagram tool is used
 * on planes and behind firewalls, so Superglass never asks: a label with such characters is laid out and painted
 * by the browser onto a small canvas (which knows every script the system has a font for, shapes right-to-left
 * text, and draws emoji in colour) and shown as a picture of the text, in the same place, at the same size,
 * wrapped by the same rules. Latin labels are untouched: they stay crisp vector text.
 */

/** Canvas pixels per unit of font size: sharp at any zoom a diagram is read at, small enough to keep many. */
const PIXELS_PER_EM = { min: 40, max: 96, perUnit: 4 }
/** No picture of a text is wider or taller than this, in canvas pixels. */
const MAX_PIXELS = 2048
/** Room around the text in its picture, as a fraction of the font size: slanted and tall glyphs reach past their line box. */
const BLEED = 0.2

const UNIT_PLANE = new PlaneGeometry(1, 1)

let scratch: CanvasRenderingContext2D | null = null
function measuringContext(): CanvasRenderingContext2D | null {
  scratch ??= document.createElement('canvas').getContext('2d')
  return scratch
}

interface Picture {
  texture: CanvasTexture
  /** Size of the text block, in world units (without the bleed). */
  width: number
  height: number
  /** The bleed around it, in world units. */
  bleed: number
}

function paintText(text: string, fontSize: number, bold: boolean, italic: boolean, color: Color, maxWidth: number, align: 'left' | 'center' | 'right', font?: WordFont): Picture | null {
  const measuring = measuringContext()
  if (!measuring || !(fontSize > 0)) return null
  let pixels = Math.max(PIXELS_PER_EM.min, Math.min(PIXELS_PER_EM.max, fontSize * PIXELS_PER_EM.perUnit))
  measuring.font = systemFont(pixels, bold, italic, font)
  const scaleOf = () => pixels / fontSize
  const lines = wrapLines(text, maxWidth * scaleOf(), (run) => measuring.measureText(run).width)
  let widest = 0
  for (const line of lines) widest = Math.max(widest, measuring.measureText(line).width)
  // A very long line or a very tall block is painted smaller rather than cut off.
  const most = Math.max(widest, lines.length * LINE_HEIGHT * pixels) * (1 + BLEED)
  if (most > MAX_PIXELS) {
    const shrink = MAX_PIXELS / most
    pixels *= shrink
    widest *= shrink
  }
  const lineHeight = LINE_HEIGHT * pixels
  const bleed = BLEED * pixels
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, Math.ceil(widest + bleed * 2))
  canvas.height = Math.max(2, Math.ceil(lines.length * lineHeight + bleed * 2))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.font = systemFont(pixels, bold, italic, font)
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.textAlign = align
  const x = align === 'left' ? bleed : align === 'right' ? canvas.width - bleed : canvas.width / 2
  lines.forEach((line, index) => ctx.fillText(line, x, bleed + (index + 0.5) * lineHeight))
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  // Sharp when seen at a slant, which is how the 3D view sees text that lies flat.
  texture.anisotropy = 8
  const scale = pixels / fontSize
  return { texture, width: widest / scale, height: (lines.length * lineHeight) / scale, bleed: bleed / scale }
}

export interface SystemTextProps {
  text: string
  fontSize: number
  bold: boolean
  italic: boolean
  color: Color
  /** 1, or less when the shape is dimmed. The shape's presence is applied on top of it, frame by frame. */
  opacity: number
  maxWidth: number
  anchorX: 'left' | 'center' | 'right'
  anchorY: 'top' | 'middle' | 'bottom'
  /** Whether pointing at the text counts as pointing at the shape. */
  pickable: boolean
  /** The font of a brand whose letters the text has, and others with them: these are drawn in the fonts behind it. */
  font?: WordFont
  /** Told the block the text takes, in the form the scene's text renderer reports it. */
  onSync?: (laidOut: { textRenderInfo: { blockBounds: [number, number, number, number] } }) => void
}

/**
 * A text painted with the system's fonts, standing in its own XY plane like the scene's other text: `anchorX`
 * and `anchorY` say which point of its block is at the origin.
 */
export function SystemText({ text, fontSize, bold, italic, color, opacity, maxWidth, anchorX, anchorY, pickable, font: words, onSync }: SystemTextProps) {
  // The label font arrives a moment after the page: what was painted before it did is painted again.
  const [fontsReady, setFontsReady] = useState(0)
  useEffect(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    const font = systemFont(PIXELS_PER_EM.min, bold, italic, words)
    // Only the font files that ship with the app are ever asked for: the page declares no others.
    if (!fonts || fonts.check(font, text)) return
    let live = true
    fonts
      .load(font, text)
      .then(() => live && setFontsReady((n) => n + 1))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [bold, italic, text, words])

  // A crash of the graphics process empties every canvas on the page, this text's among them: once the
  // graphics are back it is painted again, into a canvas of its own.
  const graphics = useGraphicsEpoch()
  const picture = useMemo(
    // `fontsReady` and `graphics` only say that the same text has to be painted again.
    () => (fontsReady >= 0 && graphics >= 0 ? paintText(text, fontSize, bold, italic, color, maxWidth, anchorX, words) : null),
    [text, fontSize, bold, italic, color, maxWidth, anchorX, words, fontsReady, graphics],
  )
  useEffect(() => {
    // The canvas only draws on demand: ask for a frame now that there is something new to show.
    invalidate()
    return () => picture?.texture.dispose()
  }, [picture])

  const material = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    const shown = opacity * presence
    if (material.current && material.current.opacity !== shown) material.current.opacity = shown
  })

  const width = picture?.width ?? 0
  const height = picture?.height ?? 0
  const left = anchorX === 'left' ? 0 : anchorX === 'right' ? -width : -width / 2
  const bottom = anchorY === 'bottom' ? 0 : anchorY === 'top' ? -height : -height / 2
  useLayoutEffect(() => {
    if (picture) onSync?.({ textRenderInfo: { blockBounds: [left, bottom, left + width, bottom + height] } })
  }, [picture, left, bottom, width, height, onSync])

  if (!picture) return null
  return (
    <mesh
      geometry={UNIT_PLANE}
      position={[left + width / 2, bottom + height / 2, 0]}
      scale={[width + picture.bleed * 2, height + picture.bleed * 2, 1]}
      {...(pickable ? null : { raycast: noRaycast })}
    >
      {/* Blended, so it never writes depth; the offset keeps it in front of the surface it lies a hair above. */}
      <meshBasicMaterial
        ref={material}
        map={picture.texture}
        transparent
        depthWrite={false}
        side={DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  )
}

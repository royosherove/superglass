import type { jsPDF } from 'jspdf'

/**
 * svg2pdf.js leans on the browser's layout engine even where the result is not used: it measures every text
 * through SVG layout and a canvas, and loads every picture through an <img>. A DOM without layout (jsdom, in
 * unit tests) has none of the three, so the conversion would throw or wait forever.
 *
 * The PDF exporter positions every line of text itself and jsPDF decodes pictures itself, so for the duration
 * of a conversion those three can be answered with harmless stand-ins. In a real browser nothing is touched.
 */

let layoutEngine: boolean | undefined

/** True in a browser that lays out and paints; false in a DOM emulation and where there is no DOM at all. */
export function hasLayoutEngine(): boolean {
  // Decided once, before any stand-in exists: afterwards a stand-in would pass for the real thing.
  layoutEngine ??=
    typeof document !== 'undefined' &&
    typeof SVGGraphicsElement !== 'undefined' &&
    typeof SVGGraphicsElement.prototype.getBBox === 'function'
  return layoutEngine
}

type Undo = () => void

let users = 0
let undo: Undo[] = []

function install(pdf: jsPDF): Undo[] {
  const restore: Undo[] = []
  const scope = globalThis as unknown as Record<string, unknown>

  const svg = (scope.SVGElement as { prototype: Record<string, unknown> } | undefined)?.prototype
  if (svg && typeof svg.getBBox !== 'function') {
    svg.getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 })
    restore.push(() => {
      delete svg.getBBox
    })
  }

  const canvas = (scope.HTMLCanvasElement as { prototype: Record<string, unknown> } | undefined)?.prototype
  if (canvas) {
    const original = canvas.getContext
    canvas.getContext = () => null
    restore.push(() => {
      canvas.getContext = original
    })
  }

  // Reports a picture's size from its header (jsPDF reads PNG, JPEG, GIF, BMP and WebP itself).
  class HeaderImage {
    width = 0
    height = 0
    onload: (() => void) | null = null
    onerror: ((reason: unknown) => void) | null = null
    set src(value: string) {
      queueMicrotask(() => {
        try {
          const size = pdf.getImageProperties(value)
          this.width = size.width
          this.height = size.height
          this.onload?.()
        } catch (error) {
          this.onerror?.(error)
        }
      })
    }
  }
  const originalImage = scope.Image
  scope.Image = HeaderImage
  restore.push(() => {
    scope.Image = originalImage
  })
  return restore
}

/** Runs an svg2pdf conversion, lending a layout-less DOM what the conversion asks of it. */
export async function withLayoutStandIns<T>(pdf: jsPDF, run: () => Promise<T>): Promise<T> {
  if (typeof document === 'undefined' || hasLayoutEngine()) return run()
  if (users++ === 0) undo = install(pdf)
  try {
    return await run()
  } finally {
    if (--users === 0) {
      for (const restore of undo) restore()
      undo = []
    }
  }
}

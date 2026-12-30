/**
 * How big the tab of a layer's name is in the 3D view, for a camera. The stage, the frame of a picture and what
 * reckons a picture without a window all read it here. Pure.
 */

/** Tab metrics in world units (the tab is part of the scene, like every label). */
export const TAB = {
  /** The usual size of a layer's name: LAYER_TEXT_SIZE of src/model/textSize.ts, said again since this file asks no other: a browser test reads it. */
  fontSize: 14,
  height: 25,
  pad: 10,
  radius: 6,
  /** Gap between the tabs of sheets that share a plane (layer spacing 0), which stand as a column, one under the other. */
  gap: 4,
  /** Rough width of a glyph in the label font, as a fraction of the font size: sizes the tab until the text is measured. */
  glyph: 0.5,
  /**
   * A name nobody can read is no use: when the tab would be drawn smaller than this (zoomed out) it grows to hold
   * this text size on screen, up to `maxGrowth` times.
   */
  minTextPixels: 12,
  maxGrowth: 8,
} as const

/** What a tab says: the layer's name, or a stand-in for a layer without one. */
export function tabLabel(name: string): string {
  return name.trim() || 'Layer'
}

/** Width of a tab before its text has been measured, in tab units. */
export function roughTabWidth(label: string): number {
  return Math.ceil(label.length * TAB.fontSize * TAB.glyph) + TAB.pad * 2
}

/**
 * How many times its drawn size a tab is where a world unit covers `pixels` screen pixels: as large as its drawing
 * says the names of its layers are (`size`, in world units), and enough for readable text. A drawing that says a
 * larger size than the usual one has larger names there too, by the root of how many times as large it is: twice
 * the number is plainly larger, and a very large one does not take the room of the drawing. The tab faces the
 * camera, so it needs nothing more for being seen at a slant.
 */
export function tabGrowth(pixels: number, size: number = TAB.fontSize): number {
  const said = size / TAB.fontSize
  const readable = Math.min(TAB.minTextPixels / (TAB.fontSize * Math.max(pixels, 1e-6)), TAB.maxGrowth)
  return Math.max(readable * Math.sqrt(Math.max(said, 1)), said)
}

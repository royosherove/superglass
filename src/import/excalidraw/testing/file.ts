/** One element of a scene, as its file writes it. */
export type Element = Record<string, unknown>

const base = (id: string, type: string, x: number, y: number, width: number, height: number): Element => ({ id, type, x, y, width, height, angle: 0, isDeleted: false, groupIds: [], link: null })

/** A shape of a type, 160 by 80, with its corner at the place given. */
export const shape = (type: string, id: string, x: number, y: number, more: Element = {}): Element => ({ ...base(id, type, x, y, 160, 80), roundness: null, ...more })

/** A sharp rectangle of 160 by 80 with its corner at the place given. */
export const box = (id: string, x: number, y: number, more: Element = {}): Element => shape('rectangle', id, x, y, more)

/** A text of 100 by 25: loose, or inside the shape or the arrow that `containerId` names. */
export const text = (id: string, words: string, more: Element = {}): Element => ({ ...base(id, 'text', 0, 0, 100, 25), text: words, originalText: words, containerId: null, ...more })

const tie = (id: string | null): Element | null => (id === null ? null : { elementId: id, focus: 0, gap: 1 })

/** An arrow from one element to another, with a head at its end. Null: that end is tied to nothing and lies where `x`, `y` and `points` say. */
export const arrow = (id: string, from: string | null, to: string | null, more: Element = {}): Element => ({
  ...base(id, 'arrow', 0, 0, 0, 0),
  points: [[0, 0], [0, 0]],
  startBinding: tie(from),
  endBinding: tie(to),
  startArrowhead: null,
  endArrowhead: 'arrow',
  strokeStyle: 'solid',
  roundness: null,
  elbowed: false,
  ...more,
})

/** A frame under a name, or under none. */
export const frame = (id: string, name: string | null, x: number, y: number, width: number, height: number): Element => ({ ...base(id, 'frame', x, y, width, height), name })

/** The text of a file of these elements. */
export const scene = (elements: readonly unknown[], more: Record<string, unknown> = {}): string =>
  JSON.stringify({ type: 'excalidraw', version: 2, source: 'rows', elements, appState: {}, files: {}, ...more })

export const bytesOf = (written: string): Uint8Array => new TextEncoder().encode(written)

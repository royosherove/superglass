import { describe, expect, it } from 'vitest'
import { artworkFor, buildRelief } from '../art'
import { shapeThemes } from '../art/registry'
import { createNode, nodeLabelPlacement } from '../model/defaults'
import type { NodeItem, ShapeKind, Size3 } from '../model/types'
import { loadSample, SAMPLES } from './index'
import { everyDiagram, placedBySankey } from './quality'

/**
 * "Labels fit their shapes", checked with the scene's own text fitting.
 *
 * The scene shrinks a label that does not fit the face of its shape (scene/nodes/textFit.ts). An example should
 * never need that: every label must fit at the size it asks for, so the lettering of a diagram is all one size.
 * That goes for the diagrams its shapes explode into as much as for the one on top, and for every theme the
 * app ships as much as for the classic shapes.
 *
 * Which shapes carry their name on their face is asked of the shape, not of its kind: most artwork has its
 * name underneath, where nothing shrinks it, but a picture can ask for the name to be printed on it
 * (`data-label="face"`, most of the silhouettes), and then the room is the middle of the picture's body.
 *
 * The fitting belongs to the nodes module, so it is looked up here rather than imported by name: if it moves,
 * this check shows up as skipped instead of taking the whole test file down.
 */

interface Room {
  maxWidth: number
  maxHeight: number
}
type Relief = ReturnType<typeof buildRelief>
type FaceLabelBox = (kind: ShapeKind, size: Size3, fontSize: number) => Room
type ArtFaceSpot = (relief: Relief, size: Size3, fontSize: number) => Room
type FontVariantOf = (bold: boolean, italic: boolean) => string
type FitScale = (text: string, fontSize: number, maxWidth: number, maxHeight: number, variant: string) => number

const [layout] = Object.values(
  import.meta.glob<{ faceLabelBox?: FaceLabelBox; artFaceSpot?: ArtFaceSpot }>('../scene/nodes/labelLayout.ts', { eager: true }),
)
const [fitting] = Object.values(
  import.meta.glob<{ fitScale?: FitScale; fontVariant?: FontVariantOf }>('../scene/nodes/textFit.ts', { eager: true }),
)
const faceLabelBox = layout?.faceLabelBox
const artFaceSpot = layout?.artFaceSpot
const fitScale = fitting?.fitScale
const fontVariant = fitting?.fontVariant
const available =
  typeof faceLabelBox === 'function' &&
  typeof artFaceSpot === 'function' &&
  typeof fitScale === 'function' &&
  typeof fontVariant === 'function'

/** The room a shape has for a name on its face, or null when its name is not on its face. */
function faceRoom(node: NodeItem): Room | null {
  if (nodeLabelPlacement(node) !== 'face') return null
  const art = node.kind === 'art' ? artworkFor(node) : null
  if (art) return artFaceSpot!(buildRelief(art, node.size, node.style.fill), node.size, node.style.fontSize)
  return faceLabelBox!(node.kind, node.size, node.style.fontSize)
}

/** How much of its own size the scene would draw a shape's name at: 1 when it fits. */
function drawnAt(node: NodeItem): number {
  const room = faceRoom(node)
  if (!room || !node.label) return 1
  return fitScale!(node.label, node.style.fontSize, room.maxWidth, room.maxHeight, fontVariant!(node.style.bold, node.style.italic))
}

/**
 * A picture too small to hold the name of its own concept, at its own size, cannot be asked to hold an
 * example's name: that is the picture's shortcoming, and no example can lay itself out of it. Such a picture
 * is left out of the check for as long as it stays that way, and only the ones listed below may be: a new one
 * fails here, so it is not waved through unseen.
 */
function cannotHoldItsOwnName(node: NodeItem, theme: string): boolean {
  if (node.kind !== 'art' || !node.art || !node.concept) return false
  return drawnAt(createNode({ concept: node.concept, theme, layerId: node.layerId })) < 1
}

/**
 * Pictures known to be too small for their own name, as "<theme>/<concept>". The silhouettes draw production
 * as a stepped plateau and print the name on its top step, 112 by 32 units of a 180 by 100 picture: "Production"
 * is drawn at 96% there, and a longer name smaller still. The artwork packs are the foundation's.
 */
const KNOWN_SMALL_FACES = ['silhouettes/production']

const EXAMPLES = SAMPLES.filter((s) => !s.testing).map((s) => s.id)
const THEMES = shapeThemes().map((theme) => theme.id)
const CASES = THEMES.flatMap((theme) => EXAMPLES.map((id) => ({ id, theme })))

describe.skipIf(!available)('labels fit their shapes at full size', () => {
  it('looks at every theme the app ships, and at names printed on pictures', () => {
    expect(THEMES.length).toBeGreaterThan(1)
    // Otherwise the check below would be looking at lettered boxes only.
    const printed = THEMES.flatMap((theme) =>
      Object.values(loadSample('factory-pack', theme)!.nodes).filter((node) => node.kind === 'art' && faceRoom(node)),
    )
    expect(printed.length).toBeGreaterThan(0)
  })

  it('leaves out only the pictures known to be too small for their own name', () => {
    const leftOut = new Set<string>()
    for (const theme of THEMES) {
      // The shape pack has one shape of every concept, so it shows every picture a theme has.
      for (const node of Object.values(loadSample('factory-pack', theme)!.nodes)) {
        if (cannotHoldItsOwnName(node, theme)) leftOut.add(node.art!)
      }
    }
    expect(KNOWN_SMALL_FACES).toEqual(expect.arrayContaining([...leftOut]))
  })

  it.each(CASES)('$id, in the $theme theme', ({ id, theme }) => {
    const shrunk: string[] = []
    for (const { doc } of everyDiagram(loadSample(id, theme)!)) {
      // A bar of a Sankey is too slim to carry its name: its words lie beside it.
      const bar = placedBySankey(doc)
      for (const node of Object.values(doc.nodes)) {
        if (cannotHoldItsOwnName(node, theme) || bar(node)) continue
        const scale = drawnAt(node)
        if (scale < 1) shrunk.push(`${node.id} "${node.label.replace(/\n/g, ' / ')}" would be drawn at ${Math.round(scale * 100)}%`)
      }
    }
    expect(shrunk).toEqual([])
  })
})

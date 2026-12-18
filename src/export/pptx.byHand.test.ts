import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, ShapeKind } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { FREEHAND_ROLE } from './flat/freehand'
import { buildPptx } from './pptx'

/*
 * Slides stay clean: a deck draws every line exact, also under a set that draws lines by hand.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const KINDS: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud']

function drawing(theme: string): ArchDocument {
  const doc = createDocument('By hand')
  doc.settings.shapeTheme = theme
  KINDS.forEach((kind, at) => {
    doc.nodes[`n-${at}`] = createNode({ id: `n-${at}`, kind, layerId: doc.layers[0].id, x: at * 240, z: 0, label: kind })
  })
  return doc
}

async function slidesOf(doc: ArchDocument): Promise<string[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const names = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort()
  return Promise.all(names.map((name) => zip.file(name)!.async('string')))
}

describe('a deck of a drawing whose set draws lines by hand', () => {
  it('has the slides of the same drawing under a set of exact lines, object for object', async () => {
    const byHand = drawing('quill')
    // The drawing itself is by hand: the flat drawing of the SVG has the lines of the pen.
    expect(buildFlatDiagram(byHand).layers.flatMap((layer) => layer.shapes).filter((shape) => shape.parts.some((part) => part.role === FREEHAND_ROLE))).toHaveLength(KINDS.length)
    const slides = await slidesOf(byHand)
    expect(slides.length).toBeGreaterThan(0)
    expect(slides).toEqual(await slidesOf(drawing(CLASSIC_THEME)))
    expect(slides.join('')).not.toContain(FREEHAND_ROLE)
  })
})

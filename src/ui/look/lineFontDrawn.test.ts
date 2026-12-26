// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { buildFlatDiagram } from '../../export/flat/build'
import type { FlatLabel } from '../../export/flat/types'
import { MONO_DECK_FACE, MONO_FONT_FAMILY } from '../../export/monoWords'
import { renderSvg } from '../../export/svg'
import { slideObjects } from '../../export/testing/filesRead'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { fontCommands } from './commands'

/*
 * What the stage and the saved files draw for the label of a connector after "Monospace font" was run on it: the
 * same as for a file that says the font on that connector. The two rows are run from `fontCommands` alone, so
 * that the true makers of the files stand beside them.
 */

const WORDS = 'ships 30 crates'
/** The two connectors of the made drawing, with the same words: the command is run on the second. */
const IDS = ['left', 'picked'] as const

/** A drawing of two connectors with the same words, each between two shapes of its own: `inFont` says the monospace font on the second, as a file would. */
function wharf(inFont: boolean): ArchDocument {
  const doc = createDocument('Wharf')
  // Two drawings that say the same are the same to the letter: the names that a new drawing draws by lot are said.
  doc.id = 'wharf'
  doc.layers[0].id = 'quay'
  IDS.forEach((id, row) => {
    doc.nodes[`${id}_from`] = createNode({ id: `${id}_from`, layerId: 'quay', label: `Crane ${row}`, x: 0, z: row * 220 })
    doc.nodes[`${id}_to`] = createNode({ id: `${id}_to`, layerId: 'quay', label: `Barge ${row}`, x: 420, z: row * 220 })
    doc.edges[id] = createEdge({ id, source: `${id}_from`, target: `${id}_to`, label: WORDS, style: inFont && id === 'picked' ? { font: 'mono' } : {} })
  })
  return doc
}

/** A document as a file holds it and the reader of a file gives it back. */
const savedAndRead = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(serializeDocument(doc))).doc
const labelOf = (doc: ArchDocument, id: string): FlatLabel =>
  buildFlatDiagram(doc)
    .layers.flatMap((layer) => layer.connectors)
    .find((connector) => connector.id === id)!.label!
/** The words of a label that an SVG sets in the monospace family. */
const inTheFamily = (svg: string, id: string): string[] =>
  [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll(`g[data-label-for="${id}"] text`)].filter((text) => text.getAttribute('font-family') === MONO_FONT_FAMILY).map((text) => text.textContent ?? '')

/** The drawing that "Monospace font" leaves with the second connector selected alone. */
let after: ArchDocument

beforeEach(() => {
  useDoc.getState().setDocument(wharf(false))
  useUI.getState().select({ nodeIds: [], edgeIds: ['picked'] })
  fontCommands()
    .find((command) => command.id === 'look.font.mono')!
    .run()
  after = useDoc.getState().doc
})

describe('the label of a connector after "Monospace font" was run on it', () => {
  it('on the stage: the drawing, saved and read again, is the drawing of a file that says the font on that connector, key for key', () => {
    expect(savedAndRead(after)).toStrictEqual(savedAndRead(wharf(true)))
    expect(serializeDocument(savedAndRead(after))).toBe(serializeDocument(savedAndRead(wharf(true))))
  })

  it('in a saved SVG: the group of that label holds its words in the monospace family and the group of the other label does not', () => {
    const { svg } = renderSvg(after)
    expect(IDS.map((id) => inTheFamily(svg, id))).toEqual([[], [WORDS]])
  })

  it('in a PDF: the flat drawing says the font on that label and on no other; the picture is the row of src/export/pdf.monoWords.test.ts for a connector that alone says the font', () => {
    expect(IDS.map((id) => labelOf(after, id).font)).toEqual([undefined, 'mono'])
  })

  it('in a deck: the text box of that label alone names the monospace face of a deck', async () => {
    const labels = (await slideObjects(after)).filter(({ name }) => name.startsWith('Label: '))
    expect(labels.map(({ xml }) => xml.includes(`typeface="${MONO_DECK_FACE}"`))).toEqual([false, true])
  })
})

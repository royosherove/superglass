// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FREEHAND_NAMES, freehandSet } from '../freehand/on'
import { penWords } from '../freehand/penWords'
import { settledInto } from '../geometry/testing/sankeys'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { loadSample } from '../samples'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { barPenIds } from '../scene/sankey/barPen'
import { barWords } from '../scene/sankey/labelPlace'
import { buildFlatDiagram } from './flat/build'
import type { FlatBarWords } from './flat/types'
import { buildPptx } from './pptx'
import { renderFlatSvg, renderSvg } from './svg'
import { slideObjects } from './testing/filesRead'
import { writtenPdf } from './testing/pdfDrawn'
import { textsOf } from './testing/pdfWords'
import { EXACT_SET, underSet } from './testing/penFiles'
import { curvesOf } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/* The words beside the bars of a Sankey in saved files: by the pen where the stage writes them so. */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

const BY_HAND = freehandSet() as string

/** The budget as it lies under the set by hand, with a name of a bar that the pen does not write. */
function budgetByHand(): ArchDocument {
  const doc = underSet(settledInto(budget()), BY_HAND)
  doc.nodes.Food = { ...doc.nodes.Food, label: `Food ${String.fromCharCode(1488)}` }
  return doc
}

/** An example with a Sankey on three layers. */
const onThreeLayers = (set: string): ArchDocument => underSet(loadSample('agent-run-tokens') as ArchDocument, set)

const besideIn = (doc: ArchDocument): FlatBarWords[] => buildFlatDiagram(doc, { bands: true }).layers.flatMap((layer) => layer.barWords ?? [])
const groupsOf = (svg: string): Map<ID, Element> => new Map([...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g[data-words-for]')].map((group) => [group.getAttribute('data-words-for') as ID, group]))

/** With every name printed. */
async function printed<T>(made: () => T | Promise<T>): Promise<T> {
  penPart.taken = false
  try {
    return await made()
  } finally {
    penPart.taken = true
  }
}

beforeEach(() => {
  penPart.taken = true
})

describe('the words beside the bars of a Sankey in saved files', () => {
  it('say the pen for the bars whose words the stage writes by it, with the same strokes, and lie where they lay', async () => {
    const doc = budgetByHand()
    const beside = besideIn(doc)
    const stage = new Map(barWords(doc, 'sk1').map((words) => [words.id, words]))
    expect(beside.length).toBe(9)
    const plan = { passes: 2, every: true, hatch: true } as const
    for (const { barId, lines } of beside) expect(lines.map((line) => line.penSeed ?? null), barId).toEqual(barPenIds(plan, 0, stage.get(barId)!)?.map((id) => `${id}|name`) ?? lines.map(() => null))
    expect(beside.find(({ barId }) => barId === 'Food')?.lines.map((line) => line.penSeed)).toEqual([undefined, undefined])
    const bare = beside.map((words) => ({ ...words, lines: words.lines.map((line) => ({ ...line, penSeed: undefined })) }))
    // A field of nothing is no field: every other field of each line is that of the printed words.
    expect(bare).toEqual(await printed(() => besideIn(doc)))
  })

  it('are one path a line in an SVG, named by the words, and no text; the words that stay printed are text', () => {
    const doc = budgetByHand()
    const groups = groupsOf(renderSvg(doc).svg)
    for (const { barId, lines } of besideIn(doc)) {
      const group = groups.get(barId)!
      const byPen = barId !== 'Food'
      expect([...group.querySelectorAll('title')].map((title) => title.textContent)).toEqual(byPen ? lines.map((line) => line.text) : [])
      expect(group.querySelectorAll('text').length).toBe(byPen ? 0 : lines.length)
      const laid = lines.map((line) => penWords([line.text], line.fontSize, line.bold ? 'bold' : 'regular', line.penSeed ?? '', bundledAdvance)?.[0].cubics.length ?? 0)
      expect([...group.querySelectorAll('path')].map((path) => curvesOf(path.getAttribute('d') ?? ''))).toEqual(byPen ? laid.map((numbers) => numbers / 8) : [])
    }
  })

  it('of one bar are both printed where the file has room for the first of them alone', () => {
    const flat = buildFlatDiagram(budgetByHand(), { bands: true })
    const words = flat.layers.flatMap((layer) => layer.barWords ?? [])
    const first = words[0]
    expect(first.lines).toHaveLength(2)
    const cubics = penWords([first.lines[0].text], first.lines[0].fontSize, 'bold', 'any', bundledAdvance)![0].cubics.length / 8
    const alone = { ...flat, layers: [{ ...flat.layers[0], shapes: [], connectors: [], bands: [], barWords: [first] }] }
    const pathsWith = (left: number): number[] => {
      const group = groupsOf(renderFlatSvg(alone, { penRoom: { left } }).svg).get(first.barId)!
      return [group.querySelectorAll('path').length, group.querySelectorAll('text').length]
    }
    expect(pathsWith(cubics + 1)).toEqual([0, 2])
    expect(pathsWith(FREEHAND_NAMES)).toEqual([2, 0])
  })

  it('are found in a PDF: each line stands in the file once more as a text that is not painted', async () => {
    const doc = budgetByHand()
    const texts = textsOf(await writtenPdf(doc))
    for (const { barId, lines } of besideIn(doc)) {
      if (barId === 'Food') continue
      for (const { text } of lines) expect(texts.filter((written) => written.words === text && !written.painted).length, text).toBe(besideIn(doc).flatMap((words) => words.lines).filter((line) => line.text === text && line.penSeed !== undefined).length)
    }
  })

  it('stay text in a PowerPoint deck, as names do', async () => {
    const doc = budgetByHand()
    expect(await slideObjects(doc)).toEqual(await printed(() => slideObjects(doc)))
    expect((await buildPptx(doc)).size).toBeGreaterThan(0)
  })

  it('under a set of exact lines are to the letter what they were: a Sankey on three layers in an SVG, a PDF and a deck', async () => {
    const doc = onThreeLayers(EXACT_SET)
    expect(doc.layers.length).toBe(3)
    expect(besideIn(doc).flatMap((words) => words.lines).filter((line) => line.penSeed !== undefined)).toEqual([])
    expect(besideIn(onThreeLayers(BY_HAND)).flatMap((words) => words.lines).filter((line) => line.penSeed !== undefined).length).toBeGreaterThan(5)
    expect(renderSvg(doc).svg).toBe(await printed(() => renderSvg(doc).svg))
    expect(textsOf(await writtenPdf(doc))).toEqual(await printed(async () => textsOf(await writtenPdf(doc))))
    expect(await slideObjects(doc)).toEqual(await printed(() => slideObjects(doc)))
  })
})

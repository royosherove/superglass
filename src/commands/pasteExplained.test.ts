// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { newSubDiagram, subDiagramsOf } from '../model/diagrams'
import { explanationOf, shownBy } from '../model/explanation'
import type { ArchDocument, Explanation, ExplanationBlock } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, duplicateSelection, pasteFromMenu, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/*
 * What an explanation does at a copy, a cut and a paste (the brief's rule 6): it travels with the items that
 * show it and with the diagrams inside them, since an explanation goes with the last item that shows it, and it
 * enters a drawing in the very step that brings an item that shows it.
 */

const words = (text: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text }] }]
const WHY: Explanation = { id: 'x_why', blocks: [{ block: 'text', runs: [{ text: 'Never', strong: true }, { text: ' merges.' }] }] }
const INNER: Explanation = { id: 'x_inner', blocks: words('Runs every test.') }

/**
 * A drawing of three shapes: `plan` and `ci` joined by `pc`, and `ann`. `plan` and the connector show WHY; `ci`
 * holds the diagram "Inside CI", whose shape `build` and connector `bt` show INNER.
 */
function source(): ArchDocument {
  const document = createDocument('Source')
  const layerId = document.layers[0].id
  const inside = newSubDiagram('Inside CI', 'g_ci')
  inside.nodes.build = { ...createNode({ id: 'build', layerId: inside.layers[0].id, label: 'Build' }), explainedBy: INNER.id }
  inside.nodes.test = createNode({ id: 'test', layerId: inside.layers[0].id, x: 240, label: 'Test' })
  inside.edges.bt = { ...createEdge({ id: 'bt', source: 'build', target: 'test' }), explainedBy: INNER.id }
  document.diagrams = { g_ci: inside }
  document.nodes.plan = { ...createNode({ id: 'plan', layerId, label: 'Plan' }), explainedBy: WHY.id }
  document.nodes.ci = { ...createNode({ id: 'ci', layerId, x: 240, label: 'CI' }), explodesTo: 'g_ci' }
  document.nodes.ann = createNode({ id: 'ann', layerId, x: 480, label: 'Ann' })
  document.edges.pc = { ...createEdge({ id: 'pc', source: 'plan', target: 'ci' }), explainedBy: WHY.id }
  document.explanations = { [WHY.id]: WHY, [INNER.id]: INNER }
  return document
}

const shapeNamed = (label: string) => Object.values(doc().nodes).filter((node) => node.label === label)
/** What a shape of the drawing shows, in words; undefined where it shows none. */
const shownOn = (label: string) => shapeNamed(label).map((node) => explanationOf(doc(), node.explainedBy)?.blocks)
/** The file the drawing is written as opens again with nothing to repair. */
const opensClean = () => expect(parseDocument(serializeDocument(doc())).warnings).toEqual([])

beforeEach(() => {
  resetApp(source())
})

describe('an explanation at a cut and a paste (rule 6)', () => {
  it('cut then paste in the same drawing keeps the words', () => {
    select(['plan', 'ci'])
    const text = cutSelection()!
    // The last items that showed WHY are gone, and it went with them.
    expect(explanationOf(doc(), WHY.id)).toBeUndefined()

    expect(pasteText(text)).toBe(true)

    expect(shownOn('Plan')).toEqual([WHY.blocks])
    expect(Object.values(doc().edges).map((edge) => explanationOf(doc(), edge.explainedBy)?.blocks)).toEqual([WHY.blocks])
    expect(explanationOf(doc(), WHY.id)).toEqual(WHY)
    opensClean()
  })

  it('a shape inside a pasted diagram keeps its words', () => {
    select(['ci'])
    const text = copySelection()!
    resetApp(createDocument('Target'))

    expect(pasteText(text)).toBe(true)

    const inside = subDiagramsOf(doc()).g_ci
    expect(inside.nodes.build.explainedBy).toBe(INNER.id)
    expect(inside.edges.bt.explainedBy).toBe(INNER.id)
    expect(explanationOf(doc(), INNER.id)).toEqual(INNER)
    // What the pasted shape itself does not show did not come.
    expect(explanationOf(doc(), WHY.id)).toBeUndefined()
    opensClean()
  })

  it('paste into another drawing brings the explanation', () => {
    select(['plan', 'ci'])
    const text = copySelection()!
    resetApp(createDocument('Target'))

    expect(pasteText(text)).toBe(true)

    expect(shownOn('Plan')).toEqual([WHY.blocks])
    expect(shownBy(doc(), WHY.id).map((item) => item.type).sort()).toEqual(['connector', 'shape'])
    opensClean()
  })

  it('the same id with other words gets a new id', () => {
    select(['plan', 'ci'])
    const text = copySelection()!
    const target = source()
    target.explanations = { [WHY.id]: { id: WHY.id, blocks: words('Other words.') }, [INNER.id]: { id: INNER.id, blocks: words('Other inner words.') } }
    // The target's own diagram "Inside CI" goes, so that the pasted shape brings its own.
    delete target.nodes.ci
    delete target.edges.pc
    delete target.diagrams
    resetApp(target)

    expect(pasteText(text)).toBe(true)

    // The shape that was there reads as before; the pasted one shows what it showed where it was copied.
    expect(shownOn('Plan')).toEqual([words('Other words.'), WHY.blocks])
    const pasted = shapeNamed('Plan')[1]
    expect(pasted.explainedBy).not.toBe(WHY.id)
    expect(Object.values(doc().edges)[0].explainedBy).toBe(pasted.explainedBy)
    // Re-pointed inside the carried diagram too: it arrives under a new id as well, since nothing else shows the target's.
    const inside = subDiagramsOf(doc()).g_ci
    expect(inside.nodes.build.explainedBy).not.toBe(INNER.id)
    expect(inside.edges.bt.explainedBy).toBe(inside.nodes.build.explainedBy)
    expect(explanationOf(doc(), inside.nodes.build.explainedBy)?.blocks).toEqual(INNER.blocks)
    opensClean()
  })

  it('copy and paste in one drawing shares one, as Duplicate does', () => {
    select(['plan'])
    const text = copySelection()!

    expect(pasteText(text)).toBe(true)
    select(['ann'])
    useDoc.getState().explain(['ann'], [], WHY.id)
    select(['ann'])
    expect(duplicateSelection()).toBe(true)

    expect(shapeNamed('Plan').map((node) => node.explainedBy)).toEqual([WHY.id, WHY.id])
    expect(shapeNamed('Ann').map((node) => node.explainedBy)).toEqual([WHY.id, WHY.id])
    expect(Object.keys(doc().explanations ?? {}).sort()).toEqual([INNER.id, WHY.id])
    expect(shownBy(doc(), WHY.id)).toHaveLength(5)
  })

  it('pasted into a diagram inside a shape, a shape cut from the diagram above keeps its words; and they stay when that diagram is closed', () => {
    select(['plan'])
    const text = cutSelection()!
    expect(useDoc.getState().enterDiagram('ci')).toBe(true)

    expect(pasteText(text)).toBe(true)

    expect(shownOn('Plan')).toEqual([WHY.blocks])
    useDoc.getState().exitDiagram()
    expect(Object.values(subDiagramsOf(doc()).g_ci.nodes).map((node) => explanationOf(doc(), node.explainedBy)?.blocks)).toContainEqual(WHY.blocks)
    opensClean()
  })

  it('a shape cut inside an open diagram and pasted in the diagram above keeps its words', () => {
    useDoc.getState().enterDiagram('ci')
    select(['build'])
    const text = cutSelection()!
    useDoc.getState().exitDiagram()
    // The connector inside went with its shape, and nothing shows INNER any more.
    expect(explanationOf(doc(), INNER.id)).toBeUndefined()

    expect(pasteText(text)).toBe(true)

    expect(shownOn('Build')).toEqual([INNER.blocks])
    opensClean()
  })

  it('a paste is one undo step: the shapes and the words they brought go together and come back together', () => {
    select(['plan', 'ci'])
    const text = copySelection()!
    resetApp(createDocument('Target'))
    pasteText(text)

    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(doc().explanations).toBeUndefined()

    useDoc.getState().redo()
    expect(shownOn('Plan')).toEqual([WHY.blocks])
    expect(explanationOf(doc(), INNER.id)).toEqual(INNER)
  })

  it('a cut from a menu, pasted from the copy the app holds, keeps the words too', async () => {
    select(['plan', 'ci'])
    cutSelection()
    expect(explanationOf(doc(), WHY.id)).toBeUndefined()

    await pasteFromMenu()

    expect(shownOn('Plan')).toEqual([WHY.blocks])
    opensClean()
  })
})

describe('what the clipboard’s text may say of an explanation', () => {
  const copied = () => {
    select(['plan', 'ci'])
    return JSON.parse(copySelection()!)
  }

  it('carries what the copied items show and what the shapes of their diagrams show, and nothing else', () => {
    const fragment = buildFragment(doc(), ['plan', 'ci'], doc().layers[0].id)!
    expect(Object.keys(fragment.explanations ?? {}).sort()).toEqual([INNER.id, WHY.id])
    expect(Object.keys(buildFragment(doc(), ['ann'], doc().layers[0].id)!.explanations ?? {})).toEqual([])
    expect(serializeFragment(buildFragment(doc(), ['ann'], doc().layers[0].id)!)).not.toContain('explanations')
  })

  it('is read by the one reader of explanations: a link that is no web address stays words, and what cannot be shown is no explanation', () => {
    const raw = copied()
    raw.explanations[WHY.id] = { id: WHY.id, blocks: [{ block: 'text', runs: [{ text: 'click me', link: 'javascript:alert(1)' }] }, { block: 'html', html: '<img onerror=alert(1)>' }] }
    raw.explanations[INNER.id] = { id: INNER.id, blocks: [] }

    const fragment = parseFragment(JSON.stringify(raw))!

    expect(fragment.explanations).toEqual({ [WHY.id]: { id: WHY.id, blocks: words('click me') } })
    expect(fragment.nodes.find((node) => node.id === 'plan')?.explainedBy).toBe(WHY.id)
    expect(fragment.diagrams?.g_ci.nodes.build.explainedBy).toBeUndefined()
  })

  it('a paste that leaves part of an explanation out says how many did not come along whole', () => {
    const raw = copied()
    raw.explanations[WHY.id] = { id: WHY.id, blocks: [...WHY.blocks, { block: 'picture', src: 'https://a.example/a.png' }] }
    raw.explanations[INNER.id] = { id: INNER.id, blocks: [{ block: 'html', html: '<b>all of it unknown</b>' }] }
    resetApp(createDocument('Target'))

    expect(pasteText(JSON.stringify(raw))).toBe(true)

    expect(shownOn('Plan')).toEqual([WHY.blocks])
    expect(toasts().at(-1)).toMatch(/ 2 explanations did not come along whole\.$/)
    opensClean()
  })

  it('a paste of what this app copied says nothing about explanations: they come along whole', () => {
    select(['plan', 'ci'])
    const text = copySelection()!
    resetApp(createDocument('Target'))

    expect(pasteText(text)).toBe(true)

    expect(parseFragment(text)?.explanationsNotWhole).toBeUndefined()
    expect(toasts().join(' ')).not.toContain('explanation')
  })

  it('takes a name that finds no explanation off its item: nothing is pasted that names what is not there', () => {
    const raw = copied()
    delete raw.explanations
    resetApp(createDocument('Target'))

    expect(pasteText(JSON.stringify(raw))).toBe(true)

    expect(shownOn('Plan')).toEqual([undefined])
    expect(shapeNamed('Plan')[0].explainedBy).toBeUndefined()
    expect(subDiagramsOf(doc()).g_ci.nodes.build.explainedBy).toBeUndefined()
    opensClean()
  })

  it.each(['__proto__', 'constructor', 42, { id: 'x_why' }])('a name that is %j is no name', (name) => {
    const raw = copied()
    raw.nodes[0].explainedBy = name
    resetApp(createDocument('Target'))

    expect(pasteText(JSON.stringify(raw))).toBe(true)

    expect(shapeNamed('Plan')[0].explainedBy).toBeUndefined()
    opensClean()
  })
})

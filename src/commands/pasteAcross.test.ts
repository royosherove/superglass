// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram, subDiagramsOf } from '../model/diagrams'
import { marksRead } from '../model/formatMarks'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, isDocumentText, pasteText } from './clipboard'
import { doc, edge, node, resetApp, select, toasts, ui } from './defs/testkit'
import { buildFragment, parseFragment, planPaste, serializeFragment } from './fragment'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A diagram on three layers. `ci` on the middle layer explodes into "Inside CI", in which `build` explodes into
 * "Inside build": a diagram inside a diagram.
 *
 *   people    [ann]
 *   workflow  [plan] ──▶ [ci ▣]
 *   agents    [bot]
 */
function source(): ArchDocument {
  const document = createDocument('Source')
  document.layers = [createLayer('Agents', 0, 'agents'), createLayer('Workflow', 1, 'workflow'), createLayer('People', 2, 'people')]
  document.layers[0].color = '#e0669b'
  document.groundLayerId = 'workflow'
  const inner = newSubDiagram('Inside build', 'g_build')
  inner.nodes.step = createNode({ id: 'step', layerId: inner.layers[0].id, label: 'Step' })
  const outer = newSubDiagram('Inside CI', 'g_ci')
  outer.nodes.build = { ...createNode({ id: 'build', layerId: outer.layers[0].id, label: 'Build' }), explodesTo: 'g_build' }
  outer.nodes.test = createNode({ id: 'test', layerId: outer.layers[0].id, x: 240, label: 'Test' })
  outer.edges.bt = createEdge({ id: 'bt', source: 'build', target: 'test' })
  document.diagrams = { g_ci: outer, g_build: inner }
  for (const shape of [
    createNode({ id: 'bot', layerId: 'agents', label: 'Bot' }),
    createNode({ id: 'plan', layerId: 'workflow', label: 'Plan' }),
    { ...createNode({ id: 'ci', layerId: 'workflow', x: 240, label: 'CI' }), explodesTo: 'g_ci' },
    createNode({ id: 'ann', layerId: 'people', label: 'Ann' }),
  ]) {
    document.nodes[shape.id] = shape
  }
  document.edges.pc = createEdge({ id: 'pc', source: 'plan', target: 'ci' })
  return document
}

/** Copies everything in the source document, or in this one made from it, with its middle layer active, and returns the clipboard text. */
function copyAll(from: ArchDocument = source()): string {
  resetApp(from)
  ui().setActiveLayer('workflow')
  select(['bot', 'plan', 'ci', 'ann'])
  return copySelection()!
}

const layerOf = (label: string) => {
  const shape = Object.values(doc().nodes).find((n) => n.label === label)
  return doc().layers.find((l) => l.id === shape?.layerId)
}

beforeEach(() => {
  resetApp()
})

describe('what a copy carries (files-7)', () => {
  it('names and colours of the layers the shapes came from, and the diagrams inside them all the way down', () => {
    const fragment = parseFragment(copyAll())!
    expect(fragment.layerOffsets).toEqual({ agents: -1, workflow: 0, people: 1 })
    expect(fragment.layerLooks).toMatchObject({ agents: { name: 'Agents', color: '#e0669b' }, people: { name: 'People' } })
    expect(Object.keys(fragment.diagrams ?? {}).sort()).toEqual(['g_build', 'g_ci'])
    expect(fragment.diagrams?.g_ci.nodes.build.explodesTo).toBe('g_build')
    expect(Object.keys(fragment.diagrams?.g_ci.edges ?? {})).toEqual(['bt'])
  })

  it('only the diagrams the copied shapes open', () => {
    resetApp(source())
    const fragment = buildFragment(doc(), ['plan', 'bot'], 'workflow')!
    expect(fragment.diagrams).toBeUndefined()
    expect(serializeFragment(fragment)).not.toContain('g_ci')
  })

  it('reads the diagrams back through the reader of whole documents, dropping what is not a diagram', () => {
    const raw = JSON.parse(copyAll())
    raw.diagrams.g_ci.nodes.build.position = 'nowhere'
    raw.diagrams.junk = { hello: 'there' }
    raw.diagrams.g_build = 42
    const fragment = parseFragment(JSON.stringify(raw))!
    // The damaged shape was repaired or dropped, the diagram itself is still a diagram; the others are gone.
    expect(Object.keys(fragment.diagrams ?? {})).toEqual(['g_ci'])
    expect(fragment.diagrams?.g_ci.layers.length).toBeGreaterThan(0)
  })
})

describe('pasting into another document (files-7)', () => {
  it('adds the layers the piece needs, named and coloured as they were, and keeps every storey', () => {
    const text = copyAll()
    const target = createDocument('Target')
    resetApp(target)
    expect(doc().layers).toHaveLength(1)
    expect(pasteText(text)).toBe(true)
    expect(doc().layers.map((l) => l.name)).toEqual(['Agents', 'Layer 1', 'People'])
    expect(doc().layers[0].color).toBe('#e0669b')
    expect(layerOf('Bot')?.name).toBe('Agents')
    expect(layerOf('Plan')?.name).toBe('Layer 1')
    expect(layerOf('Ann')?.name).toBe('People')
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(Object.keys(doc().edges)).toHaveLength(1)
    expect(toasts().join(' ')).toMatch(/Added 2 layers to keep the pasted shapes on the storeys they were copied from\./)
  })

  it('brings the diagrams inside the shapes along, nested ones too, and says so', () => {
    const text = copyAll()
    resetApp(createDocument('Target'))
    pasteText(text)
    const pasted = Object.values(doc().nodes).find((n) => n.label === 'CI')!
    expect(pasted.explodesTo).toBe('g_ci')
    const diagrams = subDiagramsOf(doc())
    expect(Object.keys(diagrams).sort()).toEqual(['g_build', 'g_ci'])
    expect(diagrams.g_ci.name).toBe('Inside CI')
    expect(diagrams.g_ci.nodes.build.explodesTo).toBe('g_build')
    expect(toasts().join(' ')).toMatch(/1 shape brought the diagram inside it along\./)
  })

  it('is one undo step: layers, diagrams and shapes go together', () => {
    const text = copyAll()
    resetApp(createDocument('Target'))
    const steps = useDoc.getState().past.length
    pasteText(text)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(doc().layers).toHaveLength(1)
    expect(Object.keys(doc().nodes)).toHaveLength(0)
    expect(Object.keys(subDiagramsOf(doc()))).toEqual([])
  })

  it('adds nothing where the document already has room and the diagram: a paste back into its own document', () => {
    const text = copyAll()
    ui().clearSelection()
    pasteText(text)
    expect(doc().layers.map((l) => l.name)).toEqual(['Agents', 'Workflow', 'People'])
    expect(Object.keys(subDiagramsOf(doc())).sort()).toEqual(['g_build', 'g_ci'])
    expect(Object.values(doc().nodes).filter((n) => n.explodesTo === 'g_ci')).toHaveLength(2)
    expect(toasts()).toEqual([])
  })

  it('says when a diagram did not come along (a copy made before diagrams travelled)', () => {
    const raw = JSON.parse(copyAll())
    delete raw.diagrams
    resetApp(createDocument('Target'))
    pasteText(JSON.stringify(raw))
    expect(Object.values(doc().nodes).some((n) => n.explodesTo)).toBe(false)
    expect(toasts().join(' ')).toMatch(/The diagram inside 1 shape did not come along\./)
  })

  it('plans layers only as far as the piece reaches beyond the stack', () => {
    const fragment = parseFragment(copyAll())!
    const two = createDocument('Two')
    two.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
    expect(planPaste(fragment, two, 'low')).toMatchObject({ layersAbove: [], layersBelow: [{ name: 'Agents' }] })
    expect(planPaste(fragment, two, 'high')).toMatchObject({ layersAbove: [{ name: 'People' }], layersBelow: [] })
  })

  it('keeps the size that a connector says for its text, with no copy held by the app, and that of a connector of the diagram inside a pasted shape', () => {
    const from = source()
    from.edges.pc.style.fontSize = 40
    subDiagramsOf(from).g_ci.edges.bt.style.fontSize = 26
    const text = copyAll(from)
    // Another document forgets the copy that the app held: the text alone travels.
    resetApp(createDocument('Target'))
    expect(pasteText(text)).toBe(true)
    expect(Object.values(doc().edges).map((pasted) => pasted.style.fontSize)).toEqual([40])
    expect(subDiagramsOf(doc()).g_ci.edges.bt.style.fontSize).toBe(26)
  })

  it('a connector that says no size takes none along: its text follows the drawing it lands in', () => {
    const from = source()
    from.settings.connectorFontSize = 30
    const text = copyAll(from)
    const target = createDocument('Target')
    target.settings.connectorFontSize = 20
    resetApp(target)
    pasteText(text)
    const [pasted] = Object.values(doc().edges)
    expect(['fontSize' in pasted.style, connectorTextSize(pasted, doc().settings)]).toEqual([false, 20])
  })
})

describe('cut (code-11)', () => {
  it('removes what it copied: a selected connector that cannot travel stays in the diagram', () => {
    select(['a'], ['bc'])
    const text = cutSelection()!
    expect(node('a')).toBeUndefined()
    // It ran between two shapes that stayed, so it was not copied, and is not deleted either.
    expect(edge('bc')).toBeDefined()
    // The connector that hung on the cut shape went with it, as when a shape is deleted.
    expect(edge('ab')).toBeUndefined()
    pasteText(text)
    expect(Object.values(doc().nodes).some((n) => n.label === 'Client')).toBe(true)
  })

  it('takes the connectors between the cut shapes with them, and brings them back', () => {
    select(['a', 'b'], ['ab'])
    const text = cutSelection()!
    expect(edge('ab')).toBeUndefined()
    pasteText(text)
    expect(ui().selection.edgeIds).toHaveLength(1)
  })
})

describe('text that is not shapes (files-15)', () => {
  it('opens a whole diagram instead of pasting its JSON as a text shape', async () => {
    const persistence = await import('../persistence')
    const json = JSON.stringify(source())
    expect(isDocumentText(json)).toBe(true)
    expect(isDocumentText('{"format":"something else","note":"arch3d"}')).toBe(false)
    expect(isDocumentText('plain words about arch3d')).toBe(false)
    const before = Object.keys(doc().nodes).length
    expect(pasteText(json)).toBe(true)
    expect(persistence.openFromText).toHaveBeenCalledWith(json)
    expect(Object.keys(doc().nodes)).toHaveLength(before)
  })

  it('takes a pasted text of either mark for a whole diagram, and a text that only holds the word for none', () => {
    for (const mark of marksRead('drawing')) {
      expect(isDocumentText(JSON.stringify({ ...source(), format: mark }))).toBe(true)
      expect(isDocumentText(`{"format":"something else","note":"${mark}"}`)).toBe(false)
      expect(isDocumentText(`{"format":"${mark.toUpperCase()}","note":"${mark}"}`)).toBe(false)
      expect(isDocumentText(`plain words about ${mark}`)).toBe(false)
    }
  })

  it('says so when long text is cut short', () => {
    pasteText('word '.repeat(2000))
    const pasted = node(ui().selection.nodeIds[0])
    expect(pasted.label.length).toBeLessThanOrEqual(4000)
    expect(toasts().at(-1)).toMatch(/^Pasted the first 4,000 characters of the text\. The rest, [\d,]+ more, was left out\.$/)
  })

  it('pastes short text without a word', () => {
    pasteText('Hello')
    expect(node(ui().selection.nodeIds[0]).label).toBe('Hello')
    expect(toasts()).toEqual([])
  })
})

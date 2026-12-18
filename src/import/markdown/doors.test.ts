// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tell, TELL_BYTES, toldByNameAmong } from '../../drop/tell'
import type { Lists, Told } from '../../drop/tell'
import { typeOfBytes } from '../../files/kinds'
import { readable, readableEntry } from '../../fromFile/readable'
import { createDocument } from '../../model/defaults'
import { barGoes, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { planDrop, withFileShapes } from '../../scene/overlay/dropFiles'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { endsAsListed, endsSaid, namesSaid, notMadeSays, opensAPath, readsSaid, roadOf } from '../door'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { flowchart, link, node } from '../mermaid/testing/text'
import { NEVER_READ } from '../neverRead'
import { markdown } from './format'
import { sample } from './testing/sample'
import { bytesOf, fenced, page } from './testing/text'

/*
 * A Markdown file at the doors: what the one teller says of it, what the drop and File, Open diagram do with it,
 * and that a door which is handed a path does not read it. The lists are the app's with Markdown's row among
 * them, also before its line is laid; `WITHOUT` is the app without the row, which is what a person had before.
 */

const OTHERS: readonly ImportFormat[] = FORMATS.filter((row: ImportFormat) => row.word !== markdown.word)
const WITHOUT: Lists = { formats: OTHERS, neverRead: NEVER_READ }
const AMONG: Lists = { formats: [...OTHERS, markdown], neverRead: NEVER_READ }

const FLOW = flowchart([link(node('A', 'Intake'), node('B', 'Review'))])
const SEQUENCE = 'sequenceDiagram\n  Alice->>Bob: Hello\n'
/** A Markdown file with one block that opens; one with three of which the second opens; one with none. */
const PLAN = page(fenced('mermaid', FLOW))
const THREE = page(fenced('mermaid', SEQUENCE), fenced('mermaid', FLOW), fenced('mermaid', FLOW))
const NOTES = '# Notes\n\nCall back on Monday.\n'

const told = (text: string, name: string, lists: Lists = AMONG): string => {
  const bytes = bytesOf(text)
  return tell(bytes.subarray(0, TELL_BYTES), bytes.length, name, lists)
}

describe('the one teller, with Markdown among the formats', () => {
  it.each(['README.md', 'NOTES.MD', 'plan.markdown', 'Plan.Markdown', 'a.b.md'])('tells a text by the ending of its name: "%s"', (name) => {
    expect(told(PLAN, name)).toBe('markdown')
    expect(told(NOTES, name)).toBe('markdown')
    expect(toldByNameAmong(name, AMONG)).toBe('markdown')
  })

  it.each(['README', 'notes.txt', 'md', 'plan.md.txt', 'plan.mdx', ''])('tells nothing new of a text under the name "%s"', (name) => {
    expect(told(PLAN, name)).toBe(told(PLAN, name, WITHOUT))
    expect(told(PLAN, name)).not.toBe('markdown')
    expect(toldByNameAmong(name, AMONG)).toBe(toldByNameAmong(name, WITHOUT))
  })

  it.each([
    ['a Mermaid file', FLOW],
    ['a Superglass diagram', JSON.stringify(createDocument('Plan'))],
    ['a draw.io file', '<mxfile><diagram name="Page-1"></diagram></mxfile>'],
    ['a picture in SVG', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
  ])('%s that is named as a Markdown file is what its first bytes say', (_what, text) => {
    expect(told(text, 'plan.md')).toBe(told(text, 'plan.md', WITHOUT))
    expect(told(text, 'plan.md')).not.toBe('markdown')
  })

  it('tells no bytes that are no text by the ending, and no empty file', () => {
    const zeros = new Uint8Array(64)
    expect(tell(zeros, zeros.length, 'plan.md', AMONG)).toBe(tell(zeros, zeros.length, 'plan.md', WITHOUT))
    expect(tell(new Uint8Array(0), 0, 'plan.md', AMONG)).toBe('empty')
  })

  it('says of a file that is held over the drawing that it may open, by the type of Markdown alone', () => {
    expect(['text/markdown', 'text/plain', '', 'text/x-markdown'].map((type) => markdown.heldAs(type))).toEqual([true, false, false, false])
  })
})

describe('a Markdown file that is kept as a file', () => {
  it('can be handed to an agent as before: it is plain text', () => {
    const type = typeOfBytes(sample.bytes)
    expect(readable(type, 'markdown' as Told, AMONG)).toBe('offer')
    for (const name of ['README.md', 'notes.markdown']) {
      expect(readableEntry({ name, type, bytes: sample.bytes.length }, AMONG)).toBe('offer')
      expect(readableEntry({ name, type, bytes: sample.bytes.length }, WITHOUT)).toBe('offer')
    }
  })
})

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)
const onStage = () => {
  const { doc } = useDoc.getState()
  return { name: doc.name, labels: Object.values(doc.nodes).map((one) => one.label), connectors: Object.keys(doc.edges).length }
}
const carried = (name: string, text: string): File => new File([text], name, { type: '' })
const OPENED = (name: string): string => `Opened “${name}” as a new diagram, laid out by Superglass in its own colours. The Markdown file stays as it is.`

let before: string

function fresh(): void {
  const doc = createDocument('Test')
  before = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
}

beforeEach(() => {
  barGoes()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  fresh()
})

/** What a drop leaves: the diagram on the stage where a new one opened, the files that were kept, and what was said. */
async function dropped(files: File[], lists: Lists) {
  fresh()
  await takeChosenFiles(files, lists)
  return { opened: useDoc.getState().doc.id !== before, kept: kept(), said: said() }
}

describe('a Markdown file that is let go on the drawing', () => {
  it.each(['README.md', 'plan.markdown'])('opens the diagram of its block as a new diagram where it came alone, under the name "%s", and says so', async (name) => {
    expect(await dropped([carried(name, PLAN)], AMONG)).toEqual({ opened: true, kept: [], said: [OPENED(name)] })
    expect(onStage()).toEqual({ name: name.replace(/\.[a-z]+$/, ''), labels: ['Intake', 'Review'], connectors: 1 })
  })

  it('says which block it opened where the first does not open', async () => {
    expect((await dropped([carried('README.md', THREE)], AMONG)).said).toEqual([
      'Opened diagram 2 of 3 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other 2 diagrams were not opened. The Markdown file stays as it is.',
    ])
  })

  it.each([
    ['no block', NOTES],
    ['a block that does not open', page(fenced('mermaid', SEQUENCE))],
    ['a block of a tag of no format', page(fenced('js', FLOW))],
  ])('is kept as the file it is where it came alone and holds %s, in the words of before, letter for letter', async (_what, text) => {
    const today = await dropped([carried('notes.md', text)], WITHOUT)
    expect(today).toMatchObject({ opened: false, kept: ['notes.md'] })
    expect(today.said).toHaveLength(1)
    expect(await dropped([carried('notes.md', text)], AMONG)).toEqual(today)
  })

  it('is kept as the file it is among other files, block or none, in the words of before, and the others are added', async () => {
    const files = () => [carried('notes.md', PLAN), carried('list.txt', 'One'), carried('more.md', THREE), carried('log.txt', 'Two')]
    const today = await dropped(files(), WITHOUT)
    expect(today).toMatchObject({ opened: false, kept: ['notes.md', 'list.txt', 'more.md', 'log.txt'] })
    expect(await dropped(files(), AMONG)).toEqual(today)
  })

  it('with a block and three pictures in one drop adds four files, and alone with Alt held it is kept unread', () => {
    const notes = { name: 'notes.md', type: '', size: 10 }
    const pictures = ['a.png', 'b.png', 'c.png'].map((name) => ({ name, type: 'image/png', size: 10 }))
    const files = [notes, ...pictures]
    const toldAs = new Map<(typeof files)[number], Told>([[notes, 'markdown' as Told], ...pictures.map((one) => [one, 'picture'] as const)])
    const four = planDrop(files, { told: toldAs, lists: AMONG, beside: files })
    expect(four.document).toBeNull()
    expect(withFileShapes(four, files).pictures.map(({ file, as }) => `${file.name} as ${as}`)).toEqual(['notes.md as file', 'a.png as image', 'b.png as image', 'c.png as image'])
    expect(planDrop([notes], { told: toldAs, lists: AMONG, beside: [notes] }).document).toBe(notes)
    const held = planDrop([notes], { flat: true, told: toldAs, lists: AMONG, beside: [notes] })
    expect(held.document).toBeNull()
    expect(withFileShapes(held, [notes]).pictures.map(({ file, as }) => `${file.name} as ${as}`)).toEqual(['notes.md as file'])
  })
})

describe('a Markdown file that is chosen in File, Open diagram', () => {
  const pick = (name: string, text: string): Promise<boolean> => showPicked({ file: carried(name, text), handle: null }, AMONG)

  it('opens the diagram of its block as a new diagram, and says so', async () => {
    expect(await pick('README.md', PLAN)).toBe(true)
    expect(onStage()).toEqual({ name: 'README', labels: ['Intake', 'Review'], connectors: 1 })
    expect(said()).toEqual([OPENED('README.md')])
  })

  it.each([
    ['no block', NOTES],
    ['a block that does not open', page(fenced('mermaid', SEQUENCE))],
  ])('says of a file that holds %s that it holds no diagram that opens, and the drawing stays', async (_what, text) => {
    expect(await pick('README.md', text)).toBe(false)
    expect(said()).toEqual(['“README.md” holds no diagram in a fenced block that Superglass opens, so nothing was opened.'])
    expect(useDoc.getState().doc.id).toBe(before)
  })
})

describe('a Markdown file at a door that is handed a path', () => {
  const bytes = bytesOf(PLAN)

  it.each(['README.md', 'plan.markdown', 'NOTES.MD'])('goes to no reader and names no row, whatever it holds: "%s"', (name) => {
    expect(roadOf(bytes, bytes.length, name, AMONG)).toEqual({ to: 'nowhere', named: undefined })
    expect(roadOf(bytes, bytes.length, name, AMONG)).toEqual(roadOf(bytes, bytes.length, name, WITHOUT))
    expect(endsAsListed(`/srv/docs/${name}`, AMONG)).toBe(false)
  })

  it('is no ending that a path may have: the endings that open a path are those of before', () => {
    expect(endsSaid(AMONG)).toBe(endsSaid(WITHOUT))
    expect(opensAPath(markdown)).toBe(false)
  })

  it('is refused in the sentence of before, letter for letter, and no sentence of such a door names Markdown', () => {
    const file = { name: 'README.md', bytes: bytes.length }
    const refused = notMadeSays({ to: 'nowhere' }, file, AMONG)
    expect(refused).toBe(notMadeSays({ to: 'nowhere' }, file, WITHOUT))
    expect(refused.startsWith('“README.md” is not a file that Superglass makes a diagram from, so nothing was made: Superglass reads draw.io files (.drawio, .dio), ')).toBe(true)
    expect([readsSaid(AMONG), namesSaid(AMONG)]).toEqual([readsSaid(WITHOUT), namesSaid(WITHOUT)])
    expect(`${readsSaid(AMONG)} ${namesSaid(AMONG)}`).not.toContain('Markdown')
  })
})

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { anchorsOf } from '../../scripts/name-guard.mjs'
import { GOES_WITH } from '../model/goesWith'
import { packFacts } from '../model/packFacts'
import type { PackFacts, ShapeFacts } from '../model/packFacts'
import { packPage, packsList, WRITES_THE_PAGES } from './packPage'

/**
 * The page of every pack of shapes, builtin/<pack>/README.md, and the list of the packs in builtin/README.md,
 * held to what the packs' own files say. Nobody writes a page by hand: a change of a shape's file or of a
 * pack's small file turns these rows red, and the one command `WRITES_THE_PAGES` writes every page anew.
 */
const old = (file: string): string =>
  `${file} no longer says what the packs' files say. Its words are the files' (superglass-pack.json, shapes/): change them there, then write every page anew with "${WRITES_THE_PAGES}" and read the difference before you commit it.`

const BUILTIN = resolve(import.meta.dirname, '../../builtin')
const README = resolve(BUILTIN, 'README.md')
const PACKS = packFacts()
const PAGES = PACKS.map((pack) => ({ file: `builtin/${pack.id}/README.md`, path: resolve(BUILTIN, pack.id, 'README.md'), text: packPage(pack) }))

/** The list of the packs stands between these two lines of builtin/README.md. */
const [START, END] = ['<!-- packs:start -->', '<!-- packs:end -->']

/** A page with `list` between its two marks; nothing for a page that does not have each mark once, in their order. */
function withList(page: string, list: string): string | undefined {
  const [before, rest, ...more] = page.split(START)
  const [, after, ...again] = rest?.split(END) ?? []
  return after === undefined || more.length + again.length > 0 ? undefined : `${before}${START}\n${list}\n${END}${after}`
}

/** Where each link of a text leads, as the text writes it. */
const linksOf = (text: string): string[] => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, to]) => to)

describe('the pages of the packs of shapes', () => {
  it('every pack of shapes holds the page that its own files make', async () => {
    for (const { file, path, text } of PAGES) await expect(text, old(file)).toMatchFileSnapshot(path)
  })

  it('builtin/README.md lists every pack of shapes between its two marks: its page, its folder, its count of shapes and its sentence', async () => {
    const made = withList(readFileSync(README, 'utf8'), packsList(PACKS))
    expect(made, `builtin/README.md holds the list of the packs between one line "${START}" and one line "${END}": put the two back.`).toBeDefined()
    await expect(made, old('builtin/README.md')).toMatchFileSnapshot(README)
  })

  it('no made line is over 160 characters or broken inside a span of code', () => {
    const lines = [...PAGES.map(({ text }) => text), packsList(PACKS)].flatMap((text) => text.split('\n'))
    expect(lines.filter((line) => line.length > 160 || line.split('`').length % 2 === 0)).toEqual([])
  })

  it('every link of a pack’s page and of builtin/README.md finds its file, and the heading that it names there', () => {
    const made = new Map(PAGES.map((page) => [page.path, page.text]))
    const textOf = (path: string): string | undefined => made.get(path) ?? (existsSync(path) ? readFileSync(path, 'utf8') : undefined)
    const lost = (from: string, to: string): boolean => {
      const [file, heading] = to.split('#')
      const text = textOf(file === '' ? from : resolve(dirname(from), file))
      return text === undefined || (heading !== undefined && !anchorsOf(text).includes(heading))
    }
    const read = [...PAGES, { file: 'builtin/README.md', path: README, text: readFileSync(README, 'utf8') }]
    expect(read.flatMap(({ file, path, text }) => linksOf(text).filter((to) => lost(path, to)).map((to) => `${file}: ${to}`))).toEqual([])
    expect(lost(README, 'c4/README.md#no-such-heading')).toBe(true)
  })

  it('builtin/README.md sends a reader who draws on: how a shape is added, how two are joined and how one is put inside a zone', () => {
    const links = linksOf(readFileSync(README, 'utf8'))
    expect(links).toEqual(expect.arrayContaining(['../docs/cli.md#drawing', '../docs/api.md#addshape', '../docs/api.md#connect', '../skills/superglass/SKILL.md#the-way-to-draw-a-diagram']))
  })

  it('every pack says what it is in a sentence of its own, not that it is a section of the Library', () => {
    const empty = PACKS.filter((pack) => pack.about === '' || pack.about.includes("Library's section")).map((pack) => pack.id)
    expect(empty, 'Say what the pack is in "about" of its superglass-pack.json: one true sentence of 120 characters at the most.').toEqual([])
  })

  it('no text of a pack or of a shape has a mark that a page would read as more than a letter', () => {
    const carried = PACKS.flatMap((pack) => [pack.name, pack.about, pack.use ?? '', pack.together ?? '', ...pack.shapes.flatMap((shape) => [shape.name, shape.label ?? '', shape.hint, ...shape.words])])
    expect(carried.filter((text) => /[<>[\]`*_|#\\]/.test(text))).toEqual([])
  })

  it('says "An agent here" of what goes with a shape: every row that stands beside a new shape is a row of what runs as an agent', () => {
    expect(GOES_WITH.filter((row) => row.first && !row.host.families.includes('Agents')).map((row) => row.id)).toEqual([])
  })
})

describe('what a page says of a pack, from the files that ship', () => {
  const pack = (id: string): PackFacts => PACKS.find((one) => one.id === id) as PackFacts
  const shape = (id: string): ShapeFacts => PACKS.flatMap((one) => one.shapes).find((one) => one.id === id) as ShapeFacts

  it('is one page for each folder of builtin/ that brings shapes, and none for an icon set', () => {
    expect(PACKS.map((one) => one.id)).toContain('c4')
    expect(PACKS.map((one) => one.id)).not.toContain('tiles')
    expect(PACKS.every((one) => one.shapes.length > 0)).toBe(true)
  })

  it('says a label only where it is not the name, that a shape starts work, and how work ends where it ends in two ways or more', () => {
    expect(shape('c4-person')).toMatchObject({ label: 'Person', starts: true, outcomes: [], outline: 'person', zone: false })
    expect(shape('evaluator')).toMatchObject({ starts: false, outcomes: ['passed', 'failed'] })
    expect(Object.keys(shape('evaluator'))).not.toContain('label')
  })

  it("leaves the words of the pack's name, of the shape's own name and of its label out of the words that a shape is also found by", () => {
    const words = pack('abstract').shapes.flatMap((one) => one.words)
    expect(words.length).toBeGreaterThan(0)
    expect(words.filter((word) => ['abstract', 'bindings'].includes(word))).toEqual([])
    expect(shape('c4-component').words).toEqual(['controller'])
    const said = (one: ShapeFacts): string[] => `${one.name} ${one.label ?? ''}`.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    expect(PACKS.flatMap((one) => one.shapes).filter((one) => one.words.some((word) => said(one).includes(word.toLowerCase()))).map((one) => one.id)).toEqual([])
    expect(shape('c4-person').words).toEqual(['user', 'actor', 'role', 'persona', 'customer'])
  })

  it('names the categories of a pack in the order of the Library, and the other packs that have shapes of them', () => {
    expect(pack('kiro').groups).toEqual(['Harnesses', 'Extensions'])
    expect(pack('kiro').alike.map((other) => other.id)).toEqual(['extensions', 'harnesses', 'strands'])
    expect(pack('agents').alike).toEqual([])
  })

  it('says what goes with an agent in a pack that has a shape that runs as one, and in no other', () => {
    const five = [
      { says: 'Memory', concept: 'long-term-memory', oneOfSeveral: false },
      { says: 'Sandbox', concept: 'sandbox', oneOfSeveral: false },
      { says: 'Trigger', concept: 'trigger', oneOfSeveral: true },
      { says: 'Model', concept: 'model', oneOfSeveral: false },
      { says: 'Tools', concept: 'mcp-server', oneOfSeveral: false },
    ]
    expect(pack('flow').goesWith).toEqual(five)
    expect(pack('harnesses').goesWith).toEqual(five)
    expect(pack('c4').goesWith).toEqual([])
  })

  it('says of the C4 model that its shapes look the same in every icon set: the plain ones are outlines, the zones are regions', () => {
    const c4 = pack('c4')
    expect(c4.shapes.filter((one) => one.zone).map((one) => one.id)).toEqual(['c4-boundary', 'c4-deployment-node'])
    expect(c4.shapes.every((one) => one.plain || one.zone)).toBe(true)
    expect(packPage(c4)).toContain(
      `- These ${c4.shapes.length} look the same in every [icon set](../README.md#an-icon-set): ${c4.shapes.length - 2} are plain outlines with their names, the 2 zones are regions.`,
    )
    expect(packPage(pack('abstract'))).not.toContain('icon set')
  })

  it('says once over the triggers that all but two are ellipses and all but the listener start work, and at no trigger that shares it', () => {
    const page = packPage(pack('triggers'))
    expect(page).toContain('\n## Shapes\n\nEvery shape here but Event stream and Listener has the same outline: ellipse. Every shape here but Listener starts work when a diagram runs.\n\n- **Trigger**')
    expect(page).not.toMatch(/Outline: ellipse|Starts work/)
    expect(page).toContain('  - Outline: pipe. Also found in the app by: cdc firehose sse.')
    expect(page).toContain('- **Manual run** (`manual-run`): A person starts it by hand.\n- **Handoff from an agent**')
  })
})

describe('a page, whatever pack it is of', () => {
  const planner: ShapeFacts = { id: 'planner', name: 'Planner', hint: 'Breaks a goal into steps', outline: 'cloud', zone: false, group: 'Agents', starts: true, outcomes: [], words: ['plan'], plain: false }
  const room: ShapeFacts = { id: 'hello-room', name: 'Hello room', hint: 'Where the planners work.', outline: 'zone', zone: true, group: 'Tools', label: 'Room', starts: false, outcomes: ['kept', 'dropped', 'parked'], words: [], plain: false }
  const hello: PackFacts = { id: 'hello', name: 'Hello pack', about: 'Two shapes to try a pack with.', shapes: [planner, room], groups: ['Agents', 'Tools'], goesWith: [], alike: [] }
  /** Planners that differ in their names alone, the first `count` of five. */
  const planners = (count: number): ShapeFacts[] => ['One', 'Two', 'Three', 'Four', 'Five'].slice(0, count).map((name) => ({ ...planner, id: name.toLowerCase(), name }))

  it('says the pack, where it is found and how a shape of it is added, then each shape and, as an item under it, what a new one is', () => {
    expect(packPage(hello)).toBe(`# Hello pack

Two shapes to try a pack with.

- Pack \`hello\`: 2 shapes, in the categories Agents (\`superglass catalogue --group Agents\`) and Tools (\`--group Tools\`).
- In the app: the Library, under Hello pack.
- By id: \`superglass add-shape <diagram> --concept planner\`, or [the operation](../../docs/api.md#operations) \`{ "op": "addShape", "concept": "planner" }\`.
- What can be set on one: \`superglass add-shape --help\` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Planner** (\`planner\`): Breaks a goal into steps.
  - Outline: cloud. Category: Agents. Starts work when a diagram runs. Also found in the app by: plan.
- **Hello room** (\`hello-room\`): Where the planners work.
  - Outline: zone, which holds other shapes. Category: Tools. Label: Room. Ends as kept, dropped or parked when a diagram runs.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then \`npx vitest run src/api/packPages.test.ts -u\` writes this page. -->
`)
  })

  it('says when to use the pack and how its shapes go together where its small file says them, between the sentence and the list', () => {
    const page = packPage({ ...hello, use: 'When a drawing needs a plan.', together: 'A planner works in a room.' })
    expect(page).toContain('\nTwo shapes to try a pack with.\n\n**When to use it.** When a drawing needs a plan.\n\n**How the shapes go together.** A planner works in a room.\n\n- Pack `hello`:')
    expect(packPage(hello)).not.toMatch(/When to use it|How the shapes go together/)
  })

  it('says the one category of a pack once, with the command that lists it and in the singular, and no category on a shape', () => {
    const page = packPage({ ...hello, shapes: [{ ...planner, group: 'Access and safety' }, { ...room, group: 'Access and safety' }], groups: ['Access and safety'], alike: [{ id: 'agents', name: 'Agents' }] })
    expect(page).toContain('- Pack `hello`: 2 shapes, all in the category Access and safety (`superglass catalogue --group "Access and safety"`).')
    expect(page).toContain('- Packs with shapes of the same category: [Agents](../agents/README.md).')
    expect(page).not.toContain('Category:')
  })

  it('names what goes with an agent by the id it is added as, and links the packs with shapes of the same categories', () => {
    const page = packPage({
      ...hello,
      goesWith: [
        { says: 'Memory', concept: 'long-term-memory', oneOfSeveral: false },
        { says: 'Trigger', concept: 'trigger', oneOfSeveral: true },
      ],
      alike: [{ id: 'agents', name: 'Agents' }],
    })
    expect(page).toContain('- An agent here usually goes with: Memory (`long-term-memory`), a trigger (`trigger`).\n- Packs with shapes of the same categories: [Agents](../agents/README.md).\n')
  })

  it('says of a pack of plain shapes with no zone that they are outlines in every icon set', () => {
    const page = packPage({ ...hello, shapes: planners(2).map((one) => ({ ...one, plain: true })), groups: ['Agents'] })
    expect(page).toContain('- In every [icon set](../README.md#an-icon-set) these 2 are plain outlines with their names.')
  })

  it('says once over the shapes what every shape shares, and at no shape then', () => {
    const page = packPage({ ...hello, shapes: planners(3), groups: ['Agents'] })
    expect(page).toContain('\n## Shapes\n\nEvery shape here has the same outline: cloud. Every shape here starts work when a diagram runs.\n\n- **One** (`one`): Breaks a goal into steps.\n  - Also found in the app by: plan.\n')
    expect(page).not.toMatch(/Outline:|Starts work/)
  })

  it('says it once where one or two shapes differ and three or more share it for each of those, names the one or two, and leaves them their own line', () => {
    const [one, two, three, four, five] = planners(5)
    const pipe = { ...five, outline: 'pipe', starts: false }
    const page = packPage({ ...hello, shapes: [one, two, three, four, pipe], groups: ['Agents'] })
    expect(page).toContain('\nEvery shape here but Five has the same outline: cloud. Every shape here but Five starts work when a diagram runs.\n')
    expect(page).toContain('- **Five** (`five`): Breaks a goal into steps.\n  - Outline: pipe. Also found in the app by: plan.\n')
    const half = packPage({ ...hello, shapes: [one, two, three, pipe, { ...pipe, id: 'six', name: 'Six' }], groups: ['Agents'] })
    expect(half).not.toContain('Every shape here')
    expect(half.match(/Outline: cloud\. Starts work when a diagram runs\./g)).toHaveLength(3)
    expect(packPage({ ...hello, shapes: planners(2), groups: ['Agents'] })).not.toContain('Every shape here')
  })

  it('says how work ends once where the shapes that share it end the same ways, and at a shape that ends otherwise', () => {
    const ends = planners(4).map((one) => ({ ...one, starts: false, outcomes: ['passed', 'failed'] }))
    const page = packPage({ ...hello, shapes: [...ends, { ...planner, starts: false, outcomes: ['kept', 'dropped'] }], groups: ['Agents'] })
    expect(page).toContain('Every shape here but Planner ends as passed or failed when a diagram runs.')
    expect(page).toContain('- **Planner** (`planner`): Breaks a goal into steps.\n  - Ends as kept or dropped when a diagram runs. Also found in the app by: plan.\n')
  })

  it('breaks a long line at a blank, behind two blanks, and never inside a span of code or a link', () => {
    const long = packPage({ ...hello, alike: Array.from({ length: 6 }, (_, nth) => ({ id: `pack-${nth}`, name: `A pack with a long name ${nth}` })) })
    const lines = long.split('\n').filter((line) => line.includes('A pack with a long name'))
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.slice(1).every((line) => line.startsWith('  ['))).toBe(true)
    expect(lines.every((line) => line.length <= 160 && line.trimEnd().endsWith(line.includes('name 5') ? '.' : ','))).toBe(true)
  })

  it('breaks the item under a shape behind four blanks', () => {
    const wordy = packPage({ ...hello, shapes: [{ ...planner, words: Array.from({ length: 30 }, (_, nth) => `word${nth}`) }], groups: ['Agents'] })
    const lines = wordy.split('\n').filter((line) => line.includes('word'))
    expect(lines.length).toBeGreaterThan(1)
    expect(lines[0].startsWith('  - Outline: cloud.')).toBe(true)
    expect(lines.slice(1).every((line) => line.startsWith('    word') && line.length <= 160)).toBe(true)
  })
})

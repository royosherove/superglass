import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { anchorsOf } from '../../scripts/name-guard.mjs'
import { defaultShapeTheme, isOfficialArt, packArtIds, packArtwork, packPictureId, registerPackPictures, themeArtId } from '../art/registry'
import { KEPT, picturesShownBy } from '../art/testing/setSizes'
import { wearsPictureOf } from '../art/wears'
import { CONCEPTS, createDocument } from '../model/defaults'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ConceptSpec } from '../model/defaults'
import { GOES_WITH } from '../model/goesWith'
import { OWN_PICTURE, packFacts, rowsPackFacts, setFacts, shapesShown } from '../model/packFacts'
import type { PackFacts, SetFacts, ShapeFacts } from '../model/packFacts'
import { factoryReport } from './factory'
import { applyOps } from './ops'
import { asText, packForTools, packPage, packsList, rowsPackPage, setForTools, setPage, STARTS_WORK, WRITES_THE_PAGES } from './packPage'

/**
 * The page of every pack of shapes and of every icon set, builtin/<folder>/README.md, and the list of them in
 * builtin/README.md, held to what the folders' own files say. Nobody writes a page by hand: a change of a
 * shape's file, of a small file or of a set's pictures turns these rows red, and the one command
 * `WRITES_THE_PAGES` writes every page anew.
 */
const old = (file: string): string =>
  `${file} no longer says what the packs' files say. Its words are the files' (superglass-pack.json, shapes/, iconSet/): change them there, then write every page anew with "${WRITES_THE_PAGES}" and read the difference before you commit it.`

const BUILTIN = resolve(import.meta.dirname, '../../builtin')
const README = resolve(BUILTIN, 'README.md')
const PACKS = packFacts()
const SETS = setFacts()
const pageOf = (id: string, text: string): { file: string; path: string; text: string } => ({ file: `builtin/${id}/README.md`, path: resolve(BUILTIN, id, 'README.md'), text })
const PAGES = PACKS.map((pack) => pageOf(pack.id, packPage(pack)))
const SET_PAGES = SETS.map((set) => pageOf(set.id, setPage(set)))
const ROWS_PAGES = rowsPackFacts().map((pack) => pageOf(pack.id, rowsPackPage(pack)))
const MADE = [...PAGES, ...SET_PAGES, ...ROWS_PAGES]

/** The list of the packs stands between these two lines of builtin/README.md. */
const [START, END] = ['<!-- packs:start -->', '<!-- packs:end -->']

/** A page with `list` between its two marks; nothing for a page that does not have each mark once, in their order. */
function withList(page: string, list: string): string | undefined {
  const [before, rest, ...more] = page.split(START)
  const [, after, ...again] = rest?.split(END) ?? []
  return after === undefined || more.length + again.length > 0 ? undefined : `${before}${START}\n${list}\n${END}${after}`
}

/** A page with each item on one line. */
const onOneLine = (page: string): string => page.replace(/\n {2,}(?!- )/g, ' ')

/** What the item on a run goes on to say where a shape of the pack takes part and none starts work. */
const NEEDS_A_START = 'No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.'

/** Where each link of a text leads, as the text writes it. */
const linksOf = (text: string): string[] => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, to]) => to)

describe('the pages of the packs of shapes', () => {
  it('every pack of shapes holds the page that its own files make', async () => {
    for (const { file, path, text } of PAGES) await expect(text, old(file)).toMatchFileSnapshot(path)
  })

  it('every icon set holds the page that its own files and the files of the shapes make', async () => {
    for (const { file, path, text } of SET_PAGES) await expect(text, old(file)).toMatchFileSnapshot(path)
  })

  it('every pack that holds its shapes as rows of a table holds the page that its small file and its table make', async () => {
    for (const { file, path, text } of ROWS_PAGES) await expect(text, old(file)).toMatchFileSnapshot(path)
  })

  it('every folder of builtin/ holds a made page: it is a pack of shapes, an icon set or a pack of rows', () => {
    const folders = readdirSync(BUILTIN, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    expect(MADE.map(({ file }) => file).sort()).toEqual(folders.map((folder) => `builtin/${folder}/README.md`).sort())
  })

  it('builtin/README.md lists every pack of shapes and then every icon set between its two marks: its page, its folder, its count of shapes or that it is an icon set, and its sentence', async () => {
    const made = withList(readFileSync(README, 'utf8'), packsList(PACKS, SETS))
    expect(made, `builtin/README.md holds the list of the packs between one line "${START}" and one line "${END}": put the two back.`).toBeDefined()
    await expect(made, old('builtin/README.md')).toMatchFileSnapshot(README)
  })

  it('no made line is over 160 characters or broken inside a span of code', () => {
    const lines = [...MADE.map(({ text }) => text), packsList(PACKS, SETS)].flatMap((text) => text.split('\n'))
    expect(lines.filter((line) => line.length > 160 || line.split('`').length % 2 === 0)).toEqual([])
  })

  it('every link of a pack’s page, of a set’s page and of builtin/README.md finds its file, and the heading that it names there', () => {
    const made = new Map(MADE.map((page) => [page.path, page.text]))
    const textOf = (path: string): string | undefined => made.get(path) ?? (existsSync(path) ? readFileSync(path, 'utf8') : undefined)
    const lost = (from: string, to: string): boolean => {
      const [file, heading] = to.split('#')
      const text = textOf(file === '' ? from : resolve(dirname(from), file))
      return text === undefined || (heading !== undefined && !anchorsOf(text).includes(heading))
    }
    const read = [...MADE, { file: 'builtin/README.md', path: README, text: readFileSync(README, 'utf8') }]
    expect(read.flatMap(({ file, path, text }) => linksOf(text).filter((to) => lost(path, to)).map((to) => `${file}: ${to}`))).toEqual([])
    expect(lost(README, 'c4/README.md#no-such-heading')).toBe(true)
  })

  it('builtin/README.md sends a person who came to choose shapes to the list of the packs in its first sentence', () => {
    const [, first] = readFileSync(README, 'utf8').split('\n\n')
    expect(first).toMatch(/^To choose shapes for a diagram, start at \[The packs\]\(#the-packs\)/)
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

  it('says of each row beside a new shape what kind of shape it goes with: an agent, the workers or the stage of the pack Open Factory Spec, a gateway, an Inbox, a model, an MCP server, a trigger, an Event stream, a Guardrail or a channel', () => {
    expect([...new Set(GOES_WITH.filter((row) => row.first).map((row) => row.host.called))]).toEqual([
      'An agent',
      'A Foreman or a Factory worker',
      'A Blueprint stage',
      'An LLM gateway',
      'A Tool gateway',
      'An Inbox',
      'A model',
      'An MCP server',
      'A trigger',
      'An Event stream',
      'A Guardrail',
      'A channel',
    ])
  })
})

describe('what a page says of a pack, from the files that ship', () => {
  const pack = (id: string): PackFacts => PACKS.find((one) => one.id === id) as PackFacts
  const shape = (id: string): ShapeFacts => PACKS.flatMap((one) => one.shapes).find((one) => one.id === id) as ShapeFacts

  it('is a pack’s page for each folder of builtin/ that brings shapes, and a set’s page for an icon set', () => {
    expect(PACKS.map((one) => one.id)).toContain('c4')
    expect(PACKS.map((one) => one.id)).not.toContain('tiles')
    expect(PACKS.every((one) => one.shapes.length > 0)).toBe(true)
    expect(SETS.map((one) => one.id)).toContain('tiles')
    expect(SETS.map((one) => one.id)).not.toContain('c4')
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
      { host: 'An agent', says: 'Memory', concept: 'long-term-memory', oneOfSeveral: false },
      { host: 'An agent', says: 'Sandbox', concept: 'sandbox', oneOfSeveral: false },
      { host: 'An agent', says: 'Trigger', concept: 'trigger', oneOfSeveral: true },
      { host: 'An agent', says: 'Model', concept: 'model', oneOfSeveral: false },
      { host: 'An agent', says: 'Tools', concept: 'mcp-server', oneOfSeveral: false },
    ]
    expect(pack('flow').goesWith).toEqual(five)
    expect(pack('harnesses').goesWith).toEqual(five)
    expect(pack('c4').goesWith).toEqual([])
  })

  it('says what goes with a worker and with a stage of the pack Open Factory Spec, and nothing that goes with another agent', () => {
    expect(pack('open-factory').goesWith).toEqual([
      { host: 'A Foreman or a Factory worker', says: 'Runner', concept: 'open-factory-runner', oneOfSeveral: false },
      { host: 'A Foreman or a Factory worker', says: 'Automation', concept: 'open-factory-automation', oneOfSeveral: false },
      { host: 'A Blueprint stage', says: 'Worker', concept: 'open-factory-worker', oneOfSeveral: false },
      { host: 'A Blueprint stage', says: 'Human gate', concept: 'open-factory-gate', oneOfSeveral: false },
    ])
  })

  it('says what goes with a gateway and with what it stands in front of in the packs Models and Extensions, with an Inbox and a channel in the pack Channels, with a trigger and an Event stream in the pack Triggers and with a Guardrail in the pack Decisions; nothing of an approval gate, whose inbox is in the menu alone', () => {
    expect(pack('models').goesWith).toEqual([
      { host: 'An LLM gateway', says: 'Model', concept: 'llm-inference', oneOfSeveral: false },
      { host: 'A model', says: 'Gateway in front', concept: 'llm-gateway', oneOfSeveral: false },
    ])
    expect(pack('extensions').goesWith).toEqual([
      { host: 'A Tool gateway', says: 'Tools', concept: 'mcp-server', oneOfSeveral: false },
      { host: 'An MCP server', says: 'Tool gateway in front', concept: 'tool-gateway', oneOfSeveral: false },
    ])
    expect(pack('channels').goesWith).toEqual([
      { host: 'An Inbox', says: 'Person', concept: 'human-in-the-loop', oneOfSeveral: false },
      { host: 'A channel', says: 'User', concept: 'user', oneOfSeveral: false },
      { host: 'A channel', says: 'Agent', concept: 'agent', oneOfSeveral: false },
    ])
    expect(pack('triggers').goesWith).toEqual([
      { host: 'A trigger', says: 'Agent', concept: 'agent', oneOfSeveral: false },
      { host: 'A trigger', says: 'Guardrail', concept: 'guardrail', oneOfSeveral: false },
      { host: 'An Event stream', says: 'Listener', concept: 'listener', oneOfSeveral: false },
    ])
    expect(pack('decisions').goesWith).toEqual([{ host: 'A Guardrail', says: 'Trigger', concept: 'trigger', oneOfSeveral: true }])
    expect(packPage(pack('models'))).toContain('- An LLM gateway here usually goes with: Model (`llm-inference`). A model here usually goes with: Gateway in front (`llm-gateway`).')
    expect(packPage(pack('extensions'))).toContain('- A Tool gateway here usually goes with: Tools (`mcp-server`). An MCP server here usually goes with: Tool gateway in front (`tool-gateway`).')
    expect(packPage(pack('channels'))).toContain('- An Inbox here usually goes with: Person (`human-in-the-loop`). A channel here usually goes with: User (`user`), Agent (`agent`).')
    expect(packPage(pack('triggers'))).toContain('- A trigger here usually goes with: Agent (`agent`), Guardrail (`guardrail`). An Event stream here usually goes with: Listener (`listener`).')
    expect(packPage(pack('decisions'))).toContain('- A Guardrail here usually goes with: a trigger (`trigger`).')
  })

  it('says of the C4 model that its shapes look the same in every icon set: the plain ones are outlines, and no set has a picture of the zones', () => {
    const c4 = pack('c4')
    expect(c4.shapes.filter((one) => one.zone).map((one) => one.id)).toEqual(['c4-boundary', 'c4-deployment-node'])
    expect(c4.shapes.every((one) => one.plain || one.zone)).toBe(true)
    expect(packPage(c4)).toContain(
      `- These ${c4.shapes.length} look the same in every [icon set](../README.md#an-icon-set): ${c4.shapes.length - 2} are plain outlines with their names, and no set has a picture of the 2 zones.`,
    )
    expect(packPage(pack('abstract'))).not.toContain('icon set')
  })

  it("says of a shape that its pack brings a picture of that its outline is its own picture, where it would name the outline", () => {
    const person = shape('c4-person')
    expect(packPage(pack('c4'))).toContain(`\n  - Outline: ${person.outline}. Label: ${person.label}.`)
    const takeBack = registerPackPictures('c4', new Map([['c4-person', '<svg viewBox="0 0 80 90"><rect x="2" y="2" width="76" height="86" fill="#b9a4ff" data-role="body"/></svg>']]))
    try {
      const page = packPage(packFacts().find((one) => one.id === 'c4')!)
      expect(page).toContain(`\n  - Outline: its own picture. Label: ${person.label}.`)
      expect(page).not.toContain(`Outline: ${person.outline}.`)
    } finally {
      takeBack()
    }
  })

  it('says once over the triggers that all but two are ellipses and all but the listener start work, and at no trigger that shares it', () => {
    const page = packPage(pack('triggers'))
    expect(page).toContain('\n## Shapes\n\nEvery shape here but Event stream and Listener has the same outline: ellipse. Every shape here but Listener starts work when a diagram runs.\n\n- **Trigger**')
    expect(page).not.toMatch(/Outline: ellipse|Starts work/)
    expect(page).toContain('  - Outline: pipe. Also found by: cdc firehose sse.')
    expect(page).toContain('- **Manual run** (`manual-run`): A person starts it by hand.\n- **Handoff from an agent**')
  })

  it('says once over the shapes of Kiro that all but the Power are in the category Harnesses, and a category at the Power alone', () => {
    const page = packPage(pack('kiro'))
    expect(page).toContain('Every shape here but Kiro Power is in the category Harnesses.')
    expect(page.match(/Category: [^.]+\./g)).toEqual(['Category: Extensions.'])
  })

  it('says that a shape takes no part in a run where its file says so: on the page of one that is no zone, with how a diagram is run, and with no line on a run on a page of zones alone', () => {
    expect(['open-factory-configuration', 'open-factory-scorer', 'open-factory-benchmark', 'sandbox', 'budget'].map((id) => shape(id).takesNoPart)).toEqual([true, true, true, true, true])
    expect(['open-factory-stage', 'open-factory-runner', 'agent', 'queue'].map((id) => shape(id).takesNoPart)).toEqual([false, false, false, false])
    const saying = (one: PackFacts): string[] => packPage(one).split('\n').filter((line) => line.includes('Takes no part when a diagram runs.'))
    expect(PACKS.filter((one) => saying(one).length > 0).map((one) => [one.id, saying(one).length])).toEqual([['access-and-safety', 3], ['architecture', 5], ['incident', 2], ['open-factory', 3], ['programs', 4], ['tools', 2]])
    expect(packPage(pack('open-factory'))).toContain('\n  - Outline: rounded box. Takes no part when a diagram runs. Also found by: rubric.\n')
    const room: ShapeFacts = { ...shape('sandbox'), takesNoPart: true }
    expect(room.zone).toBe(true)
    expect(packPage({ ...pack('c4'), shapes: [room] })).not.toMatch(/To run a diagram|when a diagram runs/)
    const withScorer = packPage({ ...pack('c4'), shapes: [room, { ...shape('open-factory-scorer'), group: room.group }] })
    expect(withScorer).toContain('To run a diagram')
    expect(withScorer).not.toContain(NEEDS_A_START)
  })

  it('says once that every shape takes no part in a run where each that is no zone says so, and names no zone of the pack apart: nobody expects a zone to work', () => {
    const page = packPage(pack('threat'))
    expect(pack('threat').shapes.filter((one) => one.zone).map((one) => one.takesNoPart)).toEqual([true, true])
    expect(page).toContain('\nEvery shape here takes no part when a diagram runs.\n')
    expect(page).not.toContain('Takes no part when a diagram runs.')
  })

  it('says how a diagram is run on the page of each pack that says what a shape does when a diagram runs, and on no other', () => {
    const ofARun = (one: PackFacts): boolean => one.shapes.some((each) => each.starts || each.outcomes.length > 0 || (each.takesNoPart && !each.zone))
    const says = PACKS.filter((one) => packPage(one).includes('\n- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`\n  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).'))
    expect(says.map((one) => one.id)).toEqual(PACKS.filter(ofARun).map((one) => one.id))
    expect(says.map((one) => one.id)).toEqual(PACKS.filter((one) => packPage(one).includes('when a diagram runs')).map((one) => one.id))
    expect(says.map((one) => one.id)).toEqual(expect.arrayContaining(['triggers', 'programs', 'threat', 'tools']))
    expect(says.length).toBeLessThan(PACKS.length)
  })

  it('says what to add so that work starts on the page of each pack where a shape takes part in a run and none starts work: a drawing of such a pack has no start until the shape that the page names is connected to the shape that works first, which is a shape of the pack or one that calls it', () => {
    const needs = (one: PackFacts): boolean => onOneLine(packPage(one)).includes('To run a diagram') && one.shapes.some((each) => !each.takesNoPart) && !one.shapes.some((each) => each.starts)
    const says = PACKS.filter((one) => onOneLine(packPage(one)).includes(`#factories-and-scenarios)). ${NEEDS_A_START}\n`))
    expect(says.map((one) => one.id)).toEqual(PACKS.filter(needs).map((one) => one.id))
    expect(says.map((one) => one.id)).toEqual(expect.arrayContaining(['programs', 'tools']))
    expect(PACKS.filter((one) => packPage(one).includes('No shape of this pack')).length).toBe(says.length)
    expect(['threat', 'triggers'].filter((id) => says.includes(pack(id)))).toEqual([])
    expect(shape(STARTS_WORK.shape.id)).toMatchObject({ name: STARTS_WORK.shape.name, starts: true })
    expect(pack(STARTS_WORK.pack.id)).toMatchObject({ name: STARTS_WORK.pack.name, shapes: expect.arrayContaining([expect.objectContaining({ id: STARTS_WORK.shape.id })]) })
    // One shape of a pack may say nothing of work by itself: each drawing is read with a kind of work of its own.
    const noStart = (doc: ReturnType<typeof createDocument>): boolean => factoryReport(madeToSayWork(doc)).problems.some((problem) => problem.code === 'noSource')
    for (const one of says) {
      const first = one.shapes.find((each) => !each.takesNoPart && !each.zone) as ShapeFacts
      const alone = applyOps(createDocument('One shape'), [{ op: 'addShape', concept: first.id, id: 'first' }]).doc
      const start = { op: 'addShape', concept: STARTS_WORK.shape.id, id: 'start' }
      const toItself = applyOps(alone, [start, { op: 'connect', from: 'start', to: 'first' }]).doc
      const toItsCaller = applyOps(alone, [start, { op: 'addShape', concept: 'orchestrator', id: 'caller' }, { op: 'connect', from: 'start', to: 'caller' }, { op: 'connect', from: 'caller', to: 'first' }]).doc
      expect([noStart(alone), noStart(toItself) && noStart(toItsCaller)], one.id).toEqual([true, false])
    }
  })

  it('counts the shapes of a pack on its page from the files of its folder', () => {
    for (const one of PACKS) {
      const files = readdirSync(resolve(BUILTIN, one.id, 'shapes')).filter((file) => file.endsWith('.json')).length
      // The page as it is made, which the first row holds equal to the file: a run that writes the pages is then green at once.
      const said = packPage(one).match(/^- Pack `[^`]+`: (\d+) shapes?,/m)?.[1]
      expect([one.id, said], one.id).toEqual([one.id, String(files)])
    }
  })
})

describe('what a page says of an icon set, from the files that ship', () => {
  const set = (id: string): SetFacts => SETS.find((one) => one.id === id) as SetFacts
  const drawn = new Set(packArtIds())
  /** The ways a set draws a shape, each true or false: its own picture, a worn one or a tile made from the shape's file, a region, an outline, the picture of the shape's pack, AWS's icon. */
  const ways = (one: SetFacts, shape: ConceptSpec): boolean[] => {
    const own = drawn.has(`${one.id}/${shape.id}`)
    const ofItsPack = shape.kind !== 'zone' && packPictureId(shape.id) !== null
    return [own, !own && wearsPictureOf(shape.id) !== undefined, shape.kind === 'zone', shape.kind !== 'zone' && shape.plain === true && !ofItsPack, ofItsPack, isOfficialArt(themeArtId(one.id, shape.id))]
  }

  it('counts the shapes that a set draws with a picture of its own as the registry lists them', () => {
    for (const one of SETS) expect(one.pictures, one.id).toBe(packArtIds().filter((id) => id.startsWith(`${one.id}/`)).length)
    expect(SETS.every((one) => one.pictures > 0)).toBe(true)
  })

  it('draws every shape of the catalogue in one of the seven ways that a set’s page says: its own picture, a tile made from the shape’s file, a worn picture, a region, an outline, the picture of the shape’s pack or AWS’s icon', () => {
    for (const one of SETS) {
      expect(CONCEPTS.filter((shape) => ways(one, shape).filter(Boolean).length !== 1).map((shape) => `${one.id}/${shape.id}`)).toEqual([])
      const worn = CONCEPTS.filter((shape) => ways(one, shape)[1]).length
      expect(one.wearing.reduce((sum, { shapes }) => sum + shapes, 0) + one.made, one.id).toBe(worn)
    }
  })

  it('counts apart the shapes that have a sign of their own and no picture in the set: each is drawn as a tile and wears no picture', () => {
    for (const one of SETS) {
      const tiles = CONCEPTS.filter((shape) => ways(one, shape)[1] && shape.glyph !== undefined)
      expect(one.made, one.id).toBe(tiles.length)
      for (const shape of tiles) expect(packArtwork(`${one.id}/${shape.id}`), shape.id).not.toEqual(packArtwork(`${one.id}/${wearsPictureOf(shape.id)}`))
      expect(setPage(one).includes('as a tile in the shape\'s own colour with its sign'), one.id).toBe(tiles.length > 0)
    }
  })

  it('counts the shapes that wear another shape’s picture by pack, the most first, and none that the set has drawn itself', () => {
    for (const one of SETS) expect(one.wearing.map(({ shapes }) => shapes), one.id).toEqual(one.wearing.map(({ shapes }) => shapes).sort((a, b) => b - a))
    expect(set('notation').wearing.map(({ pack }) => pack)).toEqual(expect.arrayContaining(['Kiro', 'Strands', 'Abstract bindings']))
    expect(set('tiles').wearing.map(({ pack }) => pack).filter((name) => ['Kiro', 'Strands', 'Abstract bindings'].includes(name))).toEqual([])
    expect(SETS.flatMap((one) => one.wearing).filter(({ pack }) => !PACKS.some((other) => other.name === pack))).toEqual([])
  })

  it('says that a new diagram starts with the set on the page of that set alone, and names that set on every other page', () => {
    expect(SETS.filter((one) => one.usual === undefined).map((one) => one.id)).toEqual([defaultShapeTheme()])
    expect(SETS.filter((one) => one.usual !== undefined && one.usual.id !== defaultShapeTheme())).toEqual([])
  })

  it('links GRAMMAR.md from the page of each set whose folder holds one, and from no other', () => {
    const held = SETS.filter((one) => existsSync(resolve(BUILTIN, one.id, 'GRAMMAR.md'))).map((one) => one.id)
    expect(held.length).toBeGreaterThan(0)
    expect(SETS.filter((one) => one.grammar).map((one) => one.id), 'A set whose folder holds GRAMMAR.md is named in WITH_GRAMMAR of src/model/packFacts.ts, and no other set is.').toEqual(held)
  })

  it('holds in every set’s folder a file for each shape that is drawn with AWS’s icon: the file that a set’s page says is not shown', () => {
    for (const one of SETS) {
      const withAwsIcon = CONCEPTS.filter((shape) => isOfficialArt(themeArtId(one.id, shape.id)))
      expect(withAwsIcon.length, one.id).toBeGreaterThan(0)
      expect(withAwsIcon.filter((shape) => !existsSync(resolve(BUILTIN, one.id, 'iconSet', `${shape.id}.svg`))).map((shape) => shape.id), one.id).toEqual([])
    }
  })

  it('counts the files of a set’s folder that no diagram shows: with the shapes that the set has a picture of its own for, they are every file of the folder', () => {
    for (const one of SETS) expect(one.pictures + one.notShown, one.id).toBe(readdirSync(resolve(BUILTIN, one.id, 'iconSet')).length)
    expect(setPage(set('notation')).replace(/\n */g, ' ')).toMatch(new RegExp(`for ${picturesShownBy('notation')} shapes, one file a shape: \`iconSet/<shape id>\\.svg\`\\. .* of that service: the ${KEPT.length} files that \`iconSet/\` holds for such shapes are never shown\\.`))
  })

  it('shows the same eight pictures on every set’s page: of each of the Library’s first categories its first shape that every set draws with a picture of its own', () => {
    const [first] = SETS
    expect(first.shown.map((shape) => shape.name)).toEqual(['Ephemeral agent', 'Agent loop', 'Developer', 'Slack', 'Trigger', 'Agent step', 'Kiro IDE', 'LLM inference'])
    for (const one of SETS) {
      expect(one.shown, one.id).toEqual(first.shown)
      expect(one.shown.filter((shape) => !drawn.has(`${one.id}/${shape.id}`) || !existsSync(resolve(BUILTIN, one.id, 'iconSet', `${shape.id}.svg`))), one.id).toEqual([])
    }
    expect(new Set(first.shown.map((shape) => CONCEPTS.find((one) => one.id === shape.id)?.group)).size).toBe(first.shown.length)
    expect(first.shown.filter((shape) => /["&]/.test(shape.name))).toEqual([])
  })

  it('keeps the row of pictures as it is when a shape is added behind the first of its category, or one that not every set draws before it', () => {
    const everySetDraws = (id: string): boolean => SETS.every((one) => drawn.has(`${one.id}/${id}`))
    const row = shapesShown(CONCEPTS, everySetDraws).map((shape) => shape.id)
    const [agent] = CONCEPTS
    expect(agent.id).toBe(row[0])
    expect(shapesShown([...CONCEPTS, { ...agent, id: 'new-agent' }], (id) => id === 'new-agent' || everySetDraws(id)).map((shape) => shape.id)).toEqual(row)
    expect(shapesShown([{ ...agent, id: 'new-agent' }, ...CONCEPTS], everySetDraws).map((shape) => shape.id)).toEqual(row)
  })

  it('gives the command that switches a diagram to the set in the form that docs/cli.md writes it', () => {
    const asWritten = /^echo '\[\{"op":"setSettings","shapeTheme":"[a-z-]+"\}\]' \| superglass apply \S+ -$/
    const onThePage = setPage(set('notation')).match(/`(echo [^`]+)`/)?.[1]
    expect(onThePage).toBe(`echo '[{"op":"setSettings","shapeTheme":"notation"}]' | superglass apply <diagram> -`)
    expect(onThePage).toMatch(asWritten)
    expect(readFileSync(resolve(BUILTIN, '../docs/cli.md'), 'utf8').split('\n').filter((line) => asWritten.test(line))).toHaveLength(1)
  })

  it('is a page of 34 lines at the most', () => {
    expect(SET_PAGES.filter(({ text }) => text.trimEnd().split('\n').length > 34).map(({ file }) => file)).toEqual([])
  })
})

describe('a page, whatever pack it is of', () => {
  const planner: ShapeFacts = { id: 'planner', name: 'Planner', hint: 'Breaks a goal into steps', outline: 'cloud', zone: false, group: 'Agents', starts: true, takesNoPart: false, outcomes: [], words: ['plan'], plain: false }
  const room: ShapeFacts = { id: 'hello-room', name: 'Hello room', hint: 'Where the planners work.', outline: 'zone', zone: true, group: 'Tools', label: 'Room', starts: false, takesNoPart: false, outcomes: ['kept', 'dropped', 'parked'], words: [], plain: false }
  const hello: PackFacts = { id: 'hello', name: 'Hello pack', about: 'Two shapes to try a pack with.', shapes: [planner, room], groups: ['Agents', 'Tools'], goesWith: [], alike: [] }
  /** Planners that differ in their names alone, the first `count` of five. */
  const planners = (count: number): ShapeFacts[] => ['One', 'Two', 'Three', 'Four', 'Five'].slice(0, count).map((name) => ({ ...planner, id: name.toLowerCase(), name }))

  it('says the pack, where it is found and how a shape of it is added, then each shape and, as an item under it, what a new one is', () => {
    expect(packPage(hello)).toBe(`# Hello pack

Two shapes to try a pack with.

- Pack \`hello\`: 2 shapes, in the categories Agents (\`superglass catalogue --group Agents\`) and Tools (\`--group Tools\`). \`--group\` lists a whole category, from
  every pack.
- In the simple UI: the button "Shape…", under Hello pack.
- In the advanced UI: the Library, under Hello pack.
- From a terminal: \`superglass catalogue --pack hello\` prints this page.
- To add a shape by its id: \`superglass add-shape <diagram> --concept planner\`. \`<diagram>\` is a diagram's id or name, or a file; \`superglass new <name>\` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: \`echo '[{"op":"addShape","concept":"planner"}]' | superglass apply <diagram> -\`.
- With the MCP server: \`get_catalogue\` with \`"pack": "hello"\` answers this pack and \`add_shapes\` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: \`--kind\`, \`--label\`, \`--layer\`, \`--at\`, \`--zone\`, \`--size\`, \`--fill\`, \`--id\`, \`--in\` (\`superglass add-shape --help\` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: \`superglass run <diagram>\`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Planner** (\`planner\`): Breaks a goal into steps.
  - Outline: cloud. Category: Agents. Starts work when a diagram runs. Also found by: plan.
- **Hello room** (\`hello-room\`): Where the planners work.
  - Outline: zone, which holds other shapes. Category: Tools. Label: Room. Ends as kept, dropped or parked when a diagram runs.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then \`npx vitest run src/api/packPages.test.ts -u\` writes this page. -->
`)
  })

  it('says of a shape that is a named product, as an item of its own under the shape and before what a new one is: what the product is, then the address of its maker\'s page as plain words that end the item and are never broken', () => {
    const is = 'Planner One is an assistant that plans a day of work from a list of goals and from the calendars that a person connects to it. It asks before it moves a meeting.'
    const product = { is, page: 'https://planner.example/the/page/of/the/maker/' }
    const page = packPage({ ...hello, shapes: [{ ...planner, product }, room] })
    expect(page).toContain(`- **Planner** (\`planner\`): Breaks a goal into steps.
  - Planner One is an assistant that plans a day of work from a list of goals and from the calendars that a person connects to it. It asks before it moves a
    meeting. Its maker's page: https://planner.example/the/page/of/the/maker/
  - Outline: cloud. Category: Agents. Starts work when a diagram runs. Also found by: plan.
`)
    expect(page).not.toContain('](https://')
    expect(packPage(hello)).not.toContain('maker')
  })

  it('says when to use the pack and how its shapes go together where its small file says them, between the sentence and the list', () => {
    const page = packPage({ ...hello, use: 'When a drawing needs a plan.', together: 'A planner works in a room.' })
    expect(page).toContain('\nTwo shapes to try a pack with.\n\n**When to use it.** When a drawing needs a plan.\n\n**How the shapes go together.** A planner works in a room.\n\n- Pack `hello`:')
    expect(packPage(hello)).not.toMatch(/When to use it|How the shapes go together/)
  })

  it('ends with the notice of a pack whose small file says one, as plain text under the shapes; a pack that says none has no such paragraph', () => {
    const page = packPage({ ...hello, notice: 'Hello is a trademark of its owner. The shapes are our own drawings.' })
    expect(page).toMatch(/\n\nHello is a trademark of its owner\. The shapes are our own drawings\.\n\n<!-- Made from this pack's files [^\n]*-->\n$/)
    expect(packPage(hello)).not.toContain('trademark')
    expect(packPage(hello).split('\n\n')).toHaveLength(page.split('\n\n').length - 1)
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
        { host: 'An agent', says: 'Memory', concept: 'long-term-memory', oneOfSeveral: false },
        { host: 'An agent', says: 'Trigger', concept: 'trigger', oneOfSeveral: true },
      ],
      alike: [{ id: 'agents', name: 'Agents' }],
    })
    expect(page).toContain('- An agent here usually goes with: Memory (`long-term-memory`), a trigger (`trigger`).\n- Packs with shapes of the same categories: [Agents](../agents/README.md).\n')
  })

  it('says what goes with each kind of shape of a pack in one line, a sentence for each kind', () => {
    const page = packPage({
      ...hello,
      goesWith: [
        { host: 'A worker', says: 'Runner', concept: 'open-factory-runner', oneOfSeveral: false },
        { host: 'A worker', says: 'Trigger', concept: 'trigger', oneOfSeveral: true },
        { host: 'A stage', says: 'Worker', concept: 'open-factory-worker', oneOfSeveral: false },
      ],
    })
    expect(page).toContain('\n- A worker here usually goes with: Runner (`open-factory-runner`), a trigger (`trigger`). A stage here usually goes with: Worker (`open-factory-worker`).\n')
  })

  it('says of a pack of plain shapes with no zone that they are outlines in every icon set', () => {
    const page = packPage({ ...hello, shapes: planners(2).map((one) => ({ ...one, plain: true })), groups: ['Agents'] })
    expect(page).toContain('- In every [icon set](../README.md#an-icon-set) these 2 are plain outlines with their names.')
  })

  it('says of a pack whose one shape is plain that the shape looks the same in every icon set, on its page and to an agent', () => {
    const one: PackFacts = { ...hello, shapes: planners(1).map((shape) => ({ ...shape, plain: true })), groups: ['Agents'] }
    expect(packPage(one)).toContain('- In every [icon set](../README.md#an-icon-set) this shape looks the same: no set draws a picture of it.')
    expect(packForTools(one, 'Add one.').split('\n\n').filter((part) => part.includes('icon set'))).toEqual(['In every icon set this shape looks the same: no set draws a picture of it.'])
  })

  it('says of a pack whose plain shapes are all words, a text and notes, that they look the same in every icon set, on its page and to an agent, and counts no outline with a name', () => {
    const words: PackFacts = { ...hello, shapes: planners(3).map((shape, at) => ({ ...shape, plain: true, outline: at === 0 ? 'text' : 'sticky note' })), groups: ['Agents'] }
    expect(packPage(words)).toContain('- In every [icon set](../README.md#an-icon-set) these 3 look the same: no set draws a picture of them.')
    expect(packForTools(words, 'Add one.').split('\n\n').filter((part) => part.includes('icon set'))).toEqual(['In every icon set these 3 look the same: no set draws a picture of them.'])
    const mixed: PackFacts = { ...words, shapes: words.shapes.map((shape, at) => (at === 2 ? { ...shape, outline: 'cloud' } : shape)) }
    expect(packPage(mixed)).toContain('- In every [icon set](../README.md#an-icon-set) these 3 are plain outlines with their names.')
    expect(packPage(PACKS.find((one) => one.id === 'text-blocks')!)).toContain('- In every [icon set](../README.md#an-icon-set) these 3 look the same: no set draws a picture of them.')
  })

  it('says of a pack of plain shapes and one zone that no set has a picture of the zone', () => {
    const page = packPage({ ...hello, shapes: [...planners(2).map((one) => ({ ...one, plain: true })), room] })
    expect(page).toContain('- These 3 look the same in every [icon set](../README.md#an-icon-set): 2 are plain outlines with their names, and no set has a picture of the zone.')
  })

  it('says of a pack whose shapes are plain, drawn by the pack or a zone how many are which, and nothing where a set draws one of them', () => {
    const drawn = planners(2).map((one) => ({ ...one, outline: OWN_PICTURE }))
    const plain = planners(4).slice(2).map((one) => ({ ...one, plain: true }))
    const alike = (shapes: ShapeFacts[]): string[] => packForTools({ ...hello, shapes }, 'Add one.').split('\n\n').filter((part) => part.includes('icon set'))
    expect(alike([...plain, ...drawn, room])).toEqual(["These 5 look the same in every icon set: 2 are plain outlines with their names, 2 are the pack's own pictures, and no set has a picture of the zone."])
    expect(alike([...plain, drawn[0]])).toEqual(["These 3 look the same in every icon set: 2 are plain outlines with their names, and 1 is the pack's own picture."])
    expect(alike(drawn)).toEqual(["In every icon set these 2 are the pack's own pictures."])
    expect(alike([...drawn, ...planners(3).slice(2)])).toEqual([])
  })

  it('says once over the shapes what every shape shares, and at no shape then', () => {
    const page = packPage({ ...hello, shapes: planners(3), groups: ['Agents'] })
    expect(page).toContain('\n## Shapes\n\nEvery shape here has the same outline: cloud. Every shape here starts work when a diagram runs.\n\n- **One** (`one`): Breaks a goal into steps.\n  - Also found by: plan.\n')
    expect(page).not.toMatch(/Outline:|Starts work/)
  })

  it('says it once where one or two shapes differ and three or more share it for each of those, names the one or two, and leaves them their own line', () => {
    const [one, two, three, four, five] = planners(5)
    const pipe = { ...five, outline: 'pipe', starts: false }
    const page = packPage({ ...hello, shapes: [one, two, three, four, pipe], groups: ['Agents'] })
    expect(page).toContain('\nEvery shape here but Five has the same outline: cloud. Every shape here but Five starts work when a diagram runs.\n')
    expect(page).toContain('- **Five** (`five`): Breaks a goal into steps.\n  - Outline: pipe. Also found by: plan.\n')
    const half = packPage({ ...hello, shapes: [one, two, three, pipe, { ...pipe, id: 'six', name: 'Six' }], groups: ['Agents'] })
    expect(half).not.toContain('Every shape here')
    expect(half.match(/Outline: cloud\. Starts work when a diagram runs\./g)).toHaveLength(3)
    expect(packPage({ ...hello, shapes: planners(2), groups: ['Agents'] })).not.toContain('Every shape here')
  })

  it('says the category once over the shapes of a pack of several categories where one or two differ, and at those alone', () => {
    const [one, two, three, four] = planners(4)
    const page = packPage({ ...hello, shapes: [one, two, three, { ...four, group: 'Tools' }], groups: ['Agents', 'Tools'] })
    expect(page).toContain('\nEvery shape here has the same outline: cloud. Every shape here but Four is in the category Agents. Every shape here starts work when a diagram runs.\n')
    expect(page).toContain('- **Four** (`four`): Breaks a goal into steps.\n  - Category: Tools. Also found by: plan.\n')
    expect(page.match(/Category:/g)).toHaveLength(1)
    const half = packPage({ ...hello, shapes: [one, two, { ...three, group: 'Tools' }, { ...four, group: 'Tools' }], groups: ['Agents', 'Tools'] })
    expect(half).not.toContain('is in the category')
    expect(half.match(/Category:/g)).toHaveLength(4)
  })

  it('says how a diagram is run where a shape says what it does when a diagram runs, with what to add where a shape takes part and none starts work, and not on a page with no such shape', () => {
    const idle = { ...planner, starts: false }
    expect(packPage({ ...hello, shapes: [idle], groups: ['Agents'] })).not.toMatch(/To run a diagram|when a diagram runs/)
    const run = 'for an operation.\n- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>` ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).'
    expect(onOneLine(packPage({ ...hello, shapes: [idle, room] }))).toContain(`${run} ${NEEDS_A_START}\n- A pack of your own:`)
    expect(onOneLine(packPage(hello))).toContain(`${run}\n- A pack of your own:`)
    expect(onOneLine(packPage({ ...hello, shapes: [{ ...idle, takesNoPart: true }], groups: ['Agents'] }))).toContain(`${run}\n- A pack of your own:`)
  })

  it('says how work ends once where the shapes that share it end the same ways, and at a shape that ends otherwise', () => {
    const ends = planners(4).map((one) => ({ ...one, starts: false, outcomes: ['passed', 'failed'] }))
    const page = packPage({ ...hello, shapes: [...ends, { ...planner, starts: false, outcomes: ['kept', 'dropped'] }], groups: ['Agents'] })
    expect(page).toContain('Every shape here but Planner ends as passed or failed when a diagram runs.')
    expect(page).toContain('- **Planner** (`planner`): Breaks a goal into steps.\n  - Ends as kept or dropped when a diagram runs. Also found by: plan.\n')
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

describe('a set’s page, whatever set it is of', () => {
  const chalk: SetFacts = {
    id: 'chalk',
    name: 'Chalk',
    about: 'White lines on a dark board.',
    usual: { id: 'tiles', name: 'Icon tiles' },
    pictures: 3,
    shown: [
      { id: 'planner', name: 'Planner' },
      { id: 'long-term-memory', name: 'Long-term memory' },
      { id: 'night-shift', name: 'Night shift' },
    ],
    notShown: 4,
    wearing: [
      { pack: 'Hello pack', shapes: 2 },
      { pack: 'Agents', shapes: 1 },
    ],
    made: 0,
    grammar: true,
  }

  it('says what the set looks like, shows the pictures that it is handed with a shape’s name for who cannot see one and for a pointer that rests on one, says what an icon set is, how a diagram is switched to it, and what it draws: no count of all shapes', () => {
    expect(setPage(chalk)).toBe(`# Chalk

White lines on a dark board.

<img src="iconSet/planner.svg" alt="Planner" title="Planner" height="48">
<img src="iconSet/long-term-memory.svg" alt="Long-term memory" title="Long-term memory" height="48">
<img src="iconSet/night-shift.svg" alt="Night shift" title="Night shift" height="48">

An icon set changes how the shapes of a diagram look. A diagram has one set at a time. Switching it redraws every shape and keeps every name, line and place. A
shape's size can change with its picture: run \`superglass check <diagram>\` afterwards.

- How to read its pictures: [GRAMMAR.md](GRAMMAR.md).
- Its id is \`chalk\`. A new diagram starts with another set, [Icon tiles](../tiles/README.md).
- In the app: "More", then "Icon set" in the simple UI; the Library, "Icon set" in the advanced UI.
- From a terminal: \`superglass catalogue --theme chalk\` lists every shape at the size this set draws it.
- To switch a diagram to it: \`echo '[{"op":"setSettings","shapeTheme":"chalk"}]' | superglass apply <diagram> -\` ([setSettings](../../docs/api.md#setsettings)).

## What it draws

- It has a picture of its own for 3 shapes, one file a shape: \`iconSet/<shape id>.svg\`.
- No set has a picture of a zone: a zone looks the same in every set. A shape that its pack's page calls a plain outline is drawn as that outline, with its
  name, and one that the page calls its own picture as that picture. A shape that stands for an AWS service, or for a part of one, is drawn with AWS's own icon
  of that service: the 4 files that \`iconSet/\` holds for such shapes are never shown.
- Every other shape is drawn with the set's picture of the shape most like it. By pack: 2 of Hello pack, 1 of Agents.

What a shape means is on the page of its pack: [The packs](../README.md#the-packs).

<!-- Made from this set's files (superglass-pack.json, iconSet/): change those, then \`npx vitest run src/api/packPages.test.ts -u\` writes this page. -->
`)
  })

  it('says on the page of the set that a new diagram starts with that it does, and leaves out what a set has not: a shape that wears a picture, a shape drawn as a tile, a GRAMMAR.md', () => {
    const { usual: _, ...first } = chalk
    const page = setPage({ ...first, wearing: [], grammar: false })
    expect(page).toContain('- Its id is `chalk`. A new diagram starts with this set.\n')
    expect(page).toContain('\n## What it draws\n\n- It has a picture of its own for 3 shapes, one file a shape: `iconSet/<shape id>.svg`.\n- No set has a picture of a zone:')
    expect(page).not.toMatch(/Every other shape|GRAMMAR|as a tile/)
    expect(setPage({ ...first, made: 2 })).toContain('\n- It draws 2 shapes as a tile in the shape\'s own colour with its sign: each has a sign of its own and no picture in this set.\n')
  })

  it('says nothing of files that are never shown where the set’s folder holds none, and of one such file that it is never shown', () => {
    const page = (notShown: number): string => setPage({ ...chalk, notShown }).replace(/\n */g, ' ')
    expect(page(0)).toContain("is drawn with AWS's own icon of that service. - Every other shape is drawn")
    expect(page(0)).not.toMatch(/never shown|0 files/)
    expect(page(1)).toContain("is drawn with AWS's own icon of that service: the 1 file that `iconSet/` holds for such shapes is never shown. - Every other shape")
  })
})

describe('a page as a terminal prints it', () => {
  const planner: ShapeFacts = { id: 'planner', name: 'Planner', hint: 'Breaks a goal into steps', outline: 'cloud', zone: false, group: 'Agents', starts: true, takesNoPart: false, outcomes: [], words: ['plan'], plain: false }
  const hello: PackFacts = { id: 'hello', name: 'Hello pack', about: 'One shape to try a pack with.', use: 'When a drawing needs a plan.', shapes: [planner], groups: ['Agents'], goesWith: [], alike: [{ id: 'agents', name: 'Agents' }] }
  const chalk: SetFacts = { id: 'chalk', name: 'Chalk', about: 'White lines on a dark board.', usual: { id: 'tiles', name: 'Icon tiles' }, pictures: 3, shown: [{ id: 'planner', name: 'Planner' }], notShown: 1, wearing: [], made: 0, grammar: true }
  const WHOSE_FILES = 'Files in square brackets, and paths that begin builtin/, are in the Superglass folder, which is not always the folder you are in.'

  it('says each paragraph and each item on one line, without the marks of a heading and of bold, without the line that GitHub does not show and without the item that names the command which prints the page: a link to a pack is its name and its folder, the list of the packs is the command that prints it, any other link its words and the file from the repository’s root in square brackets, and the last line says whose folder such a file is in', () => {
    expect(asText(packPage(hello), 'hello', 'superglass')).toBe(`Hello pack

One shape to try a pack with.

When to use it. When a drawing needs a plan.

- Pack \`hello\`: 1 shape, in the category Agents (\`superglass catalogue --group Agents\`). \`--group\` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Hello pack.
- In the advanced UI: the Library, under Hello pack.
- To add a shape by its id: \`superglass add-shape <diagram> --concept planner\`. \`<diagram>\` is a diagram's id or name, or a file; \`superglass new <name>\` makes one.
- As an operation [docs/api.md#operations] from a terminal: \`echo '[{"op":"addShape","concept":"planner"}]' | superglass apply <diagram> -\`.
- With the MCP server: \`get_catalogue\` with \`"pack": "hello"\` answers this pack and \`add_shapes\` adds its shapes (mcp.md [docs/mcp.md]).
- What can be set on one: \`--kind\`, \`--label\`, \`--layer\`, \`--at\`, \`--zone\`, \`--size\`, \`--fill\`, \`--id\`, \`--in\` (\`superglass add-shape --help\` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: Drawing [docs/cli.md#drawing] for the command line, connect [docs/api.md#connect] and addShape [docs/api.md#addshape] for an operation.
- To run a diagram, which sends simulated work through its shapes: \`superglass run <diagram>\` (Factories and scenarios [docs/cli.md#factories-and-scenarios]).
- Packs with shapes of the same category: Agents (\`agents\`).
- A pack of your own: Packs [docs/api.md#packs].
- All packs: \`superglass catalogue --packs\`.

Shapes

- Planner (\`planner\`): Breaks a goal into steps.
  - Outline: cloud. Starts work when a diagram runs. Also found by: plan.

Files in square brackets, and paths that begin builtin/, are in the Superglass folder, which is not always the folder you are in.`)
  })

  it('writes each command as the person types it where they stand: where it begins a span of code and behind a pipe in one, and in no other word of the page', () => {
    const typed = "node '/opt/my $& tools/cli/bin.js'"
    const page = asText(packPage({ ...hello, about: 'One shape to try superglass with.' }), 'hello', typed)
    expect(page).toContain(`(\`${typed} catalogue --group Agents\`)`)
    expect(page).toContain(`- To add a shape by its id: \`${typed} add-shape <diagram> --concept planner\`. \`<diagram>\` is a diagram's id or name, or a file; \`${typed} new <name>\` makes one.`)
    expect(page).toContain(`| ${typed} apply <diagram> -\`.`)
    expect(page).toContain(`(\`${typed} add-shape --help\` says each)`)
    expect(page).toContain(`- All packs: \`${typed} catalogue --packs\`.`)
    expect(page).toContain('\n\nOne shape to try superglass with.\n\n')
    expect(page.replaceAll(typed, 'superglass')).toBe(asText(packPage({ ...hello, about: 'One shape to try superglass with.' }), 'hello', 'superglass'))
    const set = asText(setPage(chalk), 'chalk', 'npx superglass')
    expect(set).toContain("run `npx superglass check <diagram>` afterwards.")
    expect(set).toContain('- From a terminal: `npx superglass catalogue --theme chalk` lists every shape at the size this set draws it.\n')
    expect(set).toContain(`- To switch a diagram to it: \`echo '[{"op":"setSettings","shapeTheme":"chalk"}]' | npx superglass apply <diagram> -\` (setSettings [docs/api.md#setsettings]).`)
  })

  it('leaves the pictures of a set’s page out, and names the file beside the page and the folder of the set’s pictures by their place in the repository', () => {
    const text = asText(setPage(chalk), 'chalk', 'superglass')
    expect(text.split('\n\n').slice(0, 3)).toEqual(['Chalk', 'White lines on a dark board.', expect.stringMatching(/^An icon set changes how the shapes of a diagram look\. .* afterwards\.$/)])
    expect(text).toContain('- How to read its pictures: builtin/chalk/GRAMMAR.md.\n- Its id is `chalk`. A new diagram starts with another set, Icon tiles (`tiles`).\n')
    expect(text).toContain('- It has a picture of its own for 3 shapes, one file a shape: `builtin/chalk/iconSet/<shape id>.svg`.\n')
    expect(text).toContain('the 1 file that `builtin/chalk/iconSet/` holds for such shapes is never shown.')
    expect(text.split('\n\n').slice(-2)).toEqual(['What a shape means is on the page of its pack: `superglass catalogue --packs`.', WHOSE_FILES])
  })

  it('has no mark of a link, of bold, of a heading or of a picture left on any page that ships, keeps every item but the one of a pack’s page that names the command which prints it, names each pack beside its folder, and ends by saying whose folder its files are in', () => {
    const folders = MADE.map(({ file }) => file.split('/')[1])
    const items = (of: string): number => of.split('\n').filter((line) => /^ {0,2}- /.test(line)).length
    for (const { file, text } of MADE) {
      const said = asText(text, file.split('/')[1], 'superglass')
      expect(said.split('\n').filter((line) => /\]\(|\*\*|^#|^<|<img|<!--/.test(line)), file).toEqual([])
      expect(said.split('\n').filter((line) => /^ +[^ -]/.test(line)), file).toEqual([])
      expect(items(said), file).toBe(items(text) - (PAGES.some((page) => page.file === file) ? 1 : 0))
      expect(said, file).not.toContain('prints this page')
      expect(said.endsWith(`\n\n${WHOSE_FILES}`), file).toBe(true)
      const packsNamed = said.split('\n').filter((line) => /^- (?:Packs with shapes of the same|Its id is)/.test(line)).flatMap((line) => [...line.matchAll(/ \(`([a-z0-9-]+)`\)/g)].map(([, folder]) => folder))
      expect(packsNamed.filter((folder) => !folders.includes(folder)), file).toEqual([])
    }
  })
})

describe('a page as the tools answer it', () => {
  const planner: ShapeFacts = { id: 'planner', name: 'Planner', hint: 'Breaks a goal into steps', outline: 'cloud', zone: false, group: 'Agents', starts: true, takesNoPart: false, outcomes: [], words: ['plan'], plain: false }
  const hello: PackFacts = { id: 'hello', name: 'Hello pack', about: 'One shape to try a pack with.', use: 'When a drawing needs a plan.', together: 'A planner stands first.', shapes: [planner], groups: ['Agents'], goesWith: [], alike: [{ id: 'agents', name: 'Agents' }] }
  const chalk: SetFacts = { id: 'chalk', name: 'Chalk', about: 'White lines on a dark board.', usual: { id: 'tiles', name: 'Icon tiles' }, pictures: 3, shown: [{ id: 'planner', name: 'Planner' }], notShown: 4, wearing: [{ pack: 'Hello pack', shapes: 2 }], made: 0, grammar: true }
  const SAYS = { check: 'look at it again', switchTo: 'the tool that changes a setting', packs: 'ask for the list' }

  it('says what the pack is, when to use it, how its shapes go together, the one line on adding a shape that it is handed, and each shape as the page says it: none of the page’s items where no shape runs as an agent', () => {
    expect(packForTools(hello, 'Add one with the tool that adds shapes.')).toBe(`Hello pack

One shape to try a pack with.

When to use it. When a drawing needs a plan.

How the shapes go together. A planner stands first.

Add one with the tool that adds shapes.

Shapes

- Planner (\`planner\`): Breaks a goal into steps.
  - Outline: cloud. Starts work when a diagram runs. Also found by: plan.`)
  })

  it('says what usually goes with an agent of the pack, each by the id it is added as, between how the shapes go together and the line on adding a shape', () => {
    const withAgents: PackFacts = { ...hello, goesWith: [{ host: 'An agent', says: 'Memory', concept: 'long-term-memory', oneOfSeveral: false }, { host: 'An agent', says: 'Trigger', concept: 'trigger', oneOfSeveral: true }] }
    expect(packForTools(withAgents, 'Add one.').split('\n\n').slice(3, 6)).toEqual(['How the shapes go together. A planner stands first.', 'An agent here usually goes with: Memory (`long-term-memory`), a trigger (`trigger`).', 'Add one.'])
  })

  it('says of a pack whose shapes no icon set has a picture of that they are plain outlines, with no link, before the line on adding a shape: the sentence that a set’s answer sends an agent to', () => {
    const box: ShapeFacts = { ...planner, id: 'box', name: 'Box', plain: true }
    const outlines: PackFacts = { ...hello, shapes: [box, { ...box, id: 'card', name: 'Card' }, { ...box, id: 'frame', name: 'Frame', zone: true }] }
    expect(packForTools(outlines, 'Add one.').split('\n\n').slice(3, 6)).toEqual(['How the shapes go together. A planner stands first.', 'These 3 look the same in every icon set: 2 are plain outlines with their names, and no set has a picture of the zone.', 'Add one.'])
    expect(packForTools(hello, 'Add one.')).not.toContain('plain outlines')
    const c4 = PACKS.find((pack) => pack.id === 'c4')
    expect(c4 === undefined ? [] : packForTools(c4, 'Add one.').split('\n\n').filter((part) => part.includes('plain outlines'))).toEqual(['These 10 look the same in every icon set: 8 are plain outlines with their names, and no set has a picture of the 2 zones.'])
  })

  it('says what the set looks like, what a switch does with the check that it is handed, the set’s id, how a diagram is switched to it as it is handed, and what the set draws: no picture, no file, and none of the page’s other items', () => {
    expect(setForTools(chalk, SAYS)).toBe(`Chalk

White lines on a dark board.

An icon set changes how the shapes of a diagram look. A diagram has one set at a time. Switching it redraws every shape and keeps every name, line and place. A shape's size can change with its picture: look at it again afterwards.

- Its id is \`chalk\`. A new diagram starts with another set, Icon tiles (\`tiles\`).
- To switch a diagram to it: the tool that changes a setting.

What it draws

- It has a picture of its own for 3 shapes.
- No set has a picture of a zone: a zone looks the same in every set. A shape that its pack's page calls a plain outline is drawn as that outline, with its name, and one that the page calls its own picture as that picture. A shape that stands for an AWS service, or for a part of one, is drawn with AWS's own icon of that service.
- Every other shape is drawn with the set's picture of the shape most like it. By pack: 2 of Hello pack.

What a shape means is on the page of its pack: ask for the list.`)
  })

  it('holds no command of a terminal and no file for any pack or set that ships: each span of code is an id, and no square bracket stands in it', () => {
    const answers = [...PACKS.map((pack) => packForTools(pack, 'Add one.')), ...SETS.map((one) => setForTools(one, SAYS))]
    expect(answers).toHaveLength(MADE.length - ROWS_PAGES.length)
    for (const answer of answers) {
      const [title] = answer.split('\n')
      expect((answer.match(/`[^`]*`/g) ?? []).filter((span) => !/^`[a-z0-9-]+`$/.test(span)), title).toEqual([])
      expect(answer.split('\n').filter((line) => /[[\]]|README\.md|GRAMMAR\.md|\.svg\b|builtin\/|iconSet|docs\/|^#|\*\*|<img|<!--/.test(line)), title).toEqual([])
    }
  })
})

describe('the list of builtin/README.md, whatever it lists', () => {
  it('names the packs of shapes with their counts and then the icon sets, each by its page, its folder and its sentence', () => {
    const tools: PackFacts = { id: 'tools', name: 'Tools', about: 'What agents work with.', shapes: [], groups: [], goesWith: [], alike: [] }
    const chalk: SetFacts = { id: 'chalk', name: 'Chalk', about: 'White lines on a dark board.', pictures: 3, shown: [], notShown: 0, wearing: [], made: 0, grammar: false }
    expect(packsList([tools], [chalk])).toBe('- [Tools](tools/README.md) (`tools`, 0 shapes): What agents work with.\n- [Chalk](chalk/README.md) (`chalk`, icon set): White lines on a dark board.')
  })

  it('ends with the notice of each pack that says one, under a blank line after the last icon set', () => {
    const tools: PackFacts = { id: 'tools', name: 'Tools', about: 'What agents work with.', notice: 'Tools is a trademark of its owner.', shapes: [], groups: [], goesWith: [], alike: [] }
    const chalk: SetFacts = { id: 'chalk', name: 'Chalk', about: 'White lines on a dark board.', pictures: 3, shown: [], notShown: 0, wearing: [], made: 0, grammar: false }
    expect(packsList([tools], [chalk]).split('\n').slice(-3)).toEqual(['- [Chalk](chalk/README.md) (`chalk`, icon set): White lines on a dark board.', '', 'Tools is a trademark of its owner.'])
  })
})

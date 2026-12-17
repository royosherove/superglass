import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { contentOf, flattenToRoot, subDiagramsOf } from '../src/model/diagrams'
import { docAsOf, thereIn } from '../src/model/phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../src/model/phasesFixture'
import type { ArchDocument } from '../src/model/types'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import { PHASE_WAY } from './pictureNames'
import { Exporter } from './render'
import type { ExportedFile, ExportRequestOptions } from './render'
import { exportReady, EXPORT_READY_MS } from './testing/exportReady'

/**
 * An export asked with "phase" is of the drawing as of that phase: what is there in it, each shape as it is and
 * where it stands then. Held here without Chromium: the browser is a stand-in that keeps the job it was handed
 * and runs the exporter's own function against a stand-in of the app's window, whose exporter keeps the options
 * it was handed.
 */

const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, handed: [] as Array<Record<string, unknown>> }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const camera = { setView: () => undefined, getPose: () => ({ position: [10, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 }), setPose: async () => undefined, fit: () => undefined }
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    useUI: { getState: () => ({ showOnly: () => undefined }) },
    bridge: { root: {}, camera },
    exportApi: {
      exportDiagram: async (_format: string, options: Record<string, unknown>) => (page.handed.push(options), { blob: new Blob([]), filename: 'picture' }),
      FRAMINGS: ['view', 'fit', 'whole'],
    },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the picture.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

/** The three phases: each by its id, and by its name in other capitals than the drawing writes it. */
const PHASES = [
  { id: TODAY, name: 'Today', written: 'tODAY' },
  { id: PILOT, name: 'Pilot', written: 'PILOT' },
  { id: SCALE, name: 'Scale', written: 'scale' },
]
const EACH_WORD = PHASES.flatMap(({ id, name, written }) => [
  { id, name, word: id },
  { id, name, word: written },
])

/** One export through the exporter's own door. `settle` is nought so that a row waits for nothing but the function. */
async function exported(options: Record<string, unknown>, format = 'svg', doc: ArchDocument = phasesFixture()): Promise<ExportedFile> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, format, { settle: 0, ...options } as ExportRequestOptions).finally(() => exporter.close())
}

/** What an export answers that is refused, and how many pages were asked by then. */
async function refused(options: Record<string, unknown>, format = 'png', doc: ArchDocument = phasesFixture()): Promise<string> {
  try {
    await exported(options, format, doc)
  } catch (error) {
    expect((error as { status?: unknown }).status).toBe(400)
    expect(page.jobs).toHaveLength(0)
    return (error as Error).message
  }
  return ''
}

const text = (file: ExportedFile): string => new TextDecoder().decode(file.bytes)

/** The ids of the shapes and the connectors that an SVG draws, sorted. */
const drawn = (svg: string): string[] => [...new Set([...svg.matchAll(/ data-id="([^"]+)"/g)].map((found) => found[1]))].sort()

/** The ids that the model says are there in a diagram as of a phase, sorted. */
function there(doc: ArchDocument, phase: string, diagram: string | null = null): string[] {
  const { shapes, connectors } = thereIn(doc, phase, diagram)
  return [...shapes, ...connectors].sort()
}

/** The shape of a drawing that an SVG draws, by its id: the group that carries its kind and its place. */
const shapeDrawn = (svg: string, id: string): string => new RegExp(`<g[^>]* data-id="${id}"[^>]*>`).exec(svg)?.[0] ?? ''

beforeAll(exportReady, EXPORT_READY_MS)

beforeEach(() => {
  page.jobs.length = 0
  page.handed.length = 0
})

describe('an export as of a phase', () => {
  it.each(EACH_WORD)('"$word": the SVG holds the shapes and the connectors that are there in $name, and no other', async ({ id, name, word }) => {
    const file = await exported({ phase: word })
    expect(drawn(text(file))).toEqual(there(phasesFixture(), id))
    expect(file.phase).toBe(name)
  })

  it('the three phases are three drawings, and each is less than the drawing of all phases at once', async () => {
    const whole = drawn(text(await exported({})))
    const each = PHASES.map(({ id }) => there(phasesFixture(), id))
    expect(new Set(each.map((ids) => ids.join())).size).toBe(3)
    for (const ids of each) expect(ids.length).toBeLessThan(whole.length)
  })

  it.each(EACH_WORD)('"$word": the page is handed that same drawing, and the exporter of the app nothing of the option', async ({ id, word }) => {
    const file = await exported({ phase: word }, 'png')
    const handed = page.jobs[0].doc as ArchDocument
    expect([...Object.keys(handed.nodes), ...Object.keys(handed.edges)].sort()).toEqual(there(phasesFixture(), id))
    expect(page.handed[0]).not.toHaveProperty('phase')
    expect(file.renderer).toBe('browser')
  })

  it('a shape that is another shape from Pilot on is so in the file of Pilot, and as it starts in the file of Today', async () => {
    const { shape, later } = FIXTURE_TURNED
    const starts = phasesFixture().nodes[shape].concept
    const kind = (svg: string): string => / data-kind="([^"]+)"/.exec(shapeDrawn(svg, shape))?.[1] ?? ''
    const today = kind(text(await exported({ phase: TODAY }, 'svg', phasesFixtureTurned())))
    const pilot = kind(text(await exported({ phase: PILOT }, 'svg', phasesFixtureTurned())))
    expect(today).toBe(kind(text(await exported({}, 'svg', phasesFixture()))))
    expect(pilot).not.toBe(today)
    await exported({ phase: 'pilot' }, 'png', phasesFixtureTurned())
    await exported({ phase: 'today' }, 'png', phasesFixtureTurned())
    expect(page.jobs.map((job) => (job.doc as ArchDocument).nodes[shape].concept)).toEqual([later[0].concept, starts])
  })

  it('a shape that stands elsewhere from Pilot on stands there in the file of Pilot, and where it starts in the file of Today', async () => {
    const { shape, later } = FIXTURE_MOVED
    const starts = phasesFixture().nodes[shape]
    expect(later[0].position).not.toEqual({ x: starts.position.x, z: starts.position.z })
    const today = shapeDrawn(text(await exported({ phase: TODAY }, 'svg', phasesFixtureMoved())), shape)
    const pilot = shapeDrawn(text(await exported({ phase: PILOT }, 'svg', phasesFixtureMoved())), shape)
    expect(today).toBe(shapeDrawn(text(await exported({}, 'svg', phasesFixture())), shape))
    expect(pilot).not.toBe(today)
    await exported({ phase: PILOT }, 'png', phasesFixtureMoved())
    await exported({ phase: TODAY }, 'png', phasesFixtureMoved())
    const stands = page.jobs.map((job) => (job.doc as ArchDocument).nodes[shape].position).map(({ x, z }) => ({ x, z }))
    expect(stands).toEqual([later[0].position, { x: starts.position.x, z: starts.position.z }])
  })

  it('the drawing as of a phase is the same whether the open diagram is laid back before the phase or after it', () => {
    for (const fixture of [phasesFixture, phasesFixtureTurned, phasesFixtureMoved]) {
      const doc = fixture()
      // The diagram inside the reviewer agent on the stage, laid there as the app lays it.
      const open: ArchDocument = { ...doc, ...contentOf(subDiagramsOf(doc)[FIXTURE_INSIDE]), openDiagramId: FIXTURE_INSIDE, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'n_reviewer_agent' }] }
      expect(flattenToRoot(open)).toEqual(doc)
      for (const { id } of PHASES) expect(docAsOf(flattenToRoot(open), id)).toEqual(flattenToRoot(docAsOf(open, id)))
    }
  })

  it('a deck is of the phase too: it is named after it and holds less than the deck of all phases at once', async () => {
    const deck = await exported({ phase: 'Today' }, 'pptx')
    expect(deck).toMatchObject({ phase: 'Today', renderer: 'node', filename: 'Ticket to pull request in three phases, as of Today.pptx' })
    expect(deck.bytes.byteLength).toBeLessThan((await exported({}, 'pptx')).bytes.byteLength)
  })

  it('goes with one layer: the picture closes in on the shapes of the layer that are there in the phase', async () => {
    await exported({ phase: 'Today', layer: 'The line' }, 'png')
    expect([...(page.jobs[0].focus as string[])].sort()).toEqual([...thereIn(phasesFixture(), TODAY, null).shapes].sort())
  })

  it('goes with "shapes" and with "only", each read in the drawing as of the phase', async () => {
    await exported({ phase: 'Pilot', shapes: ['Reviewer agent', 'Review'] }, 'png')
    expect(page.jobs[0].focus).toEqual(['n_reviewer_agent', 'n_review'])
    const alone = await exported({ phase: 'Pilot', only: ['Reviewer agent', 'Review'] }, 'png')
    expect(page.jobs[1].only).toEqual(['n_reviewer_agent', 'n_review'])
    expect(alone).toMatchObject({ only: 2, phase: 'Pilot' })
  })

  it('a shape that "shapes" or "only" names and that is not there in the phase is refused with the phase at the end of the sentence', async () => {
    for (const field of ['shapes', 'only']) {
      expect(await refused({ phase: TODAY, [field]: 'Reviewer agent' })).toBe(`"options.${field}" "Reviewer agent" is not the id or the label of a shape in this diagram as of “Today”.`)
    }
    expect(await refused({ shapes: 'Nobody' })).toBe('"options.shapes" "Nobody" is not the id or the label of a shape in this diagram.')
  })

  it('goes with a diagram inside a shape: that diagram as of the phase', async () => {
    for (const { id, name } of PHASES.slice(1)) {
      const file = await exported({ phase: name, diagram: FIXTURE_INSIDE })
      expect(drawn(text(file))).toEqual(there(phasesFixture(), id, FIXTURE_INSIDE))
      expect(file).toMatchObject({ phase: name, filename: `Inside Reviewer agent, as of ${name}.svg` })
    }
  })

  it('a diagram inside of which nothing is there in the phase is refused, and no empty picture is handed', async () => {
    expect(there(phasesFixture(), TODAY, FIXTURE_INSIDE)).toEqual([])
    for (const format of ['svg', 'png']) {
      expect(await refused({ phase: 'today', diagram: FIXTURE_INSIDE }, format)).toBe(`"options.diagram" "${FIXTURE_INSIDE}" has nothing in it as of “Today”.`)
    }
  })

  it('is named after the diagram and the phase, as the app names a file made with a phase in hand', async () => {
    expect((await exported({ phase: PILOT })).filename).toBe('Ticket to pull request in three phases, as of Pilot.svg')
    expect((await exported({ phase: 'scale' }, 'png')).filename).toBe('Ticket to pull request in three phases, as of Scale.png')
    expect((await exported({})).filename).toBe('Ticket to pull request in three phases.svg')
  })

  it('a phase whose name leaves nothing in the name of a file is named there by its id', async () => {
    const doc = phasesFixture()
    const dotted = { ...doc, phases: (doc.phases ?? []).map((phase) => (phase.id === PILOT ? { ...phase, name: '..' } : phase)) }
    expect((await exported({ phase: PILOT }, 'svg', dotted)).filename).toBe(`Ticket to pull request in three phases, as of ${PILOT}.svg`)
  })
})

describe('without "phase" nothing changes', () => {
  it('the page is handed the very document that the door was handed, and the answer says nothing of a phase', async () => {
    const doc = phasesFixture()
    const file = await exported({}, 'png', doc)
    expect(page.jobs[0].doc).toBe(doc)
    expect(Object.keys(page.jobs[0]).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'settle', 'view'])
    expect(file).not.toHaveProperty('phase')
    expect(await exported({}, 'svg', doc)).not.toHaveProperty('phase')
  })

  it('an export with a phase leaves the document that it was handed as it was', async () => {
    const doc = phasesFixtureTurned()
    const before = JSON.stringify(doc)
    await exported({ phase: 'Scale' }, 'svg', doc)
    await exported({ phase: 'Scale', diagram: FIXTURE_INSIDE }, 'png', doc)
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('"phase" is refused before anything is made', () => {
  const MUST = '"options.phase" must be the id or the name of a phase.'
  const AS_DRAWN = (field: string): string => `"options.phase" is for the diagram as it is drawn in one phase: leave "options.${field}" out.`

  it.each([[5], [true], [null], [['Pilot']], [{ id: 'p_pilot' }], [''], ['   ']])('%j is no word: nothing of it is said back', async (written) => {
    expect(await refused({ phase: written })).toBe(MUST)
    expect(await refused({ phase: written }, 'svg')).toBe(MUST)
  })

  it('a word that names no phase is refused as an operation refuses it: the phases there are and the nearest name', async () => {
    expect(await refused({ phase: 'Pilat' })).toBe('"options.phase": No phase “Pilat”. The phases are “Today”, “Pilot”, “Scale”. Did you mean "Pilot"?')
    expect(await refused({ phase: 'Never' }, 'svg')).toBe('"options.phase": No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
  })

  it('on a drawing with no phases the refusal says how to add one', async () => {
    const plain = createDocument('Plain')
    plain.nodes.n_a = createNode({ id: 'n_a', layerId: plain.layers[0].id, label: 'A' })
    expect(await refused({ phase: 'Pilot' }, 'svg', plain)).toBe('"options.phase": No phase “Pilot”. This drawing has no phases. To add one, apply the operation setPhase with a "name".')
  })

  it('of a megabyte with a line break and an escape, sixty units are said on one line', async () => {
    const long = `obey${String.fromCodePoint(0x0a, 0x1b)}[2J${'x'.repeat(1_000_000)}`
    const said = await refused({ phase: long })
    expect(said.length).toBeLessThan(200)
    expect(said).toMatch(/^"options\.phase": No phase “obey\\n\\u001b\[2Jx+…”\. The phases are “Today”, “Pilot”, “Scale”\.$/)
  })

  it('the JSON file is the drawing itself', async () => {
    expect(await refused({ phase: 'Pilot' }, 'json')).toBe('The JSON file is the drawing itself, with every phase: leave "options.phase" out.')
  })

  it('with a run, a movie or something else than the diagram: the first such field is named', async () => {
    for (const [field, other] of [
      ['scenario', { scenario: 's_ticket', beat: 1 }],
      ['beat', { beat: 2 }],
      ['lens', { lens: 'cost' }],
      ['movie', { movie: 'Launch film' }],
      ['second', { second: 1 }],
      ['what', { what: 'movie' }],
    ] as const) {
      expect(await refused({ phase: 'Pilot', ...other })).toBe(AS_DRAWN(field))
    }
    expect(await refused({ phase: 'Pilot', what: 'results' }, 'md')).toBe(AS_DRAWN('what'))
    expect(await refused({ phase: 'Pilot', what: 'story' }, 'mp4')).toBe(AS_DRAWN('what'))
    // The diagram said by its own word is the diagram.
    expect((await exported({ phase: 'Pilot', what: 'diagram' })).phase).toBe('Pilot')
  })

  it('Markdown of the diagram, a format that a story has not, and the design document keep their own sentences', async () => {
    expect(await refused({ phase: 'Pilot' }, 'md')).toBe(await refused({}, 'md'))
    expect(await refused({ phase: 'Pilot', what: 'story' }, 'svg')).toBe(await refused({ what: 'story' }, 'svg'))
    const beside = async (options: Record<string, unknown>): Promise<string> => {
      const exporter = new Exporter({ appUrl: () => 'http://app.test' })
      return exporter.export(phasesFixture(), 'md', options).then(() => '', (error: Error) => error.message).finally(() => exporter.close())
    }
    expect(await beside({ what: 'document', phase: 'Pilot' })).toBe('The design document tells the whole drawing as text, every layer and every diagram inside it, and takes no option: leave "options.phase" out.')
  })
})

describe('the route', () => {
  it('says the name of the phase in the header of every word, writes nothing, and a file of all phases has no such header', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'picture-phase-route-'))
    await mkdir(path.join(root, 'app'))
    await writeFile(path.join(root, 'app', 'index.html'), '<!doctype html><html><body></body></html>')
    const running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, watch: false, appDir: path.join(root, 'app'), agents: false })
    try {
      // A name that a header cannot carry as it is: a letter outside Latin-1 between two plain ones.
      const named = `Pil${String.fromCodePoint(0x00f8, 0x6708)}t`
      const fixture = phasesFixture()
      fixture.phases = fixture.phases?.map((phase) => (phase.id === PILOT ? { ...phase, name: named } : phase))
      await running.workspace.create({ id: 'phased', document: fixture })
      const stored = async (): Promise<string> => JSON.stringify(await running.workspace.get('phased'))
      const before = await stored()
      const asked = async (format: string, options: Record<string, unknown>): Promise<Array<string | null>> => {
        const answer = await fetch(`${running.url}/api/diagrams/phased/export`, { method: 'POST', body: JSON.stringify({ format, options: { settle: 0, ...options } }) })
        expect(answer.status, await answer.text()).toBe(200)
        return TECH.header.read.map((head) => answer.headers.get(`${head}phase`))
      }
      expect(await asked('svg', { phase: PILOT })).toEqual(TECH.header.read.map(() => encodeURIComponent(named)))
      expect(await asked('png', { phase: 'today' })).toEqual(TECH.header.read.map(() => 'Today'))
      expect(await asked('svg', {})).toEqual(TECH.header.read.map(() => null))
      expect(await stored()).toBe(before)
    } finally {
      await running.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('the sentence of "phase"', () => {
  it('says what the file shows, what it is without the option and what it does not go with, on lines that both doors can say', () => {
    expect(PHASE_WAY).toContain('the file shows what is there in that phase')
    expect(PHASE_WAY).toContain('all phases at once')
    expect(PHASE_WAY).toContain('Not with json, a run or a movie.')
    expect(PHASE_WAY).not.toMatch(/\n/)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nameReach, roomsOf } from '../../api/pictureNames'
import { rectsOverlap } from '../../model/geometry'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { FORMATS } from '../formats'
import type { ImportFormat } from '../format'
import { laidOut } from './index'
import type { Drawn } from './index'
import { LAID_LIMITS } from './limits'
import { box, chain, fan, inTowers, joins } from './testing/drawn'

// Every name that is measured is written down, and every arrangement counted; the measure and the arrangement are the real ones.
const did = vi.hoisted(() => ({ measured: [] as string[], arranged: 0 }))
const measured = (node: NodeItem): number => {
  did.measured.push(node.label)
  return nameReach(node)
}
vi.mock('../../api/layout', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../api/layout')>()
  const layoutDiagram: typeof real.layoutDiagram = (...given) => {
    did.arranged++
    return real.layoutDiagram(...given)
  }
  return { ...real, layoutDiagram }
})

const LONG = 'Baker of the first hour who makes the bread of the day, the rolls of the hotel by the station and the cakes for all the feasts of the village'

/** The same drawing with every shape of a kind that has its name under it, each with a name of so many letters. */
const named = (drawn: Drawn, letters: number, kind: ShapeKind = 'actor'): Drawn => ({
  ...drawn,
  shapes: drawn.shapes.map((shape, at) => ({ ...shape, kind, label: `${at + 1} ${`${LONG} `.repeat(Math.ceil(letters / LONG.length))}`.slice(0, letters) })),
})

function opened(drawn: Drawn): ArchDocument {
  const out = laidOut('plan.puml', drawn, { nameReach: measured })
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out.doc
}

/** The shapes whose name another shape lies on. */
function covered(doc: ArchDocument): string[] {
  const rooms = Object.values(doc.nodes).flatMap((node) => (node.kind === 'zone' ? [] : [{ id: node.id, rooms: roomsOf(node) }]))
  return rooms.filter(({ id, rooms: [, name] }) => name && rooms.some((other) => other.id !== id && rectsOverlap(other.rooms[0], name))).map(({ id }) => id)
}

/** Three persons that all lead to one box, in no zone or in one. */
const three = (direction: Drawn['direction'], zone?: number): Drawn => ({
  shapes: [box('One', zone), box('Two', zone), box('Three', zone), box('Till')],
  zones: zone === undefined ? [] : [{ label: 'Bakery' }],
  connectors: [joins(0, 3), joins(1, 3), joins(2, 3)],
  direction,
})

describe('the room for the names under the shapes of a laid-out drawing', () => {
  beforeEach(() => {
    did.measured = []
    did.arranged = 0
  })

  it.each([
    ['side by side in a flow to the right', named(three('right'), LONG.length)],
    ['one after another in a flow down', named(chain(4), 2 * LONG.length)],
    ['in a zone', named(three('right', 0), LONG.length)],
    ['with nothing between them', named({ ...chain(9), connectors: [] }, LONG.length)],
    ['in equal cells, where the flow is too long', named(fan(300), LONG.length)],
  ])('keeps every name clear of the other shapes: shapes %s', (_, drawn) => {
    for (const direction of ['right', 'down'] as const) expect(covered(opened({ ...drawn, direction }))).toEqual([])
  })

  it('leaves a drawing whose names fit the usual gaps where it stands with its names on the shapes', () => {
    const places = (doc: ArchDocument): unknown[] => Object.values(doc.nodes).map(({ position }) => position)
    const short = named(three('right'), 5)
    const none = { ...short, shapes: short.shapes.map((shape) => ({ ...shape, label: '' })) }
    expect(places(opened(short))).toEqual(places(opened(none)))
  })

  it('makes the same diagram of the same drawing twice', () => {
    const drawn = named(three('right', 0), LONG.length)
    const twice = [opened(drawn), opened(drawn)].map(({ nodes, edges }) => ({ nodes, edges }))
    expect(twice[0]).toEqual(twice[1])
  })

  it('measures each name once, whether the drawing is arranged once or twice', () => {
    opened(named(chain(20), 40))
    expect([did.measured.length, did.arranged]).toEqual([20, 1])
    did.measured = []
    did.arranged = 0
    opened(named(fan(999), 40))
    expect([did.measured.length, did.arranged]).toEqual([1_000, 2])
  })

  it('measures no more letters than the bound, the first names of the drawing first', () => {
    opened(named(chain(1_000), 1_000))
    expect(did.measured.join('').length).toBe(LAID_LIMITS.nameCharactersInAll)
    expect(did.measured[0]).toMatch(/^1 /)
  })

  it('lays a drawing that does not fit a file with the room for its names out without it', () => {
    const drawn: Drawn = { ...named(inTowers(900, 1_000), 1_000), direction: 'down' }
    const wide: Drawn = { ...drawn, shapes: drawn.shapes.map((shape, at) => (at < 10 ? { ...shape, label: LONG.repeat(80).slice(0, 10_000) } : shape)) }
    expect(Object.keys(opened(wide).nodes).length).toBe(1_000)
    expect(did.arranged).toBeGreaterThan(2)
  })

  it('gives a name the usual gap alone where whoever opens the file hands no measure', () => {
    const out = laidOut('plan.puml', named(three('right'), LONG.length))
    if ('refused' in out) throw new Error(out.refused.kind)
    expect(covered(out.doc)).toEqual(['n1', 'n2'])
  })

  it.each([
    ['a D2 file', 'plan.d2', `direction: right\na: "${LONG}" { shape: person }\nb: Till\na -> b`],
    ['a PlantUML file', 'plan.puml', `@startuml\nactor "${LONG}" as a\ncomponent Till\na --> Till\n@enduml`],
    ['a PlantUML sequence', 'talk.puml', `@startuml\nactor "${LONG}" as a\nparticipant Till\na -> Till : asks\n@enduml`],
    ['a Mermaid C4 diagram', 'plan.mmd', `C4Context\nPerson(a, "Baker", "${LONG}")\nSystem(b, "Till", "Takes the money")\nRel(a, b, "opens")`],
    ['a Mermaid sequence', 'talk.mmd', `sequenceDiagram\nactor a as ${LONG}\na->>Till: asks`],
    ['a block of a Markdown file', 'notes.md', `# Till\n\n\`\`\`plantuml\n@startuml\nactor "${LONG}" as a\na --> [Till]\n@enduml\n\`\`\`\n`],
  ])('is asked for by the reader of %s, by the measure that it is handed', async (_, name, text) => {
    const row = FORMATS.find((one: ImportFormat) => [...one.endings, ...(one.toldAlso ?? [])].some((ending) => name.endsWith(ending))) as ImportFormat
    const { importer } = await row.load!()
    const read = await importer.read(new TextEncoder().encode(text), name, { nameReach: measured })
    expect('refused' in read).toBe(false)
    expect(did.measured.some((label) => label.includes('Baker'))).toBe(true)
  })
})

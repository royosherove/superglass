import type { ArchDocument, NodeFactory } from '../../model/types'
import { NAME } from '../../name.mjs'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { DiagramBuilder, LinkSpec } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { addFastLaneInside, addOldWayInside } from './howArch3dIsBuiltInside'
import { FAST_LANE_STORIES, OLD_WAY_STORIES } from './howArch3dIsBuiltStories'
import type { Story } from './howArch3dIsBuiltStories'
import { FAST_LANE_WORDS, OLD_WAY_WORDS } from './howArch3dIsBuiltWords'
import { call, DAY, handOff, MINUTE, on, relation } from './kit'

/**
 * How Superglass itself is built, drawn twice on one grid: the old way, as it stood on its last night, and the fast
 * lane that replaced it. One function draws both, so that what both have stands at the same place, and a person
 * who flips between the two sees what stayed, what went and what came.
 *
 * THE GRID. Five columns 240 apart and three bands 300 apart. Each band is a layer: the owner in the north, the
 * agents in the middle, the checks and the main branch in the south. The road reads like two lines of text: it
 * starts at the owner, runs east along the agents, returns west along a lane, runs east along the checks and
 * ends at the main branch. From there it goes up the east side to what the owner reads, and a dotted line along
 * the top brings it back to the owner.
 *
 * STREETS AND LANES. Every bend is on a street (north to south: x = -600, -360, -120, 120, 360, 600) or on a
 * lane (east to west: z = -400 north of everything; -210, -170, -130 and -90 between the owner and the agents;
 * 140, 180 and 210 between the agents and the checks), or on the middle of a shape it joins; where one line
 * arrives at the side that another leaves by, one of the two stands beside the middle. So no two lines
 * that share no shape run along one line, and none touches the south side of a shape, where its name hangs.
 * The fast lane's one loop has no bend point: it stands at the west side of its shape, which no line uses.
 *
 * WHAT IS STORED. Every figure a shape stores is one of the project's own records (a median, a count), and it
 * shows under its shape in Build. Nothing costs anything here: the two drawings say no money. One line of each
 * is the drawing's own and no record: the way out of the builders for a piece that has come back too often, so
 * that a run ends.
 *
 * A run is the app's built-in working day: the two examples have no load and no what-if of their own.
 *
 * DEPTH. Two shapes of each drawing open a diagram inside that explains and takes no part in a run, and every
 * shape and every line that says something shows a few sentences when a person asks (howArch3dIsBuiltWords.ts).
 */

/** Which of the two drawings. */
type Way = 'old' | 'fast'

/** Column centres, west to east. */
const COLUMNS = [-480, -240, 0, 240, 480] as const
/** The row of each band: a layer of its own. */
const ROWS = { owner: -300, agents: 0, checks: 300 } as const

/** A shape of a drawing: its place on the grid, and what it stores for a run where its concept says otherwise. */
interface Station {
  key: string
  concept: string
  label: string
  band: keyof typeof ROWS
  /** 0 to 4, west to east. */
  column: number
  factory?: Partial<NodeFactory>
}

/** A connector of a drawing: the keys of the two shapes it joins, and how it is drawn. */
type Line = readonly [from: string, to: string, spec: LinkSpec]

interface Drawing {
  name: string
  stations: readonly Station[]
  lines: readonly Line[]
  stories: readonly Story[]
  /** Adds its diagrams inside, and says which shapes open them. */
  inside: (d: DiagramBuilder) => void
  /** What its shapes and lines say when a person asks. */
  words: readonly Explained[]
}

const OLD_WAY: Drawing = {
  name: `How ${NAME.display} was built: the old way`,
  stations: [
    { key: 'owner', concept: 'product-person', label: 'Owner', band: 'owner', column: 0, factory: { hours: 'always', every: 134 * MINUTE } },
    { key: 'at_rest', concept: 'wait', label: 'At rest', band: 'owner', column: 1, factory: { takes: 8.6 * DAY } },
    { key: 'notes', concept: 'inbox', label: 'Notes to owner', band: 'owner', column: 4 },
    { key: 'lead', concept: 'chief-of-staff', label: 'Lead', band: 'agents', column: 0, factory: { takes: 2 * MINUTE, makes: 'task', cost: 0, tokens: 0 } },
    { key: 'scouts', concept: 'spawn-sub-agents', label: 'Scouts', band: 'agents', column: 1, factory: { takes: 53 * MINUTE, cost: 0, tokens: 0 } },
    { key: 'builders', concept: 'ephemeral-agent', label: 'Builders', band: 'agents', column: 2, factory: { takes: 78 * MINUTE, workers: 12, laps: 4, makes: 'change', cost: 0, tokens: 0, flaws: 0 } },
    { key: 'look', concept: 'verifier-agent', label: 'Look', band: 'agents', column: 3, factory: { takes: 45 * MINUTE, outcomes: { passed: 9 / 13, failed: 4 / 13 }, workers: 0, cost: 0, tokens: 0 } },
    { key: 'batch', concept: 'batch', label: 'Batch', band: 'checks', column: 0, factory: { gathers: 8, patience: 53 * MINUTE } },
    { key: 'pre_check', concept: 'ci-pipeline', label: 'Pre-check', band: 'checks', column: 1, factory: { takes: 107 * MINUTE, workers: 1, outcomes: { passed: 1 } } },
    { key: 'long_check', concept: 'ci-pipeline', label: 'Long check', band: 'checks', column: 2, factory: { takes: 107 * MINUTE, workers: 1, outcomes: { passed: 1 } } },
    { key: 'landing', concept: 'agent-step', label: 'Landing\nby hand', band: 'checks', column: 3, factory: { takes: 15 * MINUTE, makes: 'release', cost: 0, tokens: 0, flaws: 0 } },
    { key: 'main', concept: 'source-control', label: 'Main branch', band: 'checks', column: 4 },
  ],
  lines: [
    ['owner', 'lead', linkSpec(handOff, { from: 'w', to: 'w', via: [[-600, -300], [-600, 0]] })],
    ['lead', 'scouts', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['lead', 'at_rest', linkSpec(handOff, { label: 'rests', from: 'n', to: 'w', via: [[-480, -130], [-360, -130], [-360, -300]], factory: { share: 0.42 } })],
    ['scouts', 'builders', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['builders', 'look', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['look', 'builders', linkSpec(on('failed', 'warn', 'not through'), { from: 'n', to: 'n', toOffset: 0.3, via: [[240, -130]] })],
    ['look', 'batch', linkSpec(on('passed', 'plain', 'through'), { from: 'e', to: 'n', via: [[360, 0], [360, 180], [-480, 180]] })],
    ['batch', 'pre_check', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['pre_check', 'long_check', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['long_check', 'landing', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['landing', 'main', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['main', 'notes', linkSpec(handOff, { label: 'tells', from: 'e', to: 'e', via: [[600, 300], [600, -300]], factory: { carries: 'message' } })],
    ['notes', 'owner', linkSpec(relation, { label: 'tries main', from: 'n', to: 'n', via: [[480, -400], [-480, -400]] })],
    ['builders', 'lead', linkSpec(relation, { label: 'asks, waits', from: 'n', to: 'n', via: [[0, -90], [-480, -90]] })],
    // The drawing's own bound, so that a run ends: no record says that a piece ever rested after four looks.
    ['builders', 'at_rest', linkSpec(on('gaveUp', 'bad', 'gave up'), { from: 'n', to: 'e', via: [[0, -170], [-120, -170], [-120, -300]] })],
  ],
  stories: OLD_WAY_STORIES,
  inside: addOldWayInside,
  words: OLD_WAY_WORDS,
}

const FAST_LANE: Drawing = {
  name: `How ${NAME.display} is built: the fast lane`,
  stations: [
    { key: 'owner', concept: 'product-person', label: 'Owner', band: 'owner', column: 0, factory: { hours: 'always', every: 52 * MINUTE } },
    { key: 'whats_new', concept: 'inbox', label: 'What is new', band: 'owner', column: 4 },
    { key: 'lead', concept: 'chief-of-staff', label: 'Lead', band: 'agents', column: 0, factory: { takes: 2 * MINUTE, makes: 'task', cost: 0, tokens: 0 } },
    { key: 'scouts', concept: 'spawn-sub-agents', label: 'Scouts', band: 'agents', column: 1, factory: { takes: 30 * MINUTE, cost: 0, tokens: 0 } },
    { key: 'builders', concept: 'ephemeral-agent', label: 'Builders', band: 'agents', column: 2, factory: { takes: 49 * MINUTE, workers: 15, laps: 3, makes: 'change', cost: 0, tokens: 0, flaws: 0 } },
    { key: 'readers', concept: 'reviewer-agent', label: 'Safety\nreaders', band: 'agents', column: 3, factory: { takes: 45 * MINUTE, outcomes: { approved: 56 / 84, changed: 28 / 84 }, workers: 6, cost: 0, tokens: 0 } },
    { key: 'line', concept: 'merge-queue', label: 'Line', band: 'checks', column: 0, factory: { takes: 0, outcomes: { passed: 1 } } },
    { key: 'check', concept: 'ci-pipeline', label: 'Short check', band: 'checks', column: 1, factory: { takes: 307, workers: 1, outcomes: { passed: 116 / 139, failed: 23 / 139 } } },
    // Drawn, and joined by a relation: a sweep runs after landings and is no step of each piece.
    { key: 'sweep', concept: 'regression-tests', label: 'Sweep', band: 'checks', column: 2, factory: { role: 'none' } },
    { key: 'landing', concept: 'code-step', label: 'Landing', band: 'checks', column: 3, factory: { takes: 35, makes: 'release' } },
    { key: 'main', concept: 'source-control', label: 'Main branch', band: 'checks', column: 4 },
  ],
  lines: [
    ['owner', 'lead', linkSpec(handOff, { from: 'w', to: 'w', via: [[-600, -300], [-600, 0]] })],
    ['lead', 'scouts', linkSpec(call, { label: 'large', from: 'e', to: 'w', factory: { share: 0.07, parks: true } })],
    ['lead', 'builders', linkSpec(handOff, { label: 'order', from: 'n', to: 'n', via: [[-480, -130], [0, -130]] })],
    ['builders', 'lead', linkSpec(relation, { label: 'tells, goes on', from: 'n', to: 'n', via: [[0, -90], [-480, -90]] })],
    ['builders', 'line', linkSpec(handOff, { label: 'told', from: 'e', to: 'n', via: [[120, 0], [120, 180], [-480, 180]] })],
    ['line', 'check', linkSpec(handOff, { from: 'e', to: 'w' })],
    ['check', 'landing', linkSpec(on('passed', 'plain', 'green'), { from: 'n', to: 'n', via: [[-240, 210], [240, 210]] })],
    ['check', 'builders', linkSpec(on('failed', 'warn', 'red'), { from: 'n', to: 'w', via: [[-240, 140], [-120, 140], [-120, 0]] })],
    ['landing', 'main', linkSpec(handOff, { from: 'e', to: 'w' })],
    // Drawn before the line to the readers, so that a single piece of work takes this way.
    ['main', 'whats_new', linkSpec(handOff, { label: 'tells', from: 'e', to: 'e', via: [[600, 300], [600, -300]], factory: { carries: 'message' } })],
    ['main', 'readers', linkSpec(handOff, { label: 'read after', from: 'n', to: 'e', via: [[480, 0]] })],
    ['readers', 'whats_new', linkSpec(on('approved', 'plain', 'yes, owed'), { from: 'n', to: 'w', via: [[240, -130], [360, -130], [360, -300]] })],
    ['readers', 'lead', linkSpec(on('changed', 'warn', 'no'), { from: 'n', to: 'n', toOffset: -0.4, via: [[240, -170]] })],
    // The drawing's own bound, so that a run ends: by the records a builder's bound is time.
    ['builders', 'whats_new', linkSpec(on('gaveUp', 'bad', 'known'), { from: 'n', to: 'w', fromOffset: 0.4, via: [[360, -210], [360, -300]] })],
    ['landing', 'sweep', linkSpec(relation, { label: 'after', from: 'w', to: 'e' })],
    ['whats_new', 'owner', linkSpec(relation, { label: 'tries main', from: 'n', to: 'n', via: [[480, -400], [-480, -400]] })],
    // A loop that says its logic: a second reader takes each grave finding of the first. Nothing travels round it in a run.
    ['readers', 'readers', linkSpec(relation, { label: 'refutes', logic: 'recursive', from: 'w', to: 'w', fromOffset: -0.5, toOffset: 0.5 })],
  ],
  stories: FAST_LANE_STORIES,
  inside: addFastLaneInside,
  words: FAST_LANE_WORDS,
}

const DRAWINGS: Record<Way, Drawing> = { old: OLD_WAY, fast: FAST_LANE }

function howArch3dIsBuilt(way: Way, theme?: string): ArchDocument {
  const { name, stations, lines, stories, inside, words } = DRAWINGS[way]
  const d = startDiagram(name, { background: background('blueprint'), shapeTheme: theme })

  // Bottom first. Each layer is a band from north to south, so the flat view reads three rows.
  d.layer('checks', { name: 'Checks and main', color: layerTint('green'), ground: true })
  d.layer('agents', { name: 'Agents', color: layerTint('violet') })
  d.layer('owner', { name: 'The owner', color: layerTint('orange') })

  for (const { key, band, column, ...shape } of stations) d.shape(band, key, { ...shape, at: [COLUMNS[column], ROWS[band]] })
  for (const [from, to, spec] of lines) d.link(from, to, spec)
  for (const [key, story] of stories) d.scenario(key, story)

  // The same four views in both, so that a person who flips between two tabs stands at the same spot.
  d.view('overview', 'Overview', orbitPose([0, 60, 0], 20, 38, 2300))
  d.view('ask', 'Ask and build', orbitPose([-240, 60, -120], 12, 36, 1500))
  d.view('before', 'Before main', orbitPose([-120, 40, 200], 0, 40, 1500))
  d.view('after', 'After main', orbitPose([360, 60, 0], -18, 36, 1500))

  // Depth comes only when it is asked for: a diagram inside two shapes, and a few sentences on every shape and line.
  inside(d)
  return explain(d.build(), words)
}

/** "How Superglass was built: the old way". */
export const builtTheOldWay = (theme?: string): ArchDocument => howArch3dIsBuilt('old', theme)
/** "How Superglass is built: the fast lane". */
export const builtTheFastLane = (theme?: string): ArchDocument => howArch3dIsBuilt('fast', theme)

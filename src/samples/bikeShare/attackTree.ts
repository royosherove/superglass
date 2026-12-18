import type { ArchDocument } from '../../model/types'
import { orbitPose, startDiagram } from '../builder'
import type { LinkSpec, Point } from '../builder'
import { background, layerTint } from '../palette'

/**
 * "Ride without paying: an attack tree": the ways to ride a city's bike share without paying for it, drawn
 * with the AND node, the OR node and the attack step of the pack Threat modelling. The goal stands at the
 * top. Under it stand three ways: unlock a bike with no account, let another rider be billed, or make the
 * ride cost nothing. Each way is split until single steps are left at the bottom.
 *
 * An OR node is reached by any one of the nodes under it. The one AND node, "Bill another rider", needs both
 * of the nodes under it, and the note beside it says why.
 *
 * The tree is laid out by hand in four rows, north to south, each parent over the middle of its children. A
 * branch leaves the middle of the south side of its parent and arrives at the middle of the north side of its
 * child. The branches of one parent turn at one height, half way between the two rows, so they share a trunk
 * and a bar.
 *
 * Each row stands on a layer of its own, the goal on the highest: in the 3D view the tree stands, and every
 * branch goes down one layer. On the plan no row lies over another, so the flat view reads as one sheet.
 * The drawing is marked as a picture: it is no factory to run.
 */

/** From one node of the bottom rows to the next, west to east (x). */
const PITCH = 200
/** From one row to the next, north to south (z). */
const ROW = 200
/** The four rows (z), the goal first. */
const Z = { goal: -1.5 * ROW, ways: -0.5 * ROW, parts: 0.5 * ROW, steps: 1.5 * ROW } as const

/** The six nodes of the third row (x), west to east. */
const X = { force: -2.5 * PITCH, replay: -1.5 * PITCH, learn: -0.5 * PITCH, pass: 0.5 * PITCH, dock: 1.5 * PITCH, price: 2.5 * PITCH } as const

/** One layer a row, from the lowest up: the first layer laid is the lowest, so the goal stands on top. */
const LAYERS = [
  ['steps', 'Ways to learn a sign-in', 'green'],
  ['parts', 'What each way needs', 'blue'],
  ['ways', 'Ways to reach it', 'violet'],
  ['goal', 'The goal', 'orange'],
] as const satisfies ReadonlyArray<readonly [row: keyof typeof Z, name: string, tint: Parameters<typeof layerTint>[0]]>

/** The layer of the row that a node stands in. */
function layerOf([key, , [, z]]: TreeNode): keyof typeof Z {
  const layer = LAYERS.find(([row]) => Z[row] === z)
  if (!layer) throw new Error(`The attack tree lays "${key}" in no row of it`)
  return layer[0]
}

/** What the saved view looks at: the middle of the plan, under the middle of the layers, so the lowest layer stands clear of the bars at the foot of the window. */
const LOOKS_AT = [0, 180, 0] as const

/** A node over the middle of two nodes under it (x). */
const over = (west: number, east: number): number => (west + east) / 2

/** The three nodes of the second row (x): each over the middle of the two nodes under it. */
const WAYS = { unlock: over(X.force, X.replay), other: over(X.learn, X.pass), paper: over(X.dock, X.price) } as const

/** Why the AND node needs both nodes under it. */
const NOTE = 'Both are needed since sign-in asks for a second step.'
/** The note is as deep as a node; it stands half way between the AND node and the node east of it. */
const NOTE_SIZE = { width: 170, depth: 90 } as const

type Gate = 'threat-and' | 'threat-or'
/** A node of the tree: its key, its name and where it stands. */
type TreeNode = readonly [key: string, label: string, at: Point]

/** The tree: each parent with its kind and place, and the nodes under it from west to east. A node with nothing under it is an attack step. */
const TREE: ReadonlyArray<{ parent: TreeNode; gate: Gate; under: readonly TreeNode[] }> = [
  {
    parent: ['goal', 'Ride without paying', [over(WAYS.unlock, WAYS.paper), Z.goal]],
    gate: 'threat-or',
    under: [
      ['unlock', 'Unlock with no account', [WAYS.unlock, Z.ways]],
      ['other', 'Bill another rider', [WAYS.other, Z.ways]],
      ['paper', 'Make the ride free', [WAYS.paper, Z.ways]],
    ],
  },
  {
    parent: ['unlock', 'Unlock with no account', [WAYS.unlock, Z.ways]],
    gate: 'threat-or',
    under: [
      ['force', 'Force the lock', [X.force, Z.parts]],
      ['replay', 'Replay an old unlock code', [X.replay, Z.parts]],
    ],
  },
  {
    parent: ['other', 'Bill another rider', [WAYS.other, Z.ways]],
    gate: 'threat-and',
    under: [
      ['learn', 'Learn their sign-in', [X.learn, Z.parts]],
      ['pass', 'Read the code on their phone', [X.pass, Z.parts]],
    ],
  },
  {
    parent: ['paper', 'Make the ride free', [WAYS.paper, Z.ways]],
    gate: 'threat-or',
    under: [
      ['dock', 'Fake dock says the bike is back', [X.dock, Z.parts]],
      ['price', 'Change the price in the request', [X.price, Z.parts]],
    ],
  },
  {
    parent: ['learn', 'Learn their sign-in', [X.learn, Z.parts]],
    gate: 'threat-or',
    under: [
      ['message', 'A fake sign-in message', [X.learn - PITCH / 2, Z.steps]],
      ['password', 'Password used elsewhere', [X.learn + PITCH / 2, Z.steps]],
    ],
  },
]

/** A branch from a parent to a child: straight down where the child stands under the parent, else down the trunk to the bar and along it. */
function branch([, , [fromX, fromZ]]: TreeNode, [, , [toX, toZ]]: TreeNode): LinkSpec {
  const bar = (fromZ + toZ) / 2
  const via: Point[] = fromX === toX ? [] : [[fromX, bar], [toX, bar]]
  return { style: { dash: 'solid' }, from: 's', to: 'n', via }
}

/** The bike share's attack tree: one layer a row, the goal on top. */
export function attackTree(theme?: string): ArchDocument {
  const d = startDiagram('Ride without paying: an attack tree', { background: background('blueprint'), shapeTheme: theme, picture: true })
  for (const [row, name, tint] of LAYERS) d.layer(row, { name, color: layerTint(tint) })

  const gates = new Map<string, Gate>(TREE.map(({ parent: [key], gate }) => [key, gate]))
  const laid = new Set<string>()
  const lay = (node: TreeNode): void => {
    const [key, label, at] = node
    if (laid.has(key)) return
    laid.add(key)
    d.shape(layerOf(node), key, { concept: gates.get(key) ?? 'threat-step', label, at })
  }
  for (const { parent, under } of TREE) for (const node of [parent, ...under]) lay(node)
  d.shape('ways', 'note', { kind: 'note', label: NOTE, at: [over(WAYS.other, WAYS.paper), Z.ways], size: NOTE_SIZE })

  for (const { parent, under } of TREE) for (const child of under) d.link(parent[0], child[0], branch(parent, child))

  // From the south-east and a little above: the four layers stand one over the other and every name faces the reader.
  d.view('standing', 'Standing', orbitPose(LOOKS_AT, 25, 22, 2650))

  return d.build()
}

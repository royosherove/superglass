import { PerspectiveCamera, Vector3, Vector4 } from 'three'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory, intendedFact } from '../../factory/advice'
import { readFactory, simulate } from '../../factory/engine'
import { DEFAULT_EDGE_STYLE, resolveEdgeFlow } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, connectDefaults, defaultLinkRole, LINK_ROLE_STYLE, resolveEdgeFactory, resolveNodeFactory, scenariosOf } from '../../model/factory'
import { footprintBounds, nodeBaseY, nodeStandingHeight, rotateLocal, sheetRect } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, CameraPose, EdgeFactory, EdgeItem, EdgeStyle, LinkRole, NodeFactory, NodeItem } from '../../model/types'
import { badgeBox, badgeClears, badgeSpot, pinUnder } from '../../scene/factory/badgeRules'
import { BAR_ROOM, FOV_DEG, FULL_TAN } from '../../scene/stage/constants'
import { namePlate, plateCorners } from '../../scene/stage/sheets/namePlate'
import { insetFrame, roughTabWidth, spanInside, TAB, tabLabel, tabSlide } from '../../scene/stage/sheets/tabSlide'
import type { ClipPoint } from '../../scene/stage/sheets/tabSlide'
import { loadSample } from '../index'
import { lineColor } from '../palette'
import { occupiedRect } from '../quality'

/**
 * "Agent platform 2027", the drawing, held to the specification row by row (docs/design/ai-factory-spec.md,
 * 7.4, A): the eight layers, the fifty-one shapes under their keys with the table's names and concepts, the
 * fifty-five connectors in the table's order with what each is, what is set on it and what is written on it,
 * and nothing more but what the first drawing keeps beyond the table: "mounts" and the two marks on the records.
 *
 * Its scenarios have a file and a test of their own (agentPlatformScenarios.test.ts); that it is tidy in every
 * shape theme is checked with the other examples (samples.test.ts, labels.test.ts); that a run of it ends
 * well, with every other factory example (factory.test.ts).
 */

const ID = 'agent-platform-2027'
/** The artwork themes the app ships with (16, check 2), by name: a theme added later is not this test's to count. */
const ARTWORK_THEMES = ['tiles', 'pictograms', 'factory-floor', 'silhouettes'] as const

function load(theme: string = CLASSIC_THEME): ArchDocument {
  const doc = loadSample(ID, theme)
  if (!doc) throw new Error(`The example "${ID}" did not load`)
  return doc
}

const doc = load()
const shape = (key: string): NodeItem => doc.nodes[`n_${key}`] ?? fail(`there is no shape "${key}"`)
const nameOf = (node: NodeItem): string => node.label.replace(/\s+/g, ' ').trim()
const edges = (): EdgeItem[] => Object.values(doc.edges)

function fail(message: string): never {
  throw new Error(message)
}

/* ------------------------------------------------------------ the tables of 7.4 A */

const LAYERS = [
  ['people', 'People and surfaces'],
  ['signals', 'Signals in'],
  ['workflows', 'Workflows'],
  ['agents', 'Agents'],
  ['tools', 'Models and tools'],
  ['files', 'Shared filesystem'],
  ['computers', 'Computers'],
  ['record', 'Systems of record'],
] as const
type LayerKey = (typeof LAYERS)[number][0]

/** Layer, key, concept, what is written on it. In the order of the table of layers. */
const SHAPES: ReadonlyArray<readonly [LayerKey, string, string, string]> = [
  ['people', 'partner', 'user', 'Partner'],
  ['people', 'conversation', 'conversation', 'Conversation'],
  ['people', 'inbox', 'inbox', 'Inbox'],
  ['people', 'reviewer', 'reviewer', 'Reviewer'],
  ['people', 'apps', 'app-container', 'Apps'],
  ['people', 'review_app', 'review-app', 'Review app'],
  ['people', 'client_app', 'app', 'Client app'],
  ['people', 'console', 'agent-console', 'Agent console'],
  ['people', 'kill_switch', 'kill-switch', 'Kill switch'],

  ['signals', 'schedule', 'schedule', 'Month-end'],
  ['signals', 'stream', 'event-stream', 'Mail stream'],
  ['signals', 'listener', 'listener', 'Listener'],
  ['signals', 'filter', 'filter', 'Filter'],
  ['signals', 'batch', 'batch', 'Batch'],
  ['signals', 'monitor', 'monitor', 'Monitor'],

  ['workflows', 'close', 'durable-workflow', 'Month-end close'],
  ['workflows', 'fetch', 'code-step', 'Fetch ledgers'],
  ['workflows', 'wait', 'wait', 'Wait for documents'],
  ['workflows', 'classify', 'agent-step', 'Classify documents'],
  ['workflows', 'reconcile', 'code-step', 'Reconcile'],
  ['workflows', 'explain', 'agent-step', 'Explain exceptions'],
  ['workflows', 'gate', 'approval-gate', 'Reviewer approves'],
  ['workflows', 'file', 'code-step', 'File and notify'],

  ['agents', 'lead_runtime', 'agent-runtime', 'Lead agent runtime'],
  ['agents', 'lead', 'always-on-agent', 'Lead agent'],
  ['agents', 'session', 'agent-session', 'Session'],
  ['agents', 'task_board', 'task-board', 'Task board'],
  ['agents', 'swarm', 'swarm', 'Swarm'],
  ['agents', 'mail_runtime', 'agent-runtime', 'Mail agent runtime'],
  ['agents', 'mail', 'ephemeral-agent', 'Mail agent'],

  ['tools', 'post', 'post-message', 'Post to conversation'],
  ['tools', 'ask', 'ask-person', 'Ask a person'],
  ['tools', 'llm_gateway', 'llm-gateway', 'LLM gateway'],
  ['tools', 'bedrock', 'bedrock', 'AWS Bedrock'],
  ['tools', 'tool_gateway', 'tool-gateway', 'Tool gateway'],
  ['tools', 'tools', 'mcp-server', 'Tools'],
  ['tools', 'traces', 'traces', 'Traces'],

  ['files', 'tree', 'shared-filesystem', 'Shared filesystem'],
  ['files', 'policy', 'access-policy', 'Access policy'],
  ['files', 'secrets', 'secret', 'Secrets'],
  ['files', 'acme_files', 'tenant', "Acme's files"],
  ['files', 'client_files', 'folder', 'Client files'],
  ['files', 'audit_log', 'audit-log', 'Audit log'],

  ['computers', 'pool', 'warm-pool', 'Warm pool'],
  ['computers', 'checkpoint', 'checkpoint', 'Checkpoint'],
  ['computers', 'computers', 'computer', 'Cloud computers'],
  ['computers', 'local', 'local-computer', 'Local computer'],
  ['computers', 'budget', 'budget', 'Budget'],

  ['record', 'acme_systems', 'tenant', "Acme's systems"],
  ['record', 'ledger', 'external', 'Ledger system'],
  ['record', 'filing', 'external', 'Filing system'],
]

/** Each zone and the shapes it holds whole. */
const ZONES: Record<string, readonly string[]> = {
  apps: ['review_app', 'client_app'],
  close: ['fetch', 'wait', 'classify', 'reconcile', 'explain', 'gate', 'file'],
  lead_runtime: ['lead', 'session'],
  mail_runtime: ['mail'],
  tree: ['policy', 'secrets', 'acme_files', 'client_files'],
  acme_files: ['client_files'],
  pool: ['checkpoint', 'computers'],
  acme_systems: ['ledger', 'filing'],
}

/** What the example sets on a shape beyond its concept's usual numbers, and nothing else (16, check 5). */
const SET_ON_SHAPES: Record<string, Partial<NodeFactory>> = {
  reviewer: { outcomes: { approved: 0.9, changed: 0.1 } },
  console: { role: 'none' },
  schedule: { every: 30 * 86_400, makes: 'task' },
  // Every 15 min, as the table has it: the rate at which a day of mail keeps up with one reviewer (7.4's second and fifth rules).
  stream: { every: 15 * 60 },
  batch: { gathers: 0, patience: 0 },
  classify: { resumes: true },
  explain: { resumes: true, laps: 3 },
  gate: { by: 'code', hours: 'always', workers: 0, takes: 0, outcomes: {} },
  mail: { workers: 4, takes: 2 * 60, tokens: 20_000, cost: 0.3 },
  traces: { facts: { [intendedFact('storeNeverRead')]: 'yes' } },
  policy: { outcomes: { allowed: 1 } },
  audit_log: { facts: { [intendedFact('storeNeverRead')]: 'yes' } },
  local: { role: 'none' },
}

type Set = Partial<Omit<EdgeFactory, 'role'>>
/** The number of the table, from, to, what it is, what is written on it, its Set column (with the outcome a hand-off is taken for). */
const CONNECTORS: ReadonlyArray<readonly [number, string, string, LinkRole, string, Set]> = [
  [1, 'partner', 'conversation', 'flow', '', {}],
  [2, 'conversation', 'lead', 'flow', '', {}],
  [3, 'inbox', 'reviewer', 'flow', '', {}],
  [4, 'reviewer', 'review_app', 'call', 'opens', {}],
  [5, 'stream', 'listener', 'flow', '', {}],
  [6, 'listener', 'filter', 'flow', '', {}],
  [7, 'filter', 'batch', 'flow', 'kept', { on: 'kept' }],
  [8, 'batch', 'mail', 'flow', '', {}],
  [9, 'monitor', 'mail', 'flow', 'wakes', {}],
  [10, 'schedule', 'fetch', 'flow', '', { carries: 'task' }],
  [11, 'fetch', 'ledger', 'call', 'fetches', {}],
  [12, 'fetch', 'wait', 'flow', '', {}],
  [13, 'wait', 'classify', 'flow', '', {}],
  [14, 'classify', 'llm_gateway', 'call', '', {}],
  [15, 'classify', 'policy', 'call', 'reads', { carries: 'context' }],
  [16, 'classify', 'computers', 'uses', '', {}],
  [17, 'classify', 'reconcile', 'flow', '', {}],
  [18, 'reconcile', 'explain', 'flow', '', {}],
  // ×4: the four lines that do not add up, so that a trace of a close has a fold (16, check 21).
  [19, 'explain', 'llm_gateway', 'call', '', { times: 4 }],
  [20, 'explain', 'computers', 'uses', '', {}],
  [21, 'explain', 'gate', 'flow', '', {}],
  [22, 'gate', 'inbox', 'call', 'asks', { carries: 'approval', parks: true }],
  [23, 'gate', 'file', 'flow', 'approved', { on: 'approved' }],
  [24, 'gate', 'explain', 'flow', 'changed', { on: 'changed' }],
  [25, 'explain', 'inbox', 'flow', 'gave up', { on: 'gaveUp' }],
  [26, 'file', 'filing', 'call', 'files', {}],
  [27, 'file', 'client_app', 'call', 'notifies', { carries: 'message' }],
  [28, 'filing', 'audit_log', 'call', 'records', { carries: 'trace' }],
  [29, 'lead', 'session', 'call', 'records', { carries: 'trace' }],
  [30, 'session', 'traces', 'call', '', { carries: 'trace' }],
  [31, 'lead', 'post', 'call', '', { times: 2 }],
  [32, 'post', 'conversation', 'call', '', {}],
  [33, 'lead', 'ask', 'call', '', { share: 0.2 }],
  [34, 'ask', 'inbox', 'call', '', {}],
  [35, 'lead', 'llm_gateway', 'call', '', { times: 3 }],
  [36, 'lead', 'tool_gateway', 'call', '', { times: 2 }],
  [37, 'lead', 'computers', 'uses', '', {}],
  [38, 'lead', 'task_board', 'flow', '', {}],
  [39, 'task_board', 'swarm', 'flow', '', {}],
  [40, 'swarm', 'llm_gateway', 'call', '', {}],
  [41, 'swarm', 'computers', 'uses', '', {}],
  [42, 'swarm', 'checkpoint', 'call', 'clones', {}],
  [43, 'mail', 'llm_gateway', 'call', '', { times: 2 }],
  [44, 'mail', 'policy', 'call', 'reads', { carries: 'context' }],
  [45, 'mail', 'computers', 'uses', '', {}],
  [46, 'mail', 'ask', 'call', 'asks to send', { parks: true }],
  [47, 'mail', 'tool_gateway', 'call', 'sends', {}],
  [48, 'mail', 'post', 'call', '', {}],
  [49, 'llm_gateway', 'bedrock', 'call', '', {}],
  [50, 'tool_gateway', 'tools', 'call', '', {}],
  [51, 'policy', 'client_files', 'call', '', {}],
  [52, 'policy', 'secrets', 'call', '', { share: 0.2 }],
  [53, 'console', 'session', 'link', 'inspects', {}],
  [54, 'checkpoint', 'computers', 'link', 'cloned from', {}],
  [55, 'kill_switch', 'lead_runtime', 'link', 'stops', {}],
]

/** The one connector beyond the table, kept from the first drawing and drawn last. */
const MOUNTS = 'e_local_to_tree'

const idOf = (from: string, to: string): string => `e_${from}_to_${to}`

/** What a role's look says of a connector (3.2): its dash, its width and its two ends. The colour and the opacity are the connector's own. */
const LOOK_FIELDS = ['dash', 'width', 'arrowStart', 'arrowEnd'] as const
type Look = Pick<EdgeStyle, (typeof LOOK_FIELDS)[number]>
const lookOf = (style: EdgeStyle): Look => ({ dash: style.dash, width: style.width, arrowStart: style.arrowStart, arrowEnd: style.arrowEnd })
/** The look `connectDefaults` gives a connector of that role as it is made: the role's, over the look every new connector has. */
const lookAsMade = (role: LinkRole): Look => lookOf({ ...DEFAULT_EDGE_STYLE, ...LINK_ROLE_STYLE[role] })

interface Stage {
  width: number
  height: number
}
interface Point {
  x: number
  y: number
}

/** The stage of a window: what the rail and the side panel (348 px across) and the bars above and below (106 px) leave of it, as measured in the app. */
const stageOf = (width: number, height: number): Stage => ({ width: width - 348, height: height - 106 })
/** The stage of a 1280 × 720 window, where every check of the specification's section 16 is done: 932 × 614. */
const STAGE = stageOf(1280, 720)
/** That window and two shorter ones a person may well have: a maximised browser on a 1366 × 768 screen, and 1280 × 600. */
const WINDOWS = [STAGE, stageOf(1366, 650), stageOf(1280, 600)] as const
/** The lines under the two sources as the stage paints them, in pixels of the stage: words 11 px high on their wash (6.4), measured in the app. */
const LINE = { height: 18, monthEnd: 69, mailStream: 62 } as const
/**
 * How far a layer's name keeps from every shape, in pixels of the stage. A name tab takes the press within 8 px of its
 * plate (`HIT_SLOP` of scene/stage/sheets/tabHit.ts), and the tab of an upper layer lies in front of the shapes below it.
 */
const NAME_CLEAR = 12
/**
 * How far the plate of one layer's name may lie on the plate of the next, in pixels of the stage. A plate is 21 px
 * across when its words are 12 px tall, and the words stand in the middle of it: its rim is the 4 to 5 px above them,
 * and what a capital has above the small letters is 2 px more. Past that a name cannot be read.
 */
const NAME_RIM = 7

/** The camera of a saved view over a stage: the lens of the 3D view, where the pose says. */
function cameraOf(pose: CameraPose, stage: Stage = STAGE): PerspectiveCamera {
  const camera = new PerspectiveCamera(FOV_DEG, stage.width / stage.height, 1, 100_000)
  const [x, y, z] = pose.position
  const [tx, ty, tz] = pose.target
  camera.position.set(x, y, z)
  camera.lookAt(new Vector3(tx, ty, tz))
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

/** Where a point of the drawing is seen on a stage, in pixels from its top left corner. */
function seenOn(camera: PerspectiveCamera, x: number, y: number, z: number, stage: Stage = STAGE): Point {
  const seen = new Vector3(x, y, z).project(camera)
  return { x: (seen.x * 0.5 + 0.5) * stage.width, y: (0.5 - seen.y * 0.5) * stage.height }
}

/** The box the line under a shape takes on a stage: the scene's own sums (StationBadges.tsx, over badgeRules.ts), with no scene. */
function lineUnder(drawn: ArchDocument, key: string, camera: PerspectiveCamera, width: number, stage: Stage = STAGE): { x: number; y: number; width: number; height: number } {
  const node = drawn.nodes[`n_${key}`]
  const seen = (dx: number, dz: number) => {
    const turned = rotateLocal(node, dx, dz)
    return seenOn(camera, node.position.x + turned.x, nodeBaseY(drawn, node), node.position.z + turned.z, stage)
  }
  const spot = badgeSpot(node)
  const pin = pinUnder(seen(spot.x, spot.z), badgeClears(node).map((clear) => seen(clear.x, clear.z)))
  return badgeBox(pin, { width, height: LINE.height })
}

/**
 * The plate of a layer's name on a stage, its four corners round it: the scene's own sums (the frame callback of
 * scene/stage/sheets/NameTab.tsx, over namePlate.ts and tabSlide.ts), with no scene. The plate hangs from the rim
 * of the sheet, outside it, faces the camera and grows until its words are 12 px tall on screen; where its place
 * is out of the picture it slides along the edge. As wide as it is before its words are measured, which is its
 * widest: every name of this drawing measures narrower (the app's own plates, to the pixel).
 */
function nameTab(drawn: ArchDocument, layerId: string, camera: PerspectiveCamera, stage: Stage): Point[] {
  const rect = sheetRect(drawn)
  // A sheet lies half a unit under its layer's plane (`SHEET_DROP` of LayerSheet.tsx), and its name with it.
  const y = layerElevation(drawn, layerId) - 0.5
  const width = roughTabWidth(tabLabel(drawn.layers.find((layer) => layer.id === layerId)?.name ?? ''))
  const clipAt = (x: number, up: number, z: number): ClipPoint => {
    const clip = new Vector4(x, y + up, z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
    return { x: clip.x, y: clip.y, w: clip.w }
  }
  // Tabs keep 6 px inside the stage (`EDGE_ROOM` of NameTab.tsx).
  const frame = insetFrame(stage.width, stage.height, 6)
  const axes = { right: new Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
  let edge: readonly [ClipPoint, ClipPoint] = [clipAt(0, 0, 0), clipAt(0, 0, 0)]
  const plate = namePlate(axes, rect, width, ({ head, along, left }) => {
    edge = [clipAt(head.x, 0, head.z), clipAt(head.x + along.x * left, 0, head.z + along.z * left)]
    // As large as its words need where its edge comes into the picture.
    const shown = (spanInside(edge[0], edge[1], frame)?.[0] ?? 0) * left
    const depth = new Vector3(head.x + along.x * shown, y, head.z + along.z * shown).sub(camera.position).dot(camera.getWorldDirection(new Vector3()))
    return stage.height / (2 * depth * FULL_TAN)
  })
  const { head, along, left, right, up, growth, back, drop } = plate
  const tall = -drop - TAB.height * growth
  const outer = [clipAt(head.x + up.x * tall, up.y * tall, head.z + up.z * tall), clipAt(head.x + along.x * left + up.x * tall, up.y * tall, head.z + along.z * left + up.z * tall)] as const
  const slide = tabSlide({ edge, outer, length: left, run: (width * growth - back) * Math.max(0, right.x * along.x + right.z * along.z), frame })
  const [from, to, headFrom, headTo] = plateCorners({ ...plate, head: { x: head.x + along.x * slide, z: head.z + along.z * slide } }, y, width)
  return [from, to, headTo, headFrom].map((corner) => seenOn(camera, corner.x, corner.y, corner.z, stage))
}

/** The box a shape takes on a stage: round its footprint on its layer and at its top. */
function boxOf(drawn: ArchDocument, node: NodeItem, camera: PerspectiveCamera, stage: Stage): Point[] {
  const { minX, maxX, minZ, maxZ } = footprintBounds(node)
  const base = nodeBaseY(drawn, node)
  const seen = [base, base + nodeStandingHeight(node)].flatMap((y) => [seenOn(camera, minX, y, minZ, stage), seenOn(camera, maxX, y, minZ, stage), seenOn(camera, maxX, y, maxZ, stage), seenOn(camera, minX, y, maxZ, stage)])
  const xs = seen.map((point) => point.x)
  const ys = seen.map((point) => point.y)
  return [
    { x: Math.min(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.max(...ys) },
    { x: Math.min(...xs), y: Math.max(...ys) },
  ]
}

/**
 * How far apart two outlines with no dent stand, at the least: the widest gap between them across an edge of either.
 * Nothing or less where one lies on the other.
 */
function apart(a: readonly Point[], b: readonly Point[]): number {
  let widest = -Infinity
  for (const [one, other] of [[a, b], [b, a]] as const) {
    one.forEach((from, index) => {
      const to = one[(index + 1) % one.length]
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      if (length < 1e-9) return
      const off = (point: Point) => ((point.x - from.x) * (to.y - from.y) - (point.y - from.y) * (to.x - from.x)) / length
      // The side of this edge its own outline is on, and how far the other outline keeps on the far side of it.
      const own = Math.sign(one.reduce((sum, point) => sum + off(point), 0))
      widest = Math.max(widest, Math.min(...other.map((point) => -own * off(point))))
    })
  }
  return widest
}

/* ---------------------------------------------------------------------- the tests */

describe('agent-platform-2027, the drawing of 7.4 A', () => {
  it('is drawn in the eight layers of the reference, top to bottom', () => {
    expect([...doc.layers].reverse().map((layer) => [layer.id, layer.name])).toEqual(LAYERS.map(([key, name]) => [`l_${key}`, name]))
    expect(doc.groundLayerId).toBe('l_record')
  })

  it('has the fifty-one shapes of the table, each under its key, on its layer, with its concept and its name', () => {
    expect(SHAPES).toHaveLength(51)
    expect(Object.keys(doc.nodes).sort()).toEqual(SHAPES.map(([, key]) => `n_${key}`).sort())
    for (const [layer, key, concept, name] of SHAPES) {
      const node = shape(key)
      expect(node.layerId, `${key} is on its layer`).toBe(`l_${layer}`)
      expect(node.concept, `the concept of ${key}`).toBe(concept)
      expect(nameOf(node), `what is written on ${key}`).toBe(name)
    }
  })

  it('has eight zones, and forty-three shapes that are not', () => {
    const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone')
    expect(zones.map((node) => node.id).sort()).toEqual(Object.keys(ZONES).map((key) => `n_${key}`).sort())
    expect(Object.keys(doc.nodes).length - zones.length).toBe(43)
    // The tenant is the two zones named Acme's.
    expect(zones.filter((node) => node.concept === 'tenant').map(nameOf).sort()).toEqual(["Acme's files", "Acme's systems"])
  })

  it.each([CLASSIC_THEME, ...ARTWORK_THEMES])('lets every zone hold its shapes whole in the %s theme, the tenant\'s files inside the file tree included', (theme) => {
    const drawn = load(theme)
    for (const [zoneKey, held] of Object.entries(ZONES)) {
      const zone = footprintBounds(drawn.nodes[`n_${zoneKey}`])
      for (const key of held) {
        const inner = occupiedRect(drawn.nodes[`n_${key}`])
        expect(inner.minX >= zone.minX && inner.maxX <= zone.maxX && inner.minZ >= zone.minZ && inner.maxZ <= zone.maxZ, `${zoneKey} holds ${key}`).toBe(true)
        expect(drawn.nodes[`n_${key}`].layerId).toBe(drawn.nodes[`n_${zoneKey}`].layerId)
      }
    }
    // And a zone holds nothing else: no other shape of the drawing stands inside one.
    for (const node of Object.values(drawn.nodes)) {
      const key = node.id.slice(2)
      const centre = node.position
      for (const [zoneKey, held] of Object.entries(ZONES)) {
        if (zoneKey === key || held.includes(key)) continue
        const zone = footprintBounds(drawn.nodes[`n_${zoneKey}`])
        const inside = centre.x > zone.minX && centre.x < zone.maxX && centre.z > zone.minZ && centre.z < zone.maxZ
        // A zone that holds a zone stands round what that zone holds, and is larger than it.
        if (inside) expect(ZONES[key]?.includes(zoneKey), `${key} is not inside ${zoneKey}`).toBe(true)
      }
    }
  })

  it.each(ARTWORK_THEMES)('draws each of the forty-three shapes that are not zones as a picture in the %s theme', (theme) => {
    const drawn = load(theme)
    const bare = Object.values(drawn.nodes).filter((node) => node.kind !== 'zone' && node.kind !== 'art')
    expect(bare.map((node) => `${node.id} (${node.concept})`)).toEqual([])
  })

  it('sets what the table says is set on a shape, and no other number', () => {
    const stored = Object.fromEntries(
      Object.values(doc.nodes)
        .filter((node) => node.factory !== undefined)
        .map((node) => [node.id.slice(2), node.factory]),
    )
    expect(stored).toEqual(SET_ON_SHAPES)
  })

  it('reads those numbers as the table says them', () => {
    const run = (key: string): NodeFactory => resolveNodeFactory(doc, shape(key))
    expect(run('schedule')).toMatchObject({ role: 'source', every: 30 * 86_400, makes: 'task' })
    expect(run('stream')).toMatchObject({ role: 'source', every: 900 })
    expect(run('batch')).toMatchObject({ gathers: 0, patience: 0 })
    expect(run('classify')).toMatchObject({ by: 'agent', resumes: true, laps: 0 })
    expect(run('explain')).toMatchObject({ by: 'agent', resumes: true, laps: 3 })
    expect(run('gate')).toMatchObject({ by: 'code', hours: 'always', workers: 0, takes: 0, outcomes: {} })
    expect(run('reviewer').outcomes).toEqual({ approved: 0.9, changed: 0.1 })
    expect(run('policy').outcomes).toEqual({ allowed: 1 })
    expect(run('mail')).toMatchObject({ workers: 4, takes: 120, tokens: 20_000, cost: 0.3 })
    expect(run('budget')).toMatchObject({ role: 'none', budget: 500 })
    // Drawn, and no part of a run: the two the table says take no part, the kill switch and the zones.
    for (const key of ['console', 'local', 'kill_switch', ...Object.keys(ZONES)]) expect(run(key).role, key).toBe('none')
  })

  it('draws the fifty-five connectors of the table in the table\'s order, none with a key of its own, then "mounts"', () => {
    expect(CONNECTORS.map(([number]) => number)).toEqual(Array.from({ length: 55 }, (_, i) => i + 1))
    expect(Object.keys(doc.edges)).toEqual([...CONNECTORS.map(([, from, to]) => idOf(from, to)), MOUNTS])
    for (const [number, from, to] of CONNECTORS) {
      const edge = doc.edges[idOf(from, to)]
      expect(edge.source.nodeId, `connector ${number} starts at ${from}`).toBe(`n_${from}`)
      expect(edge.target.nodeId, `connector ${number} ends at ${to}`).toBe(`n_${to}`)
    }
  })

  it('makes each connector what the table says it is, with its Set column and what is written on it', () => {
    for (const [number, from, to, role, label, set] of CONNECTORS) {
      const edge = doc.edges[idOf(from, to)]
      const what = `connector ${number}, ${from} to ${to}`
      expect(resolveEdgeFactory(doc, edge).role, `${what}: it is`).toBe(role)
      expect(edge.label, `${what}: its label`).toBe(label)
      const { role: _stored, ...stored } = edge.factory ?? {}
      expect(stored, `${what}: what is set`).toEqual(set)
    }
  })

  it('stores a role exactly where the rules would read the connector otherwise: 4, 11, 25 and 54 among them', () => {
    const stored = edges().filter((edge) => edge.factory?.role !== undefined)
    for (const edge of stored) expect(defaultLinkRole(doc, edge), `${edge.id} is read otherwise`).not.toBe(edge.factory?.role)
    for (const edge of edges()) if (edge.factory?.role === undefined) expect(defaultLinkRole(doc, edge), edge.id).toBe(resolveEdgeFactory(doc, edge).role)
    const ids = stored.map((edge) => edge.id)
    for (const [from, to] of [['reviewer', 'review_app'], ['fetch', 'ledger'], ['explain', 'inbox'], ['checkpoint', 'computers']]) {
      expect(ids, `${from} to ${to}`).toContain(idOf(from, to))
    }
    // Connector 54 ends at a computer, where both ends take part, and is a relation all the same.
    expect(doc.edges[idOf('checkpoint', 'computers')].factory?.role).toBe('link')
  })

  it('draws every connector in the look of what it is, the way back and the way out in colour', () => {
    const back = idOf('gate', 'explain')
    const out = idOf('explain', 'inbox')
    for (const edge of edges()) {
      const role = resolveEdgeFactory(doc, edge).role
      // All four fields of the look, also the ones its role does not name: a hand-off drawn as thin as a call is not a hand-off's look.
      expect(lookOf(edge.style), `${edge.id} looks like a ${role}`).toEqual(lookAsMade(role))
      // And the app would draw it so: what `connectDefaults` gives the connector is what it has (7.4's third rule).
      expect(connectDefaults(doc, edge).style, `${edge.id} is drawn as the app draws`).toEqual(edge.style)
      if (edge.id !== back && edge.id !== out) expect(edge.style.color, `${edge.id} has the usual colour`).toBe(doc.edges[idOf('partner', 'conversation')].style.color)
    }
    // A call is the one role with a width of its own: thinner than the line the work travels.
    expect(lookAsMade('call').width).toBeLessThan(lookAsMade('flow').width)
    expect(new Set((['flow', 'uses', 'link'] as const).map((role) => lookAsMade(role).width))).toEqual(new Set([DEFAULT_EDGE_STYLE.width]))
    expect(doc.edges[back].style.color).toBe(lineColor('orange'))
    expect(doc.edges[out].style.color).toBe(lineColor('red'))
  })

  it('turns Basic\'s data flow off for exactly the five uses and the four relations', () => {
    const off = edges().filter((edge) => !resolveEdgeFlow(edge).enabled).map((edge) => edge.id)
    const quiet = [...CONNECTORS.filter(([, , , role]) => role === 'uses' || role === 'link').map(([, from, to]) => idOf(from, to)), MOUNTS]
    expect(off).toEqual(quiet)
    expect(CONNECTORS.filter(([, , , role]) => role === 'uses')).toHaveLength(5)
    expect(quiet).toHaveLength(9)
    // What is off is off because the kit said so, not by a default: a use is read as a use all the same.
    for (const id of quiet) expect(doc.edges[id].flow?.enabled, id).toBe(false)
  })

  it('keeps "mounts" beyond the table: a relation from the local computer to the shared file tree, drawn last', () => {
    const mounts = doc.edges[MOUNTS]
    expect(Object.keys(doc.edges).at(-1)).toBe(MOUNTS)
    expect(mounts.label).toBe('mounts')
    expect(mounts.flow?.enabled).toBe(false)
    expect(mounts.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
    expect(resolveEdgeFactory(doc, mounts).role).toBe('link')
    expect(readFactory(doc).links.get(MOUNTS)?.role ?? 'link').toBe('link')
    expect(Object.keys(doc.edges)).toHaveLength(56)
  })

  it('lets nothing travel along a relation in a run: not along "mounts", not along the three of the table', () => {
    const graph = readFactory(doc)
    const relations = edges().filter((edge) => resolveEdgeFactory(doc, edge).role === 'link').map((edge) => edge.id)
    expect(relations).toEqual([idOf('console', 'session'), idOf('checkpoint', 'computers'), idOf('kill_switch', 'lead_runtime'), MOUNTS])
    // The lead of every scenario the example ships with, and of the built-in day: what Build and Story play.
    const scenarios = scenariosOf(doc)
    expect(scenarios.length).toBeGreaterThan(BUILT_IN_SCENARIOS.length)
    const travelled = new Set<string>()
    for (const scenario of scenarios) {
      const run = simulate(graph, scenario, { part: 'lead' })
      for (const span of run.spans) if (span.kind === 'move') travelled.add(span.at)
      expect(run.spans.filter((span) => relations.includes(span.at)).map((span) => span.at), scenario.name).toEqual([])
    }
    // The runs did travel: along hand-offs and calls of the table, and along no use, where a unit is held and nothing moves.
    expect(travelled).toContain(idOf('schedule', 'fetch'))
    expect(travelled).toContain(idOf('fetch', 'ledger'))
    const uses = edges().filter((edge) => resolveEdgeFactory(doc, edge).role === 'uses').map((edge) => edge.id)
    expect(uses.filter((id) => travelled.has(id))).toEqual([])
  })

  it('marks the two records as written in a run and read by nobody in it, and marks nothing else as intended', () => {
    const marked = Object.values(doc.nodes).filter((node) => Object.keys(node.factory?.facts ?? {}).length > 0)
    expect(marked.map((node) => node.id).sort()).toEqual(['n_audit_log', 'n_traces'])
    for (const node of marked) expect(node.factory?.facts).toEqual({ [intendedFact('storeNeverRead')]: 'yes' })
  })

  it('stands the record down one side: console, traces, audit log and budget on one column, the east end of their layers', () => {
    const record = ['console', 'traces', 'audit_log', 'budget'].map(shape)
    expect(new Set(record.map((node) => node.position.x)).size).toBe(1)
    expect(record.map((node) => node.layerId)).toEqual(['l_people', 'l_tools', 'l_files', 'l_computers'])
    const column = record[0].position.x
    // Nothing of the drawing stands east of that column, and nothing else stands on it.
    for (const node of Object.values(doc.nodes)) {
      if (record.includes(node)) continue
      expect(footprintBounds(node).maxX, `${node.id} is west of the record`).toBeLessThan(column)
    }
    // The kill switch stands beside the console.
    expect(shape('kill_switch').position.z).toBe(shape('console').position.z)
    expect(column - shape('kill_switch').position.x).toBe(240)
    // From north to south, as the layers go from top to bottom.
    const rows = record.map((node) => node.position.z)
    expect(rows).toEqual([...rows].sort((a, b) => a - b))
  })

  it('keeps the eight bands 300 apart and the columns 240 apart', () => {
    const rows = LAYERS.map(([key]) => new Set(Object.values(doc.nodes).filter((node) => node.layerId === `l_${key}`).map((node) => node.position.z)))
    for (const row of rows) expect(row.size).toBe(1)
    const at = rows.map((row) => [...row][0])
    expect(at.slice(1).map((z, i) => z - at[i])).toEqual(Array(7).fill(300))
    for (const node of Object.values(doc.nodes)) {
      if (node.kind === 'zone') continue
      expect(Math.abs(node.position.x % 240), `${node.id} stands on a column`).toBe(0)
    }
  })

  it('ends work where the specification says it ends: File and notify, Swarm, Mail agent and Reviewer', () => {
    const handOff = (edge: EdgeItem) => resolveEdgeFactory(doc, edge).role === 'flow'
    const into = new Set(edges().filter(handOff).map((edge) => edge.target.nodeId))
    const out = new Set(edges().filter(handOff).map((edge) => edge.source.nodeId))
    expect([...into].filter((id) => !out.has(id)).sort()).toEqual(['n_file', 'n_mail', 'n_reviewer', 'n_swarm'])
  })

  it('has nothing that will not run and nothing worth fixing', () => {
    const graph = readFactory(doc)
    expect(graph.problems.filter((problem) => problem.level !== 'hint').map((problem) => `${problem.level} ${problem.code}`)).toEqual([])
    const findings = adviseFactory(doc, graph)
    expect(findings.filter((finding) => finding.level !== 'hint').map((finding) => `${finding.level}: ${finding.say}`)).toEqual([])
  })

  it('opens on "Overview", its first saved view, which looks at the whole in perspective', () => {
    expect(doc.views.map((view) => view.name)).toEqual(['Overview', 'Agents, their tools and computers', 'The month-end workflow'])
    for (const view of doc.views) expect(view.pose.projection, view.name).toBe('perspective')
    const [overview] = doc.views
    // It looks down at the middle of the drawing from far enough to see all eight layers.
    expect(Math.hypot(overview.pose.target[0], overview.pose.target[2])).toBeLessThan(300)
    expect(overview.pose.position[1]).toBeGreaterThan(overview.pose.target[1])
    // Every shape of every layer is in the picture at 1280 × 720, above the strip the bars along the bottom take,
    // and in the two shorter windows as well.
    for (const stage of WINDOWS) {
      const camera = cameraOf(overview.pose, stage)
      for (const node of Object.values(doc.nodes)) {
        const { minX, maxX, minZ, maxZ } = footprintBounds(node)
        for (const [x, z] of [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]]) {
          const at = seenOn(camera, x, nodeBaseY(doc, node), z, stage)
          expect(at.x > 0 && at.x < stage.width && at.y > 0 && at.y < stage.height - BAR_ROOM, `${node.id} is in the picture of ${stage.width} × ${stage.height}`).toBe(true)
        }
      }
    }
  })

  it.each([CLASSIC_THEME, ...ARTWORK_THEMES])('stands the lines under Month-end and Mail stream apart on "Overview" in the %s theme, so that neither gives way, in a shorter window too', (theme) => {
    // Both sources carry a line in Build (8.2: "every 30 days", "every 15 min") and stand two columns apart on one row.
    // Where two lines would lie on each other the farther one is not drawn (6.4): that is Month-end's. It was so in three
    // themes on the first camera (28 degrees east of south), where the two lay 2 to 4 px into each other both ways, and
    // on the second (12 degrees) in a window 600 px tall: side by side they have the width of two columns to stand in,
    // and that shrinks with the window while the lines do not. Apart is apart either way: one beside the other, or one
    // above the other. Six pixels or more at 1280 × 720, with room for a theme that hangs a line elsewhere; in the
    // shorter windows the two still do not touch.
    const drawn = load(theme)
    for (const stage of WINDOWS) {
      const camera = cameraOf(drawn.views[0].pose, stage)
      const monthEnd = lineUnder(drawn, 'schedule', camera, LINE.monthEnd, stage)
      const mailStream = lineUnder(drawn, 'stream', camera, LINE.mailStream, stage)
      const between = Math.max(
        mailStream.x - (monthEnd.x + monthEnd.width),
        monthEnd.x - (mailStream.x + mailStream.width),
        mailStream.y - (monthEnd.y + monthEnd.height),
        monthEnd.y - (mailStream.y + mailStream.height),
      )
      expect(between, `pixels between the two lines, sideways or up and down, on a stage of ${stage.width} × ${stage.height}`).toBeGreaterThanOrEqual(stage === STAGE ? 6 : 0)
      // Both are in the picture.
      for (const line of [monthEnd, mailStream]) expect(line.x > 0 && line.x + line.width < stage.width && line.y > 0 && line.y + line.height < stage.height - BAR_ROOM).toBe(true)
    }
  })

  it.each([CLASSIC_THEME, ...ARTWORK_THEMES])('keeps the layers\' names off the shapes on every saved view in the %s theme: no name lies on a shape or takes its click', (theme) => {
    // A layer's name lies flat on a tab at the south-west corner of its sheet and grows until it can be read, so at the
    // zoom of a whole view it is several times the size of a shape; and the tab of an upper layer is in front of the
    // shapes of the layers below it, so a click there makes the layer active and selects nothing. On the second camera
    // of "Overview" (12 degrees east of south) "People and surfaces" lay on Post to conversation, four layers down.
    const drawn = load(theme)
    const shapes = Object.values(drawn.nodes).filter((node) => node.kind !== 'zone')
    for (const view of drawn.views) {
      for (const stage of WINDOWS) {
        const camera = cameraOf(view.pose, stage)
        const boxes = shapes.map((node) => ({ id: node.id, box: boxOf(drawn, node, camera, stage) }))
        for (const layer of drawn.layers) {
          const tab = nameTab(drawn, layer.id, camera, stage)
          const nearest = boxes.reduce((least, { id, box }) => {
            const gap = apart(tab, box)
            return gap < least.gap ? { id, gap } : least
          }, { id: '', gap: Infinity })
          expect(nearest.gap, `pixels between the name "${layer.name}" and ${nearest.id} on "${view.name}", on a stage of ${stage.width} × ${stage.height}`).toBeGreaterThanOrEqual(NAME_CLEAR)
        }
      }
    }
    // The eight names of the opening view are in the picture, whole.
    const camera = cameraOf(drawn.views[0].pose)
    for (const layer of drawn.layers) {
      for (const corner of nameTab(drawn, layer.id, camera, STAGE)) {
        expect(corner.x > 0 && corner.x < STAGE.width && corner.y > 0 && corner.y < STAGE.height - BAR_ROOM, `the name "${layer.name}" is in the picture`).toBe(true)
      }
    }
  })

  it('lets every layer\'s name be read on every saved view: the plate of one name reaches no further than the rim of another', () => {
    // The names lie flat along the south edges of sheets that stand one over the other, each plate drawn over those of
    // the layers below. Seen from the south the plates step down the screen clear of each other; the further round to
    // the east the camera goes, the steeper they run and the more of each lies on the next. From 54 degrees the upper
    // half of "Computers" was under "Shared filesystem".
    for (const view of doc.views) {
      const camera = cameraOf(view.pose)
      const tabs = doc.layers.map((layer) => ({ name: layer.name, tab: nameTab(doc, layer.id, camera, STAGE) }))
      tabs.forEach((one, index) => {
        for (const other of tabs.slice(index + 1)) {
          expect(apart(one.tab, other.tab), `pixels between the names "${one.name}" and "${other.name}" on "${view.name}"`).toBeGreaterThanOrEqual(-NAME_RIM)
        }
      })
    }
  })
})

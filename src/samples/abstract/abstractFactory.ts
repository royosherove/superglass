import type { ArchDocument, NodeFactory } from '../../model/types'
import { linkSpec, startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { HALF, intended, PITCH } from '../factory/kit'
import { background } from '../palette'
import { CARD_LINE_SAYS, PHASES, ROW_SAYS, SAYS, SLOT_SAYS, WAYS_BACK } from './factoryWords'
import { BESIDE_THE_WORK, LAYERS, back, hook, moves, needs, productRows, rowsFor, slot } from './kit'
import type { WayLaid } from './kit'
import { needsWords, slotWords } from './sharedWords'

/**
 * "Abstract factories with phases": a whole software factory designed with the pack "Abstract bindings" alone,
 * then filled with real products.
 *
 * It stands on three layers. "The line" holds what happens to a piece of work, step by step, and who decides: the
 * card of the factory, then seven stations and four gates in a row from Intake to the Ops gate. "Platform" holds
 * what must be there for the line to work, and who decides when a product changes: ten slots in a row under the
 * line, each joined by a dashed line to what needs it, and the Binding gate under the card. "Products" holds
 * what fills each slot.
 *
 * The first phase is the design alone, with no product anywhere. Each later phase is a way to fill the ten
 * slots: a row of products on the layer of the products, each straight south of its slot and joined to it by
 * a dotted line. A product stays until a later row fills its slot: the second row fills eight slots and the
 * other two keep the product they had; the third fills all ten, and the two rows north of it are gone.
 *
 * A solid line is a piece of work moving on. A dashed line from a station down to a slot says that the station
 * needs the slot; it leaves by the street east of its station and reaches the slot from the north. The three
 * orange lines are ways back, and run north of the line.
 *
 * The model service and monitoring are slots of the platform here, as the layer's name says, though the app's
 * definition map counts those two to a product: the drawing shows one factory and no product.
 *
 * The drawing is marked as a picture: it shows a design, and is no factory to run.
 */

/** The x of a column: twelve columns, the card's and the Binding gate's first, then one for each station, gate and slot. */
const x = (column: number): number => (column - 5.5) * PITCH

/** The Binding gate has its words in the same table and stands on the platform. */
type OnTheLine = Exclude<keyof typeof SAYS, 'binding_gate'>
type Slot = keyof typeof SLOT_SAYS

/**
 * The line west to east. A gate says what it is and who decides at it, as the app writes the first need said on a
 * shape of the pack. The work starts at Intake: the card before it takes no part in a run, and no line that
 * carries work reaches the Ops gate after it.
 */
const LINE: readonly { key: OnTheLine; concept: string; factory?: Partial<NodeFactory> }[] = [
  { key: 'definition', concept: 'abstract-definition', factory: { role: 'none' } },
  { key: 'intake', concept: 'abstract-station-intake', factory: intended('noSource') },
  { key: 'specify', concept: 'abstract-station-specify' },
  { key: 'spec_gate', concept: 'abstract-gate-spec', factory: { facts: { is: 'gate-spec', 'needs.mode': 'human-approves' } } },
  { key: 'build', concept: 'abstract-station-build' },
  { key: 'verify', concept: 'abstract-station-verify' },
  {
    key: 'merge_gate',
    concept: 'abstract-gate-merge',
    factory: { facts: { is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule': '[{ when: change-risk, at-least: medium }]' } },
  },
  { key: 'accept', concept: 'abstract-station-accept' },
  { key: 'deploy_gate', concept: 'abstract-gate-deploy', factory: { facts: { is: 'gate-deploy', 'needs.mode': 'automated' } } },
  { key: 'release', concept: 'abstract-station-release' },
  { key: 'learn', concept: 'abstract-station-learn' },
  { key: 'ops_gate', concept: 'abstract-gate-production-action', factory: { facts: { is: 'gate-production-action', 'needs.mode': 'human-approves', ...BESIDE_THE_WORK } } },
]
const column = (key: OnTheLine): number => LINE.findIndex((one) => one.key === key)

/** The slots west to east, from the column under Intake, each with the id of the app's definition map that it is. */
const SLOTS: readonly { key: Slot; label: string; is: string }[] = [
  { key: 'tracker', label: 'Work tracker', is: 'work-tracking' },
  { key: 'spec_store', label: 'Spec store', is: 'spec-store' },
  { key: 'sandbox', label: 'Code sandbox', is: 'code-sandbox' },
  { key: 'agent', label: 'Coding agent', is: 'coding-agent' },
  { key: 'gateway', label: 'Model gateway', is: 'model-gateway' },
  { key: 'model', label: 'Model service', is: 'ai-inference' },
  { key: 'ci', label: 'CI runners', is: 'ci-build' },
  { key: 'code_host', label: 'Code host', is: 'source-control' },
  { key: 'deployer', label: 'Deploy tool', is: 'deploy-orchestration' },
  { key: 'monitoring', label: 'Monitoring', is: 'observability' },
]
const slotColumn = (key: Slot): number => SLOTS.findIndex((one) => one.key === key) + 1

/** The rows of products north to south. */
const WAYS: readonly WayLaid[] = [
  { way: 'picked', says: ROW_SAYS.picked },
  { way: 'cloud', says: ROW_SAYS.cloud },
  { way: 'own', says: ROW_SAYS.own },
]

/** Which station needs which slot. Build's two leave it together. */
const NEEDS: readonly (readonly [OnTheLine, Slot])[] = [
  ['intake', 'tracker'],
  ['specify', 'spec_store'],
  ['build', 'agent'],
  ['build', 'sandbox'],
  ['verify', 'ci'],
  ['accept', 'code_host'],
  ['release', 'deployer'],
  ['learn', 'monitoring'],
]

export function abstractFactory(theme?: string): ArchDocument {
  const d = startDiagram('Abstract factories with phases', { background: background('blueprint'), shapeTheme: theme, picture: true })
  const rows = rowsFor(WAYS.length)
  const street = (key: OnTheLine): number => x(column(key)) + HALF
  const slots = SLOTS.map((one) => ({ ...one, x: x(slotColumn(one.key)) }))

  d.phases(PHASES)

  d.layer('products', LAYERS.products)
  d.layer('platform', LAYERS.platform)
  d.layer('line', LAYERS.line)

  LINE.forEach(({ key, concept, factory }, at) => d.shape('line', key, { concept, at: [x(at), rows.line], ...(factory && { factory }) }))
  d.shape('platform', 'binding_gate', {
    concept: 'abstract-gate-binding-change',
    at: [x(0), rows.platform],
    factory: { facts: { is: 'gate-binding-change', 'needs.mode': 'human-approves', ...BESIDE_THE_WORK } },
  })
  for (const one of slots) slot(d, one.key, one.label, one.is, [one.x, rows.platform])

  // The work moves from Intake to Learn; the card stands before the line and the Ops gate after it.
  const stops = LINE.slice(column('intake'), column('learn') + 1)
  stops.slice(1).forEach(({ key }, before) => d.link(stops[before].key, key, linkSpec(moves, { from: 'e', to: 'w' })))

  // The ways back run north of the line, the longer one on the nearer lane.
  d.link('learn', 'intake', linkSpec(back, { label: WAYS_BACK.newTasks.label, from: 'n', to: 'n', via: [[x(column('learn')), rows.back1], [x(column('intake')), rows.back1]] }))
  d.link('learn', 'ops_gate', linkSpec(back, { label: WAYS_BACK.asks.label, from: 'e', to: 'w' }))
  d.link('ops_gate', 'release', linkSpec(back, { label: WAYS_BACK.acts.label, from: 'n', to: 'n', via: [[x(column('ops_gate')), rows.back2], [x(column('release')), rows.back2]] }))

  d.link('definition', 'binding_gate', linkSpec(needs, { from: 'e', to: 'n', via: hook(x(0), street('definition'), rows) }))
  for (const [station, needed] of NEEDS) d.link(station, needed, linkSpec(needs, { from: 'e', to: 'n', via: hook(x(slotColumn(needed)), street(station), rows) }))
  // The coding agent needs its models through the gateway: three neighbours in a row.
  d.link('agent', 'gateway', linkSpec(needs, { from: 'e', to: 'w' }))
  d.link('gateway', 'model', linkSpec(needs, { from: 'e', to: 'w' }))

  const told: Explained[] = [
    ...LINE.map(({ key }) => ({ shapes: [key], says: [SAYS[key]] })),
    { shapes: ['binding_gate'], says: [SAYS.binding_gate] },
    ...SLOTS.map(({ key }) => slotWords(key, SLOT_SAYS[key])),
    needsWords([...NEEDS.map(([station, needed]) => `${station}_to_${needed}`), 'agent_to_gateway', 'gateway_to_model']),
    { links: ['definition_to_binding_gate'], says: [CARD_LINE_SAYS] },
    { links: ['learn_to_intake'], says: [WAYS_BACK.newTasks.says] },
    { links: ['learn_to_ops_gate'], says: [WAYS_BACK.asks.says] },
    { links: ['ops_gate_to_release'], says: [WAYS_BACK.acts.says] },
    ...productRows(d, rows, slots, PHASES, WAYS),
  ]

  return explain(d.build(), told)
}

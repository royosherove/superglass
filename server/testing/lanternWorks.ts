/**
 * A works for paper lanterns, as operations: the made-up factory of the rows that ask the doors for a definition
 * file. A gate with six conditions, a need of each kind, a form into its station, a slot of the platform and one of
 * the product.
 */

export const shape = (id: string, concept: string, label: string, x: number, z: number, facts?: Readonly<Record<string, string>>): object => ({ op: 'addShape', id, concept, label, position: { x, z }, ...(facts ? { factory: { facts } } : {}) })

const SIX = [
  '{ when: change-risk, at-least: medium }',
  '{ when: touches, areas: [frames, paper, wicks] }',
  '{ when: change-size, above: 80 lines }',
  '{ when: service-tier, any-of: [bronze, silver] }',
  '{ when: widens-agent-rights }',
  '{ when: other, about: "the paper was cut by eye" }',
]

export const LANTERNS: readonly object[] = [
  shape('card', 'abstract-definition', 'Lantern works', 0, -300),
  shape('requests', 'abstract-station-intake', 'Requests in', 0, 0, { 'needs.max-wait': '15 min' }),
  shape('sketch', 'abstract-station-specify', 'Sketch', 300, 0, { 'needs.spec-location': 'in-repo', 'needs.questions-max': '3' }),
  shape('frame', 'abstract-gate-merge', 'Frame gate', 600, 0, { 'needs.mode': 'human-on-exception', 'needs.audit-trail': 'Yes', ...Object.fromEntries(SIX.map((condition, at) => [`needs.exception-rule.${at + 1}`, condition])) }),
  shape('gluing', 'abstract-station-build', 'Gluing', 900, 0, { 'needs.max-attempts': '3' }),
  shape('rota', 'abstract-slot', 'Rota', 0, 300, { is: 'intake-schedule' }),
  shape('drying', 'abstract-slot', 'Drying room', 300, 300, { is: 'platform-isolated-runtime', 'needs.platforms': '[linux-x64, linux-arm64]' }),
  shape('ledger', 'abstract-slot', 'Ledger', 600, 300, { is: 'relational-db', 'needs.branching': 'true' }),
  { op: 'connect', from: 'requests', to: 'sketch' },
  { op: 'connect', from: 'sketch', to: 'frame' },
  { op: 'connect', from: 'frame', to: 'gluing' },
  { op: 'connect', from: 'rota', to: 'requests' },
  { op: 'connect', from: 'requests', to: 'drying', factory: { role: 'uses' } },
]

/** The name of its file, as the app names it. */
export const LANTERNS_FILE = 'lantern-works.definition.yaml'

/** What a door says with its file: the file holds everything. */
export const LANTERNS_HOLD = 'The definition holds 6 slots and 1 form.'

/** The works with two things that a file does not hold: a gate that does not say who decides, and a shape that is no slot. */
export const TWO_LEFT_OUT: readonly object[] = [...LANTERNS, shape('wick', 'abstract-gate-deploy', 'Wick gate', 900, 300), shape('shelf', 'service', 'Shelf', 1200, 300)]

/** What a door says with the file of that drawing, a sentence a line. */
export const TWO_LEFT_OUT_SAID: readonly string[] = [LANTERNS_HOLD, 'Not in the file:', '"Wick gate" does not say who decides.', '1 shape is no slot and is not in the file.']

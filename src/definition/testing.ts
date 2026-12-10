import { PART } from './map'
import type { DefinitionMap } from './map'
import { BLOCK, OPEN } from './words'

/** A small made-up map for the tests of this folder: a station with a form, a gate, a part of the platform and one of the product; the first two with a shape. */
export const MADE_UP_MAP: DefinitionMap = {
  map: 'made-up',
  made: '2026-01-01',
  open: Object.values(OPEN),
  shared: [{ key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction, or none' }],
  is: {
    'station-intake': { name: 'Intake station', part: PART.station, block: BLOCK.line, shape: 'abstract-station-intake', forms: ['intake-schedule'] },
    'intake-schedule': { name: 'Intake: schedule', part: PART.form, of: 'station-intake' },
    'gate-merge': { name: 'Merge gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-merge', needs: [{ key: 'mode', name: 'Who decides', stated: 'a person, a person on exception, or a rule' }] },
    'agent-workspace': { name: 'Agent workspace', part: PART.abstraction, block: BLOCK.platform },
    'durable-store': { name: 'Durable store', part: PART.abstraction, block: BLOCK.product },
  },
}

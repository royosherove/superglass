import { PART } from './map'
import type { DefinitionMap } from './map'
import { BLOCK, OPEN } from './words'

/** A small made-up map for the tests of this folder: a station with a form, a gate, a part of the platform, and one of the product that is made of a capability; the first two with a shape. */
export const MADE_UP_MAP: DefinitionMap = {
  map: 'made-up',
  made: '2026-01-01',
  open: Object.values(OPEN),
  form: {
    units: { time: ['h', 'd'], money: ['USD'], share: ['percent'], size: ['GB'] },
    levels: ['L2', 'L3', 'L4'],
    levelOfMode: { 'human-approves': 'L2', 'human-on-exception': 'L3', automated: 'L4' },
    kinds: { level: 'low, medium or high' },
    conditions: [{ when: 'change-risk', at: ['gate-merge'], values: [{ key: 'at-least', kind: 'level' }] }],
    checks: [{ check: 'gate-not-looser', finds: 'files', with: [] }],
    moves: ['replace'],
    trials: ['canary'],
  },
  providerList: [{ key: 'model-family', name: 'Model family' }],
  ids: [],
  shared: [{ key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction, or none' }],
  is: {
    'station-intake': { name: 'Intake station', part: PART.station, block: BLOCK.line, shape: 'abstract-station-intake', forms: ['intake-schedule'] },
    'intake-schedule': { name: 'Intake: schedule', part: PART.form, of: 'station-intake' },
    'gate-merge': { name: 'Merge gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-merge', needs: [{ key: 'mode', name: 'Who decides', stated: 'a person, a person on exception, or a rule' }] },
    'agent-workspace': { name: 'Agent workspace', part: PART.abstraction, block: BLOCK.platform },
    'durable-store': {
      name: 'Durable store',
      part: PART.abstraction,
      block: BLOCK.product,
      needs: [{ key: 'retention', name: 'Retention', stated: 'such as 30 d: days a deleted version stays', example: '30 d' }],
      composes: ['object-storage'],
    },
    'object-storage': {
      name: 'Object storage',
      part: PART.capability,
      block: BLOCK.product,
      needs: [
        { key: 'retention', name: 'Retention', stated: 'such as 30 d (days)', example: '30 d' },
        { key: 'egress-cost', name: 'Egress cost', stated: 'such as 0.1 USD per GB, or none', example: '0.1 USD per GB' },
        { key: 'data-residency', name: 'Where the data lies', stated: 'a jurisdiction' },
      ],
    },
  },
}

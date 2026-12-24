import type { ImportSample } from '../../format'

/** A small definition file of our own make: the card and a line of two stations with a gate and a form, on one layer. */
const TEXT = [
  'definition: 1',
  'factory: night-bakery',
  'name: "Night bakery"',
  'map: bindings-2026-12',
  'revision: 1',
  'line:',
  '  - station: orders',
  '    is: station-intake',
  '    forms: { intake-direct-request: {} }',
  '  - { gate: tasting }',
  '  - { station: sourdough, is: station-build }',
  'gates: { tasting: { is: gate-merge } }',
  '',
].join('\n')

export const sample: ImportSample = {
  name: 'bakery.definition.yaml',
  bytes: new TextEncoder().encode(TEXT),
  shapes: 5,
  connectors: 3,
  word: 'Sourdough',
}

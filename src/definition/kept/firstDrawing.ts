/**
 * The small drawing that the kept definition file is written from, as the operations that make it: a card with
 * a name of its own, three stations along the line with a merge gate between two of them, a form of the first
 * station, a part of the platform that the first station uses, and a slot of the product. Its needs are one of
 * each kind that a file writes: an amount, a count, a word, a flag and a list.
 */
export const FIRST_DRAWING = [
  { op: 'addShape', id: 'card', concept: 'abstract-definition', label: 'City bikes', position: { x: 0, z: -300 } },
  { op: 'addShape', id: 'intake', concept: 'abstract-station-intake', label: 'Intake', position: { x: 0, z: 0 }, factory: { facts: { 'needs.max-wait': '5 min' } } },
  { op: 'addShape', id: 'specify', concept: 'abstract-station-specify', label: 'Specify', position: { x: 300, z: 0 }, factory: { facts: { 'needs.spec-location': 'in-repo', 'needs.questions-max': '3' } } },
  { op: 'addShape', id: 'merge', concept: 'abstract-gate-merge', label: 'Merge gate', position: { x: 600, z: 0 }, factory: { facts: { 'needs.mode': 'human-on-exception', 'needs.audit-trail': 'Yes' } } },
  { op: 'addShape', id: 'build', concept: 'abstract-station-build', label: 'Build', position: { x: 900, z: 0 }, factory: { facts: { 'needs.max-attempts': '3' } } },
  { op: 'addShape', id: 'schedule', concept: 'abstract-slot', label: 'Schedule', position: { x: 0, z: 300 }, factory: { facts: { is: 'intake-schedule' } } },
  { op: 'addShape', id: 'runtime', concept: 'abstract-slot', label: 'Runtime', position: { x: 300, z: 300 }, factory: { facts: { is: 'platform-isolated-runtime', 'needs.platforms': '[linux-x64, linux-arm64]' } } },
  { op: 'addShape', id: 'rentals', concept: 'abstract-slot', label: 'Rentals DB', position: { x: 600, z: 300 }, factory: { facts: { is: 'relational-db', 'needs.api-compat': 'postgres', 'needs.branching': 'true' } } },
  { op: 'connect', from: 'intake', to: 'specify' },
  { op: 'connect', from: 'specify', to: 'merge' },
  { op: 'connect', from: 'merge', to: 'build' },
  { op: 'connect', from: 'schedule', to: 'intake' },
  { op: 'connect', from: 'intake', to: 'runtime', factory: { role: 'uses' } },
] as const

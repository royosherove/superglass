import { FIRST_DRAWING } from './firstDrawing.ts'

/**
 * The first drawing with what a file holds beyond its slots, as the operations that make it: a standing check
 * that keeps a decision for a person and turns a change down, one that finds drift, with a value and how often
 * it runs, and the gate for a change of a binding, which is written with the first of them. And with what
 * differs in a place: the card names an environment and a kind of change, the slot of the product needs
 * something else in that environment, and the merge gate is left to a rule in that kind of change. An operation
 * that changes a shape says its facts whole.
 */
export const SECOND_DRAWING = [
  ...FIRST_DRAWING,
  { op: 'addShape', id: 'binding', concept: 'abstract-gate-binding-change', label: 'Binding gate', position: { x: 900, z: 300 }, factory: { facts: { 'needs.mode': 'human-approves' } } },
  { op: 'addShape', id: 'keeps', concept: 'abstract-slot', label: 'A person decides', position: { x: 0, z: 600 }, factory: { facts: { check: 'person-decides', 'with.when': '[no-way-back, data-leaves-region]', 'on-break': 'refuse', about: 'A person decides what cannot be taken back.' } } },
  { op: 'addShape', id: 'fresh', concept: 'abstract-slot', label: 'Fresh evidence', position: { x: 300, z: 600 }, factory: { facts: { check: 'evidence-fresh', 'with.max-age': '90 days', every: '1 day', 'on-break': 'propose' } } },
  { op: 'updateShape', shape: 'card', factory: { facts: { 'scopes.environment.dev': '{}', 'scopes.lane.docs': '{ change: documentation, level: L4 }' } } },
  { op: 'updateShape', shape: 'rentals', factory: { facts: { is: 'relational-db', 'needs.api-compat': 'postgres', 'needs.branching': 'true', per: 'environment', 'scopes.environment.dev': '{ needs: { branching: false } }' } } },
  { op: 'updateShape', shape: 'merge', factory: { facts: { 'needs.mode': 'human-on-exception', 'needs.audit-trail': 'Yes', per: 'lane', 'scopes.lane.docs': '{ needs: { mode: automated } }' } } },
] as const

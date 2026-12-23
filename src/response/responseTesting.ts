import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { chanceFrom } from '../threats/largeDrawings'
import { INCIDENT } from '../threats/stride'
import { made } from '../threats/testing'
import type { Made } from '../threats/testing'
import { EVIDENCE, FORK, RESPONSE_ACTION, RESPONSE_PHASE } from './responseRead'

/** Where a Response phase stands on the plan: its centre, its width and its depth. */
type Outline = readonly [x: number, z: number, width: number, depth: number]

/** A drawing that a row makes for itself with the things of an incident response. Each answers what it laid; a name is the id until a row says another. */
export interface Drawn extends Made {
  phase(id: ID, layer: ID, outline: Outline): NodeItem
  /** A shape of the kind given (none: a plain shape), with who holds it where a row says so. */
  thing(id: ID, layer: ID, x: number, z: number, concept?: string, owner?: string): NodeItem
  /** A connector with the word on it and the outcome that sends work this way. */
  way(from: ID, to: ID, word?: string, on?: string): EdgeItem
}

export function drawn(layers: readonly ID[] = ['ground']): Drawn {
  const d = made(layers)
  return {
    ...d,
    phase: (id, layer, outline) => d.doc.nodes[d.zone(id, layer, outline, RESPONSE_PHASE)],
    thing(id, layer, x, z, concept, owner) {
      const shape = d.doc.nodes[d.shape(id, layer, x, z)]
      // Said after the making, as the zones of the threats' rows are: the maker keeps only a concept of a pack that is there.
      shape.concept = concept
      if (owner !== undefined) shape.factory = { facts: { owner } }
      return shape
    },
    way(from, to, word = '', on = '') {
      const edge = d.doc.edges[d.flow(from, to)]
      edge.label = word
      if (on) edge.factory = { on }
      return edge
    },
  }
}

/** A small response of a laundry: two Response phases laid east first, a Response action, a step that names nobody, a fork with two ways out, and Evidence on the layer below. */
export function laundry(): Drawn {
  const d = drawn(['cellar', 'ground'])
  d.thing('flood', 'ground', -600, 0, INCIDENT).label = 'Water on the floor'
  d.phase('dry', 'ground', [600, 0, 400, 800]).label = 'Dry out'
  d.phase('stop', 'ground', [0, 0, 400, 800]).label = 'Stop the water'
  d.thing('tap', 'ground', 0, -300, RESPONSE_ACTION, 'Keeper').label = 'Close the main tap'
  d.thing('look', 'ground', 0, 0).label = 'Look under the machines'
  d.thing('still', 'ground', 0, 300, FORK, 'Keeper').label = 'Still running?'
  d.thing('mop', 'ground', 600, -300, undefined, 'Helper').label = 'Mop the floor'
  d.thing('hose', 'cellar', 0, 0, EVIDENCE).label = 'Split hose'
  d.way('still', 'tap', 'aye')
  d.way('still', 'mop', '', 'nay')
  return d
}

/** Words of the length given that a line must write out mark by mark: the mark that turns the order of a line, a quote and a backslash in turn. */
export const heavyWords = (length: number, from = 0): string => Array.from({ length }, (_, at) => String.fromCodePoint([0x202e, 0x22, 0x5c][(at + from) % 3])).join('')

/**
 * A response made from a number: up to forty Response phases, up to three hundred shapes of every kind in them and
 * beside them, connectors by chance, and names from one letter to words that a line writes out mark by mark.
 * The same number makes the same drawing.
 */
export function seededResponse(seed: number): ArchDocument {
  const chance = chanceFrom(Math.imul(seed, 2654435761))
  const below = (count: number): number => Math.floor(chance() * count)
  const words = (at: number): string => (below(2) === 0 ? heavyWords(1 + below(60), at) : `thing ${at}`)
  const d = drawn(['low', 'high'])
  const layer = (): string => (below(4) === 0 ? 'low' : 'high')
  const phases = below(41)
  for (let at = 0; at < phases; at++) d.phase(`phase ${at}`, layer(), [below(8) * 500, below(3) * 500, 900, 900]).label = words(at)
  const shapes = below(301)
  for (let at = 0; at < shapes; at++) {
    const concept = [undefined, undefined, RESPONSE_ACTION, FORK, EVIDENCE, INCIDENT][below(6)]
    d.thing(`shape ${at}`, layer(), below(4500) - 250, below(1500) - 250, concept, below(2) === 0 ? words(at) : undefined).label = words(at)
  }
  for (let at = 0; at < 2 * shapes; at++) d.way(`shape ${below(shapes)}`, `shape ${below(shapes)}`, below(2) === 0 ? words(at) : '', below(2) === 0 ? words(at) : '')
  return d.doc
}

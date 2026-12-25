import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { resolveUiActions, UiActionError } from './view'

/**
 * What the reader of view commands says to a name of a shape, written out whole: which shape a name finds
 * where several could be meant, and the sentence of each refusal.
 */

/**
 * A ferry terminal. Two gates bear one label; `ramp` bears the id of the kiosk as its label; `quiet` bears
 * nothing; three boards bear one label in three spellings; four shapes bear a word that every object of the
 * language answers to, one of them as its id. The waiting hall opens a diagram of its own, whose vending
 * machine bears the id of a gate of the terminal.
 */
function terminal(): ArchDocument {
  const doc = createDocument('Ferry terminal')
  const stand = (nodes: ArchDocument['nodes'], id: ID, label: string): void => {
    nodes[id] = createNode({ id, layerId: doc.groundLayerId, x: Object.keys(nodes).length * 200, z: 0, label })
  }
  const main: Array<[ID, string]> = [
    ['gate1', 'Ticket gate'],
    ['gate2', 'Ticket gate'],
    ['ramp', 'kiosk'],
    ['kiosk', 'Coffee kiosk'],
    ['quiet', ''],
    ['board1', 'Departure  Board'],
    ['board2', 'departure board'],
    ['board3', 'Departure Board'],
    ['locker', '__proto__'],
    ['desk', 'constructor'],
    ['bell', 'toString'],
    ['hasOwnProperty', 'Lost property'],
    ['hall', 'Waiting hall'],
  ]
  for (const [id, label] of main) stand(doc.nodes, id, label)
  doc.nodes.hall.explodesTo = 'hallInside'
  const inside: ArchDocument['nodes'] = {}
  const hallShapes: Array<[ID, string]> = [
    ['bench', 'Bench'],
    ['clock', 'Clock'],
    ['gate1', 'Vending machine'],
    ['stall', 'Coffee kiosk'],
  ]
  for (const [id, label] of hallShapes) stand(inside, id, label)
  doc.diagrams = { hallInside: { id: 'hallInside', name: 'Hall inside', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: inside, edges: {}, views: [] } }
  return doc
}

/** What the reader says to a request: the actions that it made of it, or the sentence of its refusal. */
function said(ask: unknown, stage: ID | null): unknown {
  try {
    return resolveUiActions(terminal(), ask, { diagram: stage })
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
}

const select = (...shapes: string[]): unknown => ({ type: 'select', shapes })

/** Each try: what it holds, the request, the diagram on the stage (the terminal itself where none is named), and the answer whole. */
const TRIES: Array<{ what: string; ask: unknown; stage?: ID; says: unknown }> = [
  { what: 'a label that two shapes bear is refused with both ids', ask: select('Ticket gate'), says: 'actions[0] (select): "shapes[0]" "Ticket gate" is ambiguous: 2 shapes in the diagram have that label (gate1, gate2). Use the id.' },
  { what: 'a label as written names that shape alone, although others bear it in another spelling', ask: select('Departure Board'), says: [{ type: 'select', shapes: ['board3'], connectors: [] }] },
  { what: 'a label in a spelling that no shape bears names every shape of that label, whatever its spelling', ask: select('DEPARTURE BOARD'), says: 'actions[0] (select): "shapes[0]" "DEPARTURE BOARD" is ambiguous: 3 shapes in the diagram have that label (board1, board2, board3). Use the id.' },
  { what: 'a name that is the id of one shape and the label of another names the first', ask: select('kiosk'), says: [{ type: 'select', shapes: ['kiosk'], connectors: [] }] },
  { what: 'a name that nothing bears is refused with what is close', ask: { type: 'showOnly', shapes: ['Coffee kiosq'] }, says: 'actions[0] (showOnly): "shapes[0]" "Coffee kiosq" is not the id or the label of a shape in the diagram. Did you mean "Coffee kiosk"?' },
  { what: 'a name that nothing bears and nothing is close to is refused', ask: select('Harbour master'), says: 'actions[0] (select): "shapes[0]" "Harbour master" is not the id or the label of a shape in the diagram.' },
  { what: 'a shape that bears nothing is named by its id alone', ask: { type: 'view', fit: ['quiet'] }, says: [{ type: 'view', fit: ['quiet'] }] },
  { what: 'four spellings of one label in one list name the one shape once', ask: select('Coffee kiosk', 'COFFEE KIOSK', ' coffee\tkiosk ', 'coffee  Kiosk'), says: [{ type: 'select', shapes: ['kiosk'], connectors: [] }] },
  { what: 'a label __proto__ is found as any other', ask: select('__proto__'), says: [{ type: 'select', shapes: ['locker'], connectors: [] }] },
  { what: 'a label constructor is found in another case', ask: select('CONSTRUCTOR'), says: [{ type: 'select', shapes: ['desk'], connectors: [] }] },
  { what: 'a label toString is found', ask: { type: 'showOnly', shapes: ['toString'] }, says: [{ type: 'showOnly', shapes: ['bell'] }] },
  { what: 'a name valueOf that nothing bears is refused', ask: select('valueOf'), says: 'actions[0] (select): "shapes[0]" "valueOf" is not the id or the label of a shape in the diagram.' },
  { what: 'an id hasOwnProperty is found, and so is the label of its shape', ask: { type: 'view', fit: ['hasOwnProperty', 'lost property'] }, says: [{ type: 'view', fit: ['hasOwnProperty'] }] },
  { what: 'pick takes a shape of an inner diagram that is named from the main one', ask: { type: 'playback', do: 'pause', pick: 'bench' }, says: [{ type: 'playback', do: 'pause', pick: 'bench' }] },
  { what: 'a breakpoint takes a shape of an inner diagram by its label in another case', ask: { type: 'breakpoint', do: 'set', shape: 'CLOCK' }, says: [{ type: 'breakpoint', do: 'set', shape: 'clock' }] },
  { what: 'a breakpoint refuses a shape of an inner diagram whose id a shape of the stage bears', ask: { type: 'breakpoint', do: 'set', shape: 'Vending machine' }, says: 'actions[0] (breakpoint): "shape" "Vending machine" is gate1 in sub-diagram "Hall inside" (hallInside), but the diagram has another shape with the id gate1. Open its diagram first (openDiagram), then name it.' },
  { what: 'pick refuses a label that two shapes of the stage bear', ask: { type: 'playback', do: 'pause', pick: 'ticket gate' }, says: 'actions[0] (playback): "pick" "ticket gate" is ambiguous: 2 shapes in the diagram have that label (gate1, gate2). Use the id.' },
  {
    what: 'in one list a name is of the main diagram, behind openDiagram of the inner one, and behind closeDiagram of the main one again',
    ask: [select('Coffee kiosk'), { type: 'openDiagram', shape: 'Waiting hall' }, select('COFFEE KIOSK'), { type: 'closeDiagram' }, select('coffee kiosk')],
    says: [{ type: 'select', shapes: ['kiosk'], connectors: [] }, { type: 'openDiagram', shape: 'hall' }, { type: 'select', shapes: ['stall'], connectors: [] }, { type: 'closeDiagram' }, { type: 'select', shapes: ['kiosk'], connectors: [] }],
  },
  { what: 'behind openDiagram a label of the main diagram is refused with where it is', ask: [{ type: 'openDiagram', shape: 'hall' }, select('Ticket gate')], says: 'actions[1] (select): "shapes[0]" "Ticket gate" is not the id or the label of a shape in sub-diagram "Hall inside" (hallInside). There is one in the main diagram: close the inner diagram first (closeDiagram).' },
  { what: 'from an inner diagram pick takes a shape of the main one', ask: { type: 'playback', do: 'pause', pick: 'Lost property' }, stage: 'hallInside', says: [{ type: 'playback', do: 'pause', pick: 'hasOwnProperty' }] },
]

describe('a name of a shape at the reader of view commands', () => {
  it.each(TRIES)('$what', ({ ask, stage, says }) => {
    expect(said(ask, stage ?? null)).toEqual(says)
  })
})

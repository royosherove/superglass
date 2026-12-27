import { tiny } from '../../samples/testing'
import { connectorsFrom, selectionIs, shapeNamed } from '../facts'
import type { Facts, Tutorial } from '../types'
import { layerOf } from './shared/facts'
import { asPractice } from './shared/practice'
import { rowOf } from './shared/row'
import { addLayerAbove, sendToLayerAbove } from './shared/tasks'

/**
 * "Build a drawing": building in Basic. On three shapes, Client, Route and Database, the person finds a shape in
 * the palette, drops and names it, selects two shapes and joins them, puts both on a layer of their own, changes a
 * connector's kind of line, looks at the drawing in 3D and at the ways it leaves the app.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * order of the tasks stands on: after "Connect the selected shapes" the two shapes are still selected, so the
 * connectors are selected (by the row in the Edit menu: that command has no key) before their kind of line is changed;
 * "Add layer above" keeps the selection.
 *
 * A shape in hand is dropped where the pointer rests on the stage, by a click as by the key (and on a free place
 * when the pointer is off the stage): with the pointer over Route the key drops the diamond ON Route, and the
 * two then share a place. So the sentence asks for an empty place.
 */

/** Whether a connector leads from the shape of one name to the shape of another. */
function joins(facts: Pick<Facts, 'doc'>, from: string, to: string): boolean {
  const source = shapeNamed(facts, from)
  const target = shapeNamed(facts, to)
  return source !== null && target !== null && connectorsFrom(facts, source.id).some((connector) => connector.target.nodeId === target.id)
}

export const tutorial: Tutorial = {
  ...rowOf('drawing'),
  drawing: () => asPractice(tiny()),
  opens: { mode: '2d' },
  tasks: [
    {
      id: 'find',
      say: 'Press {help.palette}, or the button “{title:help.palette}” on the left, then type “diamond” and press {key:Enter}.',
      then: 'Every shape and every command is found this way.',
      point: { place: 'rail.palette' },
      keys: [{ run: 'help.palette' }, { type: 'diamond' }, { press: 'Enter' }],
      done: (now) => now.ui.tool === 'place' && now.ui.placing?.kind === 'diamond',
    },
    {
      id: 'drop',
      say: 'Drop it on an empty place with a click or {edit.drop}, then type “Check” and press {key:Enter}.',
      point: { region: 'stage' },
      keys: [{ run: 'edit.drop' }, { type: 'Check' }, { press: 'Enter' }],
      // A shape that was not there as the task began is named Check, and its name is no longer being typed.
      done: (now, began) => {
        const check = shapeNamed(now, 'Check')
        return check !== null && !(check.id in began.doc.nodes) && now.ui.editing === null
      },
    },
    {
      id: 'select',
      say: 'Click Client, or press {select.next} until it is marked.',
      point: { shape: 'Client' },
      keys: [{ select: 'Client' }],
      done: (now) => selectionIs(now, ['Client']),
    },
    {
      id: 'both',
      say: 'Press {select.add}, then {select.next} until Check is marked too, or hold {key:Shift} and click Check.',
      point: { shape: 'Check' },
      keys: [{ select: ['Client', 'Check'] }],
      done: (now) => selectionIs(now, ['Client', 'Check']),
    },
    {
      id: 'join',
      say: 'Press {insert.connector}, or choose “{title:insert.connector}” in the Insert menu.',
      // The pointer's way names the tool and no key: with single-key shortcuts off its key is printed as the
      // palette's key and the tool's title, and the sentence was then longer than a sentence may be.
      then: 'A connector, from the first you chose to the second. With the connector tool, drag from one shape to the other.',
      point: { menu: 'insert', row: 'insert.connector' },
      keys: [{ run: 'insert.connector' }],
      done: (now, began) => joins(now, 'Client', 'Check') && !joins(began, 'Client', 'Check'),
    },
    {
      id: 'layer',
      ...addLayerAbove,
      then: 'A layer is a sheet of its own; this one lies above the one you were on.',
    },
    {
      id: 'lift',
      ...sendToLayerAbove,
      then: 'The two shapes you selected stand on the new layer now.',
      done: (now, began) => layerOf(now, shapeNamed(now, 'Check')) > layerOf(began, shapeNamed(began, 'Check')),
    },
    {
      id: 'lines',
      // The row by the words on it (src/ui/chrome/menuSpec.ts): the lessons' test holds them against that file.
      say: 'In the Edit menu, choose Select: “The connectors of the selected shapes”, or find it with {help.palette}.',
      then: 'The connectors of the two shapes are marked.',
      point: { menu: 'edit', row: 'select.connectors' },
      // No key of its own: its row in the Edit menu or the list of commands, as the sentence says.
      keys: [{ run: 'select.connectors' }],
      done: (now) => now.ui.selection.edgeIds.length > 0 && now.ui.selection.nodeIds.length === 0,
    },
    {
      id: 'line',
      say: 'In the Edit menu, choose Connector, then: “{title:style.cycleRouting}”.',
      then: 'A connector is right-angled, straight or curved.',
      point: { menu: 'edit', row: 'style.cycleRouting' },
      keys: [{ run: 'style.cycleRouting' }],
      done: (now, began) => Object.values(now.doc.edges).some((connector) => connector.id in began.doc.edges && began.doc.edges[connector.id].routing !== connector.routing),
    },
    {
      id: 'threeD',
      say: 'Press {view.3d}, or 3D at the top.',
      then: 'Each layer is a sheet in space.',
      point: { place: 'top.mode' },
      keys: [{ run: 'view.3d' }],
      done: (now) => now.ui.viewMode === '3d',
    },
    {
      id: 'export',
      say: 'Press {file.export}, or the button “{title:file.export}”, look at the ways a drawing leaves the app, then press {key:Escape}.',
      point: { command: 'file.export' },
      keys: [{ run: 'file.export' }, { press: 'Escape' }],
      done: [(now) => now.ui.dialog === 'export', (now) => now.ui.dialog === null],
    },
  ],
}

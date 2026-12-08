import { CONNECT_GAP } from '../../commands/connected'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { drawingOnStage } from '../../ui/tutorials/places'
import { connectorsFrom, selectionIs, shapeNamed } from '../facts'
import type { Facts, Tutorial } from '../types'
// The lessons' seat's own: a question two lessons more ask (the work has moved on), and what the row of the table
// says of this lesson. Both are read, not written again.
import { playsOn } from './shared/facts'
import { rowOf } from './shared/row'

/**
 * "First steps": the tutorial a newcomer is offered first. AI factory, Build, flat, on a drawing of two boxes,
 * "Order" joined to "Pack". The person looks round, joins a shape of their own to the END of the line, names it,
 * and watches one piece of work travel through all three; then the same drawing in 3D, and Undo.
 *
 * Each task was carried out by real keys in the app before it was written down; where the app did otherwise
 * than a sentence said, the sentence was changed.
 *
 * Seeing the whole drawing again comes AFTER the new shape has its name, not before Pack is marked: a shape added
 * to the right of another moves the view with it, and at 1280 x 720 the first shape then stands off the stage.
 * So the person frames all three themselves, by the key that does it, before work travels through them.
 */

/**
 * Two boxes, the second where the app itself puts a shape it adds to the right of another: the drawing is then
 * framed with room to spare at its sides, and the shape the person joins to it is followed by the framing.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Practice: First steps')
  const box = (label: string, x: number): NodeItem => createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label, x, z: 0 })
  const order = box('Order', 0)
  const pack = box('Pack', order.size.width + CONNECT_GAP)
  const joined = createEdge({ source: order.id, target: pack.id })
  doc.nodes[order.id] = order
  doc.nodes[pack.id] = pack
  doc.edges[joined.id] = joined
  return doc
}

/** The shapes joined to Pack: where each connector that leaves Pack arrives. */
function joinedToPack(facts: Facts): NodeItem[] {
  const pack = shapeNamed(facts, 'Pack')
  if (!pack) return []
  return connectorsFrom(facts, pack.id).flatMap((way) => facts.doc.nodes[way.target.nodeId] ?? [])
}

/** This lesson's own facts: whether the stage shows the whole drawing. */
interface Own {
  whole: boolean
}

function own(): Own {
  return { whole: drawingOnStage() }
}

/** Whether the stage showed the whole drawing as these facts were read. */
function whole(facts: Facts): boolean {
  return (facts.own as Partial<Own> | undefined)?.whole === true
}

export const tutorial: Tutorial = {
  ...rowOf('firstSteps'),
  drawing,
  opens: { view: 'build', mode: '2d' },
  facts: own,
  tasks: [
    {
      id: 'zoom',
      say: 'Zoom in: press {view.zoomIn} or the button “{title:view.zoomIn}”, or scroll.',
      then: 'This is a practice drawing: nothing here is kept.',
      point: { command: 'view.zoomIn' },
      keys: [{ run: 'view.zoomIn' }],
      done: (now, began) => now.ui.zoomPercent > began.ui.zoomPercent,
    },
    {
      id: 'select',
      say: 'Click the shape named Pack, or press {select.next} until it is marked.',
      point: { shape: 'Pack' },
      keys: [{ select: 'Pack' }],
      done: (now) => selectionIs(now, ['Pack']),
    },
    {
      id: 'join',
      say: 'Press {insert.connected.east}, or choose Connected shape, then: “To the right”, in the Insert menu.',
      then: 'A new shape, joined to Pack by a connector. Its name is ready to type.',
      point: { menu: 'insert', row: 'insert.connected.east' },
      keys: [{ run: 'insert.connected.east' }],
      // A connector from Pack to a shape that was not there as the task began: whatever else was drawn meanwhile.
      done: (now, began) => joinedToPack(now).some((shape) => began.doc.nodes[shape.id] === undefined),
    },
    {
      id: 'name',
      say: 'Type a name for it, then press {key:Enter}.',
      point: { shape: 'Box' },
      keys: [{ type: 'Ship' }, { press: 'Enter' }],
      // A shape joined to Pack has another name than as the task began, and no name is open any more.
      done: (now, began) => now.ui.editing === null && joinedToPack(now).some((shape) => shape.label.trim() !== '' && shape.label !== (began.doc.nodes[shape.id]?.label ?? 'Box')),
    },
    {
      id: 'fit',
      say: 'Press {view.fit}, or the button “{title:view.fit}”, to see the whole drawing again.',
      point: { command: 'view.fit' },
      keys: [{ run: 'view.fit' }],
      // The thing itself, by any door: the whole drawing is on the stage, and it was not as the task began.
      // Backing off alone is not it: a notch of the wheel leaves the first shape off the stage.
      done: (now, began) => whole(now) && !whole(began),
      // Where the whole drawing is on the stage already as the task begins (the person pressed the key before
      // the name was typed), the task is done by the command itself, by its key or the ringed button: once it
      // has run since the task began, the moment the whole drawing is on the stage (at once; or, where the
      // person had moved it off by hand, as the fit brings it back). Never by the view having moved: the stage
      // moves the drawing by itself when the card over it changes its height, and any key released after that
      // would do the task.
      ran: (now) => whole(now),
    },
    {
      id: 'play',
      say: 'Press {run.toggle}, or the Play button under the drawing.',
      then: 'One piece of work travels from shape to shape: a drawing here can be run.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }],
      // Something of a run since the task began (it plays where it did not, or stands at another step), and then
      // the work has moved on to the second connector: a run played before this task is not this one.
      done: [(now, began) => (now.run.playing && !began.run.playing) || now.run.beat !== began.run.beat, playsOn],
    },
    {
      id: 'threeD',
      say: 'Press {view.3d}, or 3D at the top.',
      then: 'The same drawing in 3D.',
      point: { place: 'top.mode' },
      keys: [{ run: 'view.3d' }],
      done: (now) => now.ui.viewMode === '3d',
    },
    {
      id: 'flat',
      say: 'Press {view.2d}, or 2D at the top, to lay it flat again.',
      point: { place: 'top.mode' },
      keys: [{ run: 'view.2d' }],
      done: (now) => now.ui.viewMode === '2d',
    },
    {
      id: 'undo',
      say: 'Everything can be taken back: press {edit.undo}, or choose Undo in the Edit menu.',
      point: { menu: 'edit', row: 'edit.undo' },
      keys: [{ run: 'edit.undo' }],
      done: (now, began) => now.undo < began.undo,
    },
  ],
  end: 'That is the whole of it: shapes, connectors, and work that travels.',
}

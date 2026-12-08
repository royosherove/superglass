/**
 * The 3D models of the open drawing, as the stage holds them: one for each stored file that a standing shape
 * draws, by the file's hash, in one of four states.
 * - ASKED: its bytes are on their way from the workspace's store.
 * - HERE: the page has read its form; its flat picture joins it once the worker has painted it.
 * - NOT HERE: the store did not answer, or this tab has none and the bytes are not inside the drawing. It is
 *   asked again when the entry gains its bytes (those a browser keeps beside the autosaved drawing come back a
 *   moment after the page has started) and when the connection comes.
 * - CANNOT BE DRAWN: final. Its bytes are not a model's form.
 *
 * WHAT BOUNDS IT. A drawing may be a stranger's, so what an entry says of its model is a claim and sizes nothing:
 * a model's triangles are reckoned from its length alone, the store's answer is held to that length before a byte
 * of it is taken, and the form is read by its own reader, which is bound by the form's exact length.
 * THE STAGE'S SUM: the triangles of every shape that stands by a model are added up in the drawing's order, and a
 * shape whose model would take the sum past `MODEL_LIMITS.trianglesDrawn` shows its plate and says so. A model
 * that no shape draws is not read, and one that no shape of the open drawing draws any more is let go.
 *
 * Fetched with the reader of models, when the first shape that stands by one is drawn (stageModels.ts).
 */
import { bytesOfPayload, payloadOf } from '../../files/base64'
import type { FileTable } from '../../files/table'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { bytesOfLength } from '../../remote/files'
import { useRemote } from '../../remote/status'
import { bodyModel } from '../../solid/body'
import type { ModelFile } from '../../solid/body'
import { bodyOfStored, MODEL_LIMITS, pictureOfStored, trianglesOfStored } from '../../solid/model'
import { useDoc } from '../../store/docStore'
import { showModels, WAITING } from './stageModels'
import type { ModelHere, ModelShown } from './stageModels'

/** Not here, and not asked of the store since the connection came: it is asked once it has. */
const UNASKED: ModelShown = { state: 'not-here' }
/** Not here, by the store's own answer: it is not asked again until the connection comes anew. */
const ABSENT: ModelShown = { state: 'not-here' }
const CANNOT: ModelShown = { state: 'cannot' }
const TOO_MANY: ModelShown = { state: 'too-many' }

type Drawing = Pick<ArchDocument, 'nodes' | 'files'>

const held = new Map<string, ModelShown>()
let drawing: Drawing = { nodes: {} }
let past: ReadonlySet<ID> = new Set()
let wasConnected = false

/**
 * The form the page has just made of a dropped file, until its shape asks for it: one at the most, so that a new
 * model is not fetched back from the store it was sent to a moment ago.
 */
let arriving: { hash: string; bytes: Uint8Array } | null = null

export function modelArrives(hash: string, bytes: Uint8Array): void {
  arriving = { hash, bytes }
}

/** Lets go of the form of a drop once its shape was placed, or was not: a form that no shape asked for is not kept. */
export function arrivalOver(hash: string): void {
  if (arriving?.hash === hash) arriving = null
}

/** How long the shapes' views wait to be told of what came after an open: about a frame. */
const FRAME = 16
let telling: ReturnType<typeof setTimeout> | null = null

/** What each shape of the drawing that stands by a model shows now, told to the shapes' views: a telling that waited is this one. */
function show(): void {
  if (telling !== null) clearTimeout(telling)
  telling = null
  const shown = new Map<ID, ModelShown>()
  for (const node of drawing.files ? Object.values(drawing.nodes) : []) {
    const model = bodyModel(node, drawing.files)
    if (model) shown.set(node.id, modelShown(node.id, model))
  }
  showModels(shown)
}

/**
 * Tells the shapes' views what has changed, once, a frame from now. A telling walks every shape of the drawing,
 * and the answers of a store and of the painter come one by one: a thousand of them are one walk, not a thousand.
 */
function tellSoon(): void {
  telling ??= setTimeout(show, FRAME)
}

function put(hash: string, shown: ModelShown): void {
  if (held.get(hash) === shown) return
  held.set(hash, shown)
  tellSoon()
}

/** Marks a model as on its way. What comes for it later is taken only while the model still shows this very mark: not once it was let go or asked anew. */
function asked(hash: string): ModelShown {
  const asking: ModelShown = { state: 'asked' }
  put(hash, asking)
  return asking
}

/**
 * The stage's sum over a drawing: the models its shapes draw, by their hash, and the shapes whose model is past
 * the bound. A shape whose file is of no form's length draws nothing and counts for nothing.
 */
export function stageSum(nodes: Readonly<Record<ID, NodeItem>>, files: FileTable | undefined): { drawn: Map<string, ModelFile>; past: Set<ID> } {
  const drawn = new Map<string, ModelFile>()
  const over = new Set<ID>()
  let sum = 0
  for (const node of files ? Object.values(nodes) : []) {
    const model = bodyModel(node, files)
    const triangles = model && trianglesOfStored(model.bytes)
    if (!model || triangles === null) continue
    if (sum + triangles > MODEL_LIMITS.trianglesDrawn) over.add(node.id)
    else {
      sum += triangles
      drawn.set(model.hash, model)
    }
  }
  return { drawn, past: over }
}

/**
 * THE PICTURES' OWN SUM. A flat picture is up to 256 by 256 pixels on the page and a texture on the card however
 * few triangles its model has, so the sum of triangles does not bound the pictures: this many models of a drawing
 * get one. A model past it stands in 3D, and is its plate and its name in the flat view.
 */
const PICTURES = 64
/** After this many pictures that came back with none, one after another, the models of a drawing are asked for no more: the painter cannot paint them in its time. */
const PICTURES_FAILED = 3
/** The models whose flat picture is asked for or in hand, by their hash. */
const pictured = new Set<string>()
let picturesFailed = 0

/** The bytes as a buffer of their own: a message to the worker copies the whole buffer under the bytes it is given. */
const ownBuffer = (bytes: Uint8Array): Uint8Array => (bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice())

/** Reads a model's form on the page, by the form's own reader, and asks the worker for its flat picture where the pictures' sum has room: 3D never waits for the picture. */
function read(model: ModelFile, bytes: Uint8Array): void {
  const body = bytes.length === model.bytes ? bodyOfStored(bytes) : null
  if (!body) return put(model.hash, CANNOT)
  const here: ModelHere = { state: 'here', hash: model.hash, body, picture: null }
  put(model.hash, here)
  if (pictured.size >= PICTURES || picturesFailed >= PICTURES_FAILED) return
  pictured.add(model.hash)
  void pictureOfStored(ownBuffer(bytes)).then((picture) => {
    // Let go, or read anew, while the painter worked: its place among the pictures went with it.
    if (held.get(model.hash) !== here) return
    if (!picture) {
      pictured.delete(model.hash)
      picturesFailed++
      return
    }
    // A picture has come, so the painter does paint in its time: those that came back with none are counted anew.
    picturesFailed = 0
    put(model.hash, { ...here, picture })
  })
}

/** A form in hand that waits to be read: the mark its model showed when it was put in line, and its bytes once they are needed. */
interface InLine {
  model: ModelFile
  asking: ModelShown
  bytes: () => Uint8Array
}

const line: InLine[] = []
let turnTaken = false

/**
 * ONE FORM A TURN. Reading a form is work on the page's thread (its bytes are decoded where they are inside the
 * drawing, and walked once). The first form of a turn is read at once and each further one in a turn of its own,
 * so that a drawing which opens with several gives the thread back between two.
 */
function readInTurn(waiting: InLine): void {
  line.push(waiting)
  if (!turnTaken) readNext()
}

/** Reads the next form in line whose model still shows the mark it was put in line with, and takes the turn. */
function readNext(): void {
  let next = line.shift()
  while (next && held.get(next.model.hash) !== next.asking) next = line.shift()
  if (!next) return
  turnTaken = true
  setTimeout(() => {
    turnTaken = false
    readNext()
  }, 0)
  read(next.model, next.bytes())
}

/** Asks for a model that is not in hand: from the drop that just made it, from inside the drawing, else from the workspace's store while this tab is connected. */
function ask(model: ModelFile, connected: boolean): void {
  const known = held.get(model.hash)
  if (known && known.state !== 'not-here') return
  if (arriving?.hash === model.hash) {
    const { bytes } = arriving
    arriving = null
    return read(model, bytes)
  }
  const inside = payloadOf(model.data)
  if (inside !== null) return readInTurn({ model, asking: asked(model.hash), bytes: () => bytesOfPayload(inside) })
  if (!connected) return put(model.hash, UNASKED)
  if (known === ABSENT) return
  toAsk.push({ model, asking: asked(model.hash) })
  askStore()
}

/** How many models are asked of the workspace's store at a time. */
const ASKS_AT_ONCE = 6
/** The models that wait to be asked of the store, in the drawing's order, each with the mark it showed when it was put in line. */
const toAsk: Array<Pick<InLine, 'model' | 'asking'>> = []
let asksOut = 0

/**
 * A FEW ASKS AT A TIME. Starts the asks that wait while fewer than `ASKS_AT_ONCE` are out, so that a drawing of
 * two thousand models does not send two thousand requests in one call; each answer starts the next. A model that
 * was let go or asked anew while it waited is not asked for.
 */
function askStore(): void {
  while (asksOut < ASKS_AT_ONCE && toAsk.length > 0) {
    const { model, asking } = toAsk.shift()!
    if (held.get(model.hash) !== asking) continue
    asksOut++
    void bytesOfLength(model.hash, model.bytes).then((bytes) => {
      asksOut--
      // Let go, or asked anew, while the store answered: what came is not taken.
      if (held.get(model.hash) === asking) {
        if (bytes === null) put(model.hash, ABSENT)
        else if (bytes === 'other') put(model.hash, CANNOT)
        else readInTurn({ model, asking, bytes: () => bytes })
      }
      askStore()
    })
  }
}

/** Brings what is held in line with a drawing: lets go of every model that none of its shapes draws, and asks for those they draw. */
export function holdModelsOf(doc: Drawing, connected: boolean): void {
  const sum = stageSum(doc.nodes, doc.files)
  drawing = doc
  past = sum.past
  for (const [hash, shown] of [...held]) {
    if (!sum.drawn.has(hash)) {
      held.delete(hash)
      pictured.delete(hash)
    }
    // The connection has come: what its store did not have before may be there now.
    else if (shown === ABSENT && connected && !wasConnected) held.set(hash, UNASKED)
  }
  // Nothing of the drawing before is held: the next one's pictures are asked for anew.
  if (held.size === 0) picturesFailed = 0
  wasConnected = connected
  for (const model of sum.drawn.values()) ask(model, connected)
  // The one telling of an open: whatever the asking changed is in it.
  show()
}

/** What the stage has of a shape's model now. A model with more triangles than its shape's entry counted for is not drawn. */
export function modelShown(id: ID, model: ModelFile): ModelShown {
  const counted = trianglesOfStored(model.bytes)
  if (counted === null) return CANNOT
  if (past.has(id)) return TOO_MANY
  const known = held.get(model.hash) ?? WAITING
  return known.state === 'here' && known.body.triangles > counted ? CANNOT : known
}

/** Follows the open drawing and the connection from the first model on: what is held changes with them. Called once (stageModels.ts). */
export function followDrawing(): void {
  const bring = (): void => holdModelsOf(useDoc.getState().doc, useRemote.getState().connected)
  useDoc.subscribe((now, before) => {
    if (now.doc.nodes !== before.doc.nodes || now.doc.files !== before.doc.files) bring()
  })
  useRemote.subscribe((now, before) => {
    if (now.connected !== before.connected) bring()
  })
  bring()
}

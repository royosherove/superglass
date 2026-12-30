import { hasOfficialArt } from '../art/registry'
import { bodyParts, namesModel, wearFigure } from '../solid/body'
import type { ShapeParts } from '../solid/parts'
import { conceptById, createNode, KINDS } from './defaults'
import type { ConceptSpec } from './defaults'
import { cutTo } from './line'
import { promptSwapped } from './prompt'
import { wasChoice, wasSort } from './shapeWas'
import type { KindChoice, NodeItem, ShapeKind, WasSort } from './types'
import { LIMITS } from './validate'

/**
 * How a shape becomes another sort of shape, at every door: a script's and an agent's `updateShape`
 * (api/ops.ts), and the window's "Change shape…" (the store's `becomeConcept`) and "Change shape to …", which
 * both ask `become`. Pure: `docTheme` is the document's shape theme, which the caller reads (`shapeThemeOf`).
 */

/**
 * What a shape of this sort starts as: the look its kind, its concept and the shape theme give it. `kind` is
 * undefined for a shape that is drawn from a picture.
 */
function startingLook(docTheme: string, node: NodeItem, kind: ShapeKind | undefined): NodeItem {
  const concept = conceptById(node.concept)?.id
  // A picture that is no ready-made shape's (a file's own, or one placed by its name) is its own starting look.
  if (kind === undefined && concept === undefined) return createNode({ kind: 'art', art: node.art, artSvg: node.artSvg, layerId: node.layerId })
  const theme = node.art ? node.art.split('/')[0] : docTheme
  return createNode({ kind, concept, theme, layerId: node.layerId })
}

/** What the shape started as, as the sort it is now. */
const lookNow = (docTheme: string, node: NodeItem): NodeItem => startingLook(docTheme, node, node.kind === 'art' ? undefined : node.kind)

/**
 * Whatever of a shape is still as `from` made it (a dimension, a style value, the label) becomes as `to` makes it;
 * what was changed since is kept. So is what `set` names: a dimension or a style value that somebody set, though
 * it is as `from` made it.
 */
function adopt(node: NodeItem, from: NodeItem, to: NodeItem, set: readonly string[] = []): void {
  const promptWas = node.style.prompt
  for (const key of ['width', 'depth', 'height'] as const) {
    if (node.size[key] === from.size[key] && !set.includes(key)) node.size[key] = to.size[key]
  }
  const style = node.style as unknown as Record<string, unknown>
  const was = from.style as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(to.style)) {
    if (style[key] === was[key] && !set.includes(key)) style[key] = value
  }
  // A word that the old sort alone says (the dashes of a Trust boundary) goes with it, where it is still as that sort laid it.
  for (const key of Object.keys(was)) {
    if (!(key in to.style) && style[key] === was[key] && !set.includes(key)) delete style[key]
  }
  if (node.label === from.label) node.label = to.label
  // A shape that the new sort gives a prompt gets the sign before its first line; a label at its longest gives
  // way at its end, as a typed one does. A shape that loses its prompt here loses the sign as it was laid.
  const { prompt } = node.style
  if (prompt !== promptWas) node.label = cutTo(promptSwapped(node.label, promptWas, prompt), LIMITS.label)
}

/**
 * The prompt goes with the ready-made shape whose file says it: where a shape stops being that ready-made shape
 * and its prompt is the sign of the file, the word is taken off its style, and the sign goes from its label as
 * it was laid (`promptSwapped`): a box that was made a Terminal and is a box again has its words again. A
 * prompt that is another sign than the one of the file stays with the shape, and its label as it is. The inks
 * of that label go the same way: a word that the file laid is taken off, another word stays. So does what the
 * shape was before a turn of notation (`was`), which is said of a ready-made shape alone.
 */
export function promptLeavesWithConcept(node: NodeItem): void {
  delete node.was
  if (node.concept === undefined) return
  const laid = createNode({ concept: node.concept, layerId: node.layerId }).style
  const { prompt, inks } = node.style
  if (inks !== undefined && laid.inks === inks) delete node.style.inks
  if (prompt === undefined || laid.prompt !== prompt) return
  delete node.style.prompt
  node.label = promptSwapped(node.label, prompt, undefined)
}

/**
 * Changes a shape's kind the way the app does: whatever was still as the old kind made it (a dimension, the
 * opacity, the outline) becomes as the new kind makes it, and whatever was changed since is kept. So a box
 * turned into a zone is a flat, translucent zone of a zone's size, not an opaque slab.
 */
export function changeKind(docTheme: string, node: NodeItem, kind: ShapeKind): void {
  const to = startingLook(docTheme, node, kind)
  adopt(node, lookNow(docTheme, node), to)
  // The height of a figure or of a 3D model was its solid's: what it becomes stands as tall as its own kind does.
  if (bodyParts(node) || namesModel(node)) node.size.height = to.size.height
  // A stored file is an image's picture or the 3D model an artwork shape stands by, and does not go on to another
  // kind: an image made of a model would be a card of the form the model is kept in, which nothing opens.
  if (kind !== node.kind) delete node.file
  node.kind = kind
  // Artwork belongs to the kind 'art' only.
  delete node.art
  delete node.artSvg
  wearFigure(node, undefined)
}

/**
 * Makes a shape the plain outline `kind` (the window's "Change shape to …"): it is no longer the ready-made
 * shape it was made as, nor drawn from a picture, and the rule is `changeKind`'s. So an untouched shape is
 * exactly the outline the rail would have dropped, and a name or a colour that was the ready-made shape's stays.
 */
export function becomeOutline(node: NodeItem, kind: ShapeKind): void {
  promptLeavesWithConcept(node)
  delete node.concept
  // A shape that is no ready-made one is drawn the same in every shape theme: none has a say here.
  changeKind('', node, kind)
}

/** Makes a shape the sort that `to` is: its kind, its ready-made shape and its artwork, and no body that the shape had of its own. */
function takeSort(node: NodeItem, to: NodeItem): void {
  node.kind = to.kind
  if (to.concept) node.concept = to.concept
  else delete node.concept
  if (to.art) node.art = to.art
  else delete node.art
  delete node.artSvg
  // Parts are a body, and a shape has one: beside them the file would keep no picture, and a kind that is no artwork no parts.
  wearFigure(node, undefined)
  // Nor does it stay the stored picture or the 3D model it was: a file would win over the ready-made shape's artwork.
  delete node.file
}

/**
 * Gives a shape a figure of parts as its body. A shape that a kind or the shape theme drew takes the style of a
 * figure where nobody changed its own; its name, its size and what it is stay.
 */
export function becomeFigure(docTheme: string, node: NodeItem, parts: ShapeParts): void {
  if (node.kind !== 'art' || (node.concept !== undefined && node.artSvg === undefined && node.parts === undefined)) {
    const { label, size } = node
    adopt(node, { ...lookNow(docTheme, node), label }, { ...createNode({ parts, layerId: node.layerId }), label, size })
    node.kind = 'art'
    delete node.file
  }
  wearFigure(node, parts)
  delete node.art
  delete node.artSvg
}

/**
 * Says what a shape with a body of its own is, and leaves that body, its size and its colours as they are. A
 * name and a data flow that its old concept gave it become those of the new one. With no concept the shape is
 * nothing in particular again, and keeps its name.
 */
export function takeMeaning(node: NodeItem, concept: ConceptSpec | undefined): void {
  const was = conceptById(node.concept)
  if (was && concept && node.label === was.label) node.label = concept.label
  if (JSON.stringify(node.sim ?? {}) === JSON.stringify(was?.sim ?? {})) {
    if (concept?.sim) node.sim = { ...concept.sim }
    else delete node.sim
  }
  delete node.was
  if (concept) node.concept = concept.id
  else delete node.concept
}

/**
 * Lays another sort on a shape for the way it is written alone: outline, size, colours and picture follow where
 * nobody changed them. The label stays (but for the sign of a prompt, which goes and comes with its style), and
 * so does the data flow. `set`: what somebody set, by its names, though it reads as untouched.
 */
function rewrite(docTheme: string, node: NodeItem, to: NodeItem, set?: readonly string[]): void {
  const wasOfficial = hasOfficialArt(node)
  const { label } = node
  adopt(node, { ...lookNow(docTheme, node), label }, { ...to, label }, set)
  takeSort(node, to)
  arriveUpright(node, wasOfficial)
}

/**
 * Turns a shape back into what it was before its drawing was turned to a notation, and takes the word off.
 * Answers whether it did: a shape that says no `was`, or one that nobody knows, stays what it is.
 */
export function turnBack(docTheme: string, node: NodeItem): boolean {
  const { was, layerId } = node
  delete node.was
  if (was === undefined || node.concept === undefined) return false
  const sort = wasSort(was)
  if (typeof sort === 'string' && !conceptById(sort)) return false
  // A figure was turned by its word alone.
  if (bodyParts(node)) {
    if (typeof sort === 'string') node.concept = sort
    else delete node.concept
    return true
  }
  rewrite(docTheme, node, createNode({ ...wasChoice(was), theme: docTheme, layerId }), typeof was === 'object' && 'set' in was ? was.set : [])
  return true
}

/**
 * Turns a shape into a concept, drawn the way the document's shape theme draws it. Like `changeKind`: whatever
 * was still as the old sort made it (the shape or picture, a dimension, a colour, the label, the flow behaviour)
 * becomes as the new concept makes it, and whatever was changed since is kept. This is what keeps a shape whose
 * concept changes consistent: it does not stay a picture of what it used to be. A shape of a notation that is
 * given another concept turns back first (`turnBack`), so that it becomes what the shape it was would have.
 */
export function becomeConcept(docTheme: string, node: NodeItem, concept: ConceptSpec): void {
  if (node.concept !== concept.id) turnBack(docTheme, node)
  const from = lookNow(docTheme, node)
  const to = createNode({ concept: concept.id, theme: docTheme, layerId: node.layerId })
  adopt(node, from, to)
  // The height of a figure or of a 3D model was its solid's: the ready-made shape stands as tall as its own sort does.
  if (bodyParts(node) || namesModel(node)) node.size.height = to.size.height
  if (JSON.stringify(node.sim ?? {}) === JSON.stringify(from.sim ?? {})) {
    if (to.sim) node.sim = { ...to.sim }
    else delete node.sim
  }
  takeSort(node, to)
}

/**
 * Writes a shape as a shape of a notation: it says from then on what it was. One that was turned before turns back
 * first, so a turn from one notation to another is the turn of the shape that was drawn.
 */
export function writeAs(docTheme: string, node: NodeItem, concept: ConceptSpec): void {
  if (node.concept === concept.id) return
  turnBack(docTheme, node)
  const was = node.concept ?? { kind: node.kind }
  // A figure is drawn as it was: the notation says what it is, and its body stays.
  if (bodyParts(node)) {
    node.concept = concept.id
    node.was = was
    return
  }
  const to = createNode({ concept: concept.id, theme: docTheme, layerId: node.layerId })
  const set = setAlike(node, lookNow(docTheme, node), to)
  rewrite(docTheme, node, to)
  node.was = set.length === 0 ? was : typeof was === 'string' ? { concept: was, set } : { ...was, set }
}

/** The names of what somebody set on a shape (it is not as `from` made it) to the very value that `to` starts with. */
function setAlike(node: NodeItem, from: NodeItem, to: NodeItem): string[] {
  const [now, was, next] = [node, from, to].map(({ size, style }) => ({ ...size, ...style }) as unknown as Record<string, unknown>)
  return Object.keys(next).filter((name) => now[name] === next[name] && now[name] !== was[name])
}

const sameWas = (a: WasSort, b: WasSort): boolean => (typeof a === 'object' && typeof b === 'object' ? a.kind === b.kind : a === b)

/**
 * Lays a ready-made shape or a basic outline on a shape, as the window does: a ready-made shape as "Change
 * shape…" lays it (`becomeConcept`, and a turned shape that has just become an official picture stands upright),
 * an outline as "Change shape to …" does (`becomeOutline`). What a shape is from a later phase on is worked out
 * by it too (`shapeAsOf`, model/phases.ts). A choice that says what the shape of a notation was makes the shape
 * that first and then writes it so: it differs from the shape before it as the two differed in the drawing that
 * was turned. Answers whether it laid anything. Whatever it is handed that is no
 * choice lays nothing: what is no object, what says both or neither, an outline that there is not and a
 * ready-made shape that nobody knows.
 */
export function become(docTheme: string, node: NodeItem, choice: KindChoice): boolean {
  if (typeof choice !== 'object' || choice === null) return false
  const { kind, concept: id }: { kind?: unknown; concept?: unknown } = choice
  if ((kind === undefined) === (id === undefined)) return false
  if (kind !== undefined) {
    if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) return false
    becomeOutline(node, kind as ShapeKind)
    return true
  }
  const concept = typeof id === 'string' ? conceptById(id) : undefined
  if (!concept) return false
  if ('was' in choice && choice.was !== undefined) {
    const before = wasChoice(choice.was)
    turnBack(docTheme, node)
    const known = isAlready(node, before) || become(docTheme, node, before)
    writeAs(docTheme, node, concept)
    if (!known) node.was = choice.was
    return true
  }
  const wasOfficial = hasOfficialArt(node)
  becomeConcept(docTheme, node, concept)
  arriveUpright(node, wasOfficial)
  return true
}

/** True where a shape is that already: made as that ready-made shape (and what that was, where the choice says it), or of that outline and made as none. */
export function isAlready(shape: Pick<NodeItem, 'concept' | 'was' | 'kind'>, choice: KindChoice): boolean {
  if ('concept' in choice) return shape.concept === choice.concept && (choice.was === undefined || (shape.was !== undefined && sameWas(wasSort(shape.was), choice.was)))
  return shape.concept === undefined && shape.kind === choice.kind
}

/**
 * An official picture is not turned (AWS, of its icons: "DON'T: flip or rotate icons"): a shape that was turned
 * and has just BECOME one stands upright (`wasOfficial`: whether it was one before the change; one that was
 * keeps its turn until a person straightens it). Answers the turn it had, for a door that says so; undefined
 * where nothing was straightened.
 */
export function arriveUpright(node: NodeItem, wasOfficial: boolean): number | undefined {
  if (wasOfficial || node.rotation === 0 || !hasOfficialArt(node)) return undefined
  const turned = node.rotation
  node.rotation = 0
  return turned
}

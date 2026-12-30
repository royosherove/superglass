import { dropPoint, keepShown, layerForNewShapes } from '../../commands/context'
import { roomOf } from '../../files/refs'
import { addEntry, entry, pastInside, tableThatTakes } from '../../files/table'
import type { DocFile } from '../../files/table'
import { fileWords } from '../../files/words'
import type { NewNodeInput } from '../../model/defaults'
import type { ID, Vec2 } from '../../model/types'
import type { ModelFile } from '../../solid/body'
import { baseOf, boxOfModel } from '../../solid/solid'
import { landingSpot } from '../../scene/overlay/landing'
import { useDoc } from '../../store/docStore'
import { takeLayerOfPlace } from '../../store/partOfPage'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import { modelOf } from './bodies'
import type { HeldBody, OwnShape } from './bodies'

/**
 * Adds a new shape to the open diagram on the active layer, selected: at `at`, or under the pointer, or in the
 * middle of the stage, and on the nearest free spot where something stands there already. Null when the layer
 * takes no shapes or the drawing no more of them (each is said where it is found).
 */
export function placeNew(shape: Omit<NewNodeInput, 'layerId' | 'x' | 'z'>, at?: Vec2): ID | null {
  const asked = at ?? dropPoint(useUI.getState().activeLayerId)
  takeLayerOfPlace(asked)
  const layer = layerForNewShapes()
  if (!layer) return null
  const input: NewNodeInput = { ...shape, layerId: layer.id }
  const spot = landingSpot(input, asked)
  const id = useDoc.getState().addNode({ ...input, x: spot.x, z: spot.z })
  if (!stands(id)) return null
  const ui = useUI.getState()
  if (ui.tool !== 'select') ui.setTool('select')
  keepShown([id])
  ui.select({ nodeIds: [id] })
  return id
}

/**
 * Lays a stored file's entry in the drawing's table and stands the shape that names it, selected: one undo step.
 * The shape is an image shape, or for a stored 3D model (`kind`: 'art') an artwork shape, which stands by it and
 * is painted in the fill it is given where the model is plain. The same bytes are never a second entry. Null when the table takes no file more, or the entry's bytes inside would
 * be more than the drawing keeps inside itself, which is said here, or the layer no shapes. `named`: the name by
 * which such a sentence says the file: the entry's own, or that of the file a person let go where it is stored
 * under another.
 */
export function placeOnEntry(stored: DocFile, shape: Pick<NewNodeInput, 'label' | 'size' | 'style'>, at?: Vec2, kind: 'image' | 'art' = 'image', named = stored.name): ID | null {
  const doc = useDoc.getState()
  const files = tableThatTakes(doc.doc.files, stored, stored.data !== undefined, () => roomOf(doc.doc))
  const laid = addEntry(files, stored, doc.doc.files)
  if (laid === null || (stored.data !== undefined && pastInside(files, stored))) {
    useUI.getState().toast(laid === null ? fileWords.tableFullNamed(named) : fileWords.insideFullKept(named), 'error')
    return null
  }
  doc.begin()
  const id = placeNew({ kind, ...shape }, at)
  if (id === null) {
    doc.cancel()
    return null
  }
  doc.apply((draft) => {
    draft.files = laid.files
    draft.nodes[id].file = laid.id
  })
  doc.commit()
  return id
}

/** The fill a shape of one's own is given again, where it had one. */
const fillOf = (shape: OwnShape): NewNodeInput['style'] => (shape.fill ? { fill: shape.fill } : undefined)

/** What a shape that holds its body is made of again: its name, its body, and its size and fill where it had them. */
function ownInput(shape: OwnShape, body: HeldBody): Omit<NewNodeInput, 'layerId' | 'x' | 'z'> {
  return {
    label: shape.name,
    size: shape.size,
    style: fillOf(shape),
    ...('imageSrc' in body ? { kind: 'image', imageSrc: body.imageSrc } : body),
  }
}

/**
 * Stands a stored 3D model again as the artwork shape that names its entry, with its name and its fill: in its
 * size, or on the base of its box where it has none. The entry is laid as a drop lays it: a small picture on the
 * card stays with the card.
 */
function placeModel(shape: OwnShape, model: ModelFile, at?: Vec2): ID | null {
  const laid = entry(model.name, model, { data: model.data, solid: model.solid })
  const size = shape.size ?? baseOf(boxOfModel(model.solid))
  return placeOnEntry(laid, { label: shape.name, size, style: fillOf(shape) }, at, 'art')
}

/** Adds a shape of one's own to the open diagram at once, as `placeNew` adds any: the road of the keys. */
export function placeOwnShape(shape: OwnShape, at?: Vec2): ID | null {
  const { body } = shape
  if (!('file' in body)) return placeNew(ownInput(shape, body), at)
  const model = modelOf(body)
  return model ? placeModel(shape, model, at) : placeOnEntry(body.file, { label: shape.name, size: shape.size }, at)
}

/**
 * Arms a shape of one's own for the next press on the stage, as a tile of the rail arms a concept: Esc lets go
 * of it. A shape that names a file is added at once instead: its entry is laid with it in one step, which the
 * armed press does not carry. Answers whether it armed.
 */
export function armOwnShape(shape: OwnShape): boolean {
  const { body } = shape
  if ('file' in body) {
    placeOwnShape(shape)
    return false
  }
  useUI.getState().startPlacing({ own: ownInput(shape, body) })
  return true
}

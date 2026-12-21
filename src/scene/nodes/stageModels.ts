/**
 * What a shape's view reads of the stored 3D model the shape stands by. The models themselves are held, asked
 * for and bounded by modelsHeld.ts, which is fetched with the reader of models when the first shape that stands
 * by one is drawn: a drawing with no model pays for neither.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { ID, NodeItem } from '../../model/types'
import { bodyModel } from '../../solid/body'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { useDoc } from '../../store/docStore'

/** A model in hand: its body as the form's own reader gave it, and its flat picture once it is painted. */
export interface ModelHere {
  state: 'here'
  hash: string
  body: ModelBody
  picture: ModelPicture | null
}

/** What the stage has of the model a shape stands by. `too-many`: the shape is past the stage's sum of triangles. */
export type ModelShown = ModelHere | { state: 'asked' | 'not-here' | 'cannot' | 'too-many' }

/** What a shape shows until the stage has answered for its model. */
export const WAITING: ModelShown = { state: 'asked' }

/** What a model's plate says while the model is not drawn on it; nothing while it is on its way. */
const PLATE_SAYS: Record<ModelShown['state'], string | undefined> = {
  asked: undefined,
  here: undefined,
  'not-here': 'Model not here',
  cannot: 'This model cannot be drawn',
  'too-many': 'Too many 3D models: this one is not drawn',
}

export const plateSays = (shown: ModelShown): string | undefined => PLATE_SAYS[shown.state]

let shownBy: ReadonlyMap<ID, ModelShown> = new Map()
const watchers = new Set<() => void>()

function watch(onChange: () => void): () => void {
  watchers.add(onChange)
  return () => watchers.delete(onChange)
}

/** What each shape that stands by a model shows now, by the shape's id: told by what holds the models. */
export function showModels(shown: ReadonlyMap<ID, ModelShown>): void {
  shownBy = shown
  for (const tell of watchers) tell()
}

/** A model that is here with its flat picture. */
export type ModelPictured = ModelHere & { picture: ModelPicture }

/**
 * The door for what is no view of a shape (a tile of My shapes): `by` answers a model that is here with its flat
 * picture, by the model's hash, and `watch` tells of every change. It asks for nothing: a model that no shape of
 * the drawing shows is not here.
 */
export const modelsHere = {
  watch,
  by(hash: string): ModelPictured | null {
    for (const shown of shownBy.values()) if (shown.state === 'here' && shown.hash === hash && shown.picture) return shown as ModelPictured
    return null
  },
}

/** The holder of the models, once it was asked for; asked for again by the next shape where it did not come. */
let following: Promise<void> | null = null

function follow(): void {
  following ??= import('./modelsHeld').then(
    (models) => models.followDrawing(),
    () => void (following = null),
  )
}

/** What the stage has of the model a shape stands by; null for a shape that stands by none. */
export function useStageModel(node: NodeItem): ModelShown | null {
  const stands = useDoc((s) => bodyModel(node, s.doc.files) !== null)
  useEffect(() => {
    if (stands) follow()
  }, [stands])
  return useSyncExternalStore(watch, () => (stands ? (shownBy.get(node.id) ?? WAITING) : null))
}

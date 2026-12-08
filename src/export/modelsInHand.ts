/**
 * What the page has in hand of the stored 3D models that shapes stand by, for an export.
 *
 * The stage holds the models of the open drawing (src/scene/nodes/modelsHeld.ts), and it alone has a model read.
 * An export only LOOKS UP what the stage has at that moment and waits for nothing more: a model that is still
 * being read, that is not here or that cannot be drawn is exported as its base and its name.
 *
 * ONLY A PAGE HAS A STAGE, and only a page says where its hold is (`stageHoldsModels`, from the page's own
 * exports in ./index.ts). Nothing here names the hold, so the code that runs without a page (the server, the
 * command line) never loads it, and with it never the reader of models: no triangle of a model is read there.
 */
import type { FileTable } from '../files/table'
import type { ID, NodeItem } from '../model/types'
import type { ModelHere, ModelShown } from '../scene/nodes/stageModels'
import { bodyModel } from '../solid/body'
import type { ModelFile } from '../solid/body'

/** The models in hand, by the id of the shape that stands by each. */
export type ModelsInHand = ReadonlyMap<ID, ModelHere>

/** What the stage has of the model a shape stands by (`modelShown` of the stage's hold). */
type AskStage = (id: ID, model: ModelFile) => ModelShown

const NONE: ModelsInHand = new Map()

let stage: (() => Promise<AskStage>) | null = null

/** A page says where its stage's hold of models is. It is loaded when an export first meets a shape that stands by a model. */
export function stageHoldsModels(load: () => Promise<AskStage>): void {
  stage = load
}

/** The models that the stage has in hand for these shapes: each asked as its own shape, so what the stage does not draw is not exported either. */
export async function modelsInHand(shapes: readonly NodeItem[], files: FileTable | undefined): Promise<ModelsInHand> {
  const standing = shapes.flatMap((node) => {
    const model = bodyModel(node, files)
    return model ? [{ id: node.id, model }] : []
  })
  if (!stage || standing.length === 0) return NONE
  const shownBy = await stage()
  const inHand = new Map<ID, ModelHere>()
  for (const { id, model } of standing) {
    const shown = shownBy(id, model)
    if (shown.state === 'here') inHand.set(id, shown)
  }
  return inHand
}

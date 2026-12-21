import { useMemo, useSyncExternalStore } from 'react'
import { modelsHere } from '../../scene/nodes/stageModels'
import { modelOf } from './bodies'
import type { OwnShape } from './bodies'
import { fillFor, FRONT_SIDE, frontDrawn } from './modelFront'

/**
 * The picture of a tile whose card bears none: the front of a model that is here, in its shape's fill. Nothing
 * for any other shape, and nothing until the stage has the model's picture: the tile then bears the name alone.
 */
export function ModelFront({ shape }: { shape: OwnShape }) {
  const hash = modelOf(shape.body)?.hash
  const here = useSyncExternalStore(modelsHere.watch, () => (hash ? modelsHere.by(hash) : null))
  const fill = here ? fillFor(here, shape) : undefined
  const address = useMemo(() => here && frontDrawn(here, fill, FRONT_SIDE), [here, fill])
  return address ? <img src={address} alt="" /> : null
}

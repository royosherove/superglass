import { nameInMarksWhole } from '../api/labelSaid'
import type { Layer } from './types'

/** What a layer is called in a sentence of the model: its name in marks that it cannot close, or a stand-in for one that has none. */
export const layerCalled = (layer: Pick<Layer, 'name'>): string => nameInMarksWhole(layer.name.trim() || 'Unnamed layer')

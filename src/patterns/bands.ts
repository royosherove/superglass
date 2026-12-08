import { layerTint } from '../samples/palette'
import type { Band } from './street'

/** The three bands every part of a software factory stands on, north to south: who decides, who does, what ships. */
export const BANDS: readonly Band[] = [
  { key: 'people', name: 'People', color: layerTint('orange') },
  { key: 'agents', name: 'Agents', color: layerTint('green') },
  { key: 'delivery', name: 'Delivery', color: layerTint('violet') },
]

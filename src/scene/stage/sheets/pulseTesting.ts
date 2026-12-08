import { act } from 'react'
import type { ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'

/**
 * For the tests of whoever hears of the moment a layer becomes the one in hand (./pulse.ts): the stage tells it
 * when the act that changed the layer is over, in the microtask after it.
 */
export const actIsOver = (): Promise<void> => Promise.resolve()

/**
 * One act about layers on a mounted stage or page: it makes this layer the one in hand, and whoever is mounted
 * has heard of it and drawn again when the promise is kept.
 */
export const goTo = (layerId: ID): Promise<void> => act(async () => useUI.getState().setActiveLayer(layerId))

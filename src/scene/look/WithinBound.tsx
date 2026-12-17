import type { ReactNode } from 'react'
import type { HaloIds } from '../../look/glow'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { haloWearersNow } from './wearers'

export interface HaloWithinBoundProps {
  /** Whether the thing is a shape or a connector. */
  kind: keyof HaloIds<unknown>
  /** The id of the glowing thing. */
  id: string
  /** Its halo. */
  children: ReactNode
}

/**
 * The halo of a glowing thing where the thing is one of those that wear theirs (`haloWearersNow`), and nothing
 * where it is not: a thing past the bound mounts no halo, so it costs a frame nothing.
 */
export function HaloWithinBound({ kind, id, children }: HaloWithinBoundProps) {
  const worn = () => haloWearersNow()[kind].has(id)
  // Asked again when the drawing changes and when the selection does; either answer is of this moment.
  useDoc(worn)
  return useUI(worn) ? children : null
}

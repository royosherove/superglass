import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'

/**
 * Whether the 3D view of this page draws the plain shapes of a drawing by hand as a wireframe (the rule is
 * ../freehand/wireframe.ts: this keeps the switch). It is the page's alone: off when the page loads, in no
 * drawing, no file and no step of Undo, not kept by the browser and never sent; each window has its own.
 */
interface WireframeState {
  on: boolean
}

export const useWireframe: UseBoundStore<StoreApi<WireframeState>> = create<WireframeState>()(() => ({ on: false }))

/** Turns the switch, and answers how it stands now. */
export function switchWireframe(): boolean {
  const on = !useWireframe.getState().on
  useWireframe.setState({ on })
  return on
}

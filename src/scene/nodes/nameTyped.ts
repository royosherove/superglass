import { create } from 'zustand'
import type { ID } from '../../model/types'

/** No field of a shape's name is open. */
export const NOTHING_TYPED: { id: ID | null; words: string } = { id: null, words: '' }

/**
 * The shape whose name is being typed in its field, and the words in the field so far. The field says them
 * (overlay/editorSession.ts); the shape keeps its name on the stage meanwhile, out of sight, and lays these words
 * out (NodeMesh.tsx). The text renderer draws words a few frames after it is handed them, and later still after
 * the first use of a font's face: a name made anew when its field closed left its shape without a name that long.
 */
export const useNameTyped = create<typeof NOTHING_TYPED>()(() => NOTHING_TYPED)

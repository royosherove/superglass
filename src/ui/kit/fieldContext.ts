import { createContext } from 'react'

/** Set by `Field` so that the controls inside it are named by its label without any wiring by the caller. */
export interface FieldInfo {
  labelId: string
  /** Present when the field has a hint; controls point `aria-describedby` at it. */
  hintId?: string
}

export const FieldContext = createContext<FieldInfo | null>(null)

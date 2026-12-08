import { createContext } from 'react'

/** The orientation of the enclosing `Toolbar`, or null outside one. Arrow-key widgets inside adapt to it. */
export const ToolbarContext = createContext<'horizontal' | 'vertical' | null>(null)

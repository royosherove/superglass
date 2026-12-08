import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Renders children at the end of <body>, above the app, so no panel can clip them. */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

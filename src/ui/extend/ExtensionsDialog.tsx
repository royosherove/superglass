import { lazy, Suspense } from 'react'
import { useUI } from '../../store/uiStore'

const Body = lazy(() => import('./ExtensionsBody'))

/**
 * File, Extensions. Mounted only while it is open, and its body is a chunk of its own: nothing of the dialog is
 * in the first download but this.
 */
export function ExtensionsDialog() {
  const open = useUI((s) => s.dialog === 'extensions')
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  )
}

import { lazy, Suspense } from 'react'
import { useUI } from '../../store/uiStore'

const Body = lazy(() => import('./ExtendGuideBody'))

/**
 * Help, the row that says how the app is extended. Mounted only while it is open, and its body is a chunk of its
 * own: nothing of the dialog is in the first download but this.
 */
export function ExtendGuideDialog() {
  const open = useUI((s) => s.dialog === 'extendGuide')
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  )
}

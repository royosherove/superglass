import { Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody } from '../kit'

const { Body } = fetchedBody(() => import('./ExportSeveralBody'))

/**
 * The window of "Export several diagrams…". Mounted only while it is open, so every opening reads the list anew,
 * and its body is a chunk of its own that comes at the command's first run.
 */
export function ExportSeveralDialog() {
  const open = useUI((s) => s.dialog === 'exportSeveral')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}

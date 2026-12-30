import { Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody } from '../kit'

const { Body } = fetchedBody(() => import('./UpdateCopyBody'))

/** The window of "Bring the copy up to date…". Mounted only while it is open; its body is a chunk of its own. */
export function UpdateCopyDialog() {
  const open = useUI((s) => s.dialog === 'updateCopy')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}

import { Suspense } from 'react'
import { useUI } from '../../../store/uiStore'
import { fetchedBody } from '../../kit'

const { Body } = fetchedBody(() => import('./CheckPictureBody'))

/** The window of "Check the picture". Mounted only while it is open, so every opening checks the drawing anew. */
export function CheckPictureDialog() {
  const open = useUI((s) => s.dialog === 'checkPicture')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}

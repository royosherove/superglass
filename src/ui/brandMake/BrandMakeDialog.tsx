import { Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody } from '../kit'

const { Body } = fetchedBody(() => import('./BrandMakeBody'))

/** The window of "Make a brand of this drawing…": mounted only while it is open, and fetched at its first opening. */
export function BrandMakeDialog() {
  const open = useUI((s) => s.dialog === 'brandMake')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}

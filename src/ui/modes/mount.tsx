import { lazy, Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { ModeStage } from './ModeStage'
import { MODES } from './words'

/**
 * What the modes put on the stage, and what the app loads of it at the start. The line while presenting
 * (./ModeNote.tsx) is seen only while presenting, so its code is a chunk of its own that is loaded when
 * presenting first starts. The stage's corner in the distraction-free build (./ModeStage.tsx) is two controls
 * the top bar has loaded already.
 */
const Note = lazy(() => import('./ModeNote'))

function PresentingNote() {
  const presenting = useUI((s) => s.presenting)
  if (!presenting) return null
  return (
    <Boundary name="Presenting">
      <Suspense fallback={null}>
        <Note />
      </Suspense>
    </Boundary>
  )
}

export function ModesOnStage() {
  return (
    <>
      <PresentingNote />
      <Boundary name={MODES.buildOnly.title}>
        <ModeStage />
      </Boundary>
    </>
  )
}

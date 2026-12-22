import { lazy, Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { ModeStage } from './ModeStage'
import { MODES } from './words'

/**
 * What the modes put on the stage, and what the app loads of it at the start. The line while presenting
 * (./ModeNote.tsx) is seen only while presenting, so its code is a chunk of its own that is loaded when
 * presenting first starts, and so is the corner of Record (src/ui/record). The stage's corner in the distraction-free build (./ModeStage.tsx) is two controls
 * the top bar has loaded already.
 */
const Note = lazy(() => import('./ModeNote'))
/** The corner of Record, with the recorder and the player behind it: loaded when the tab Record is first on. */
const RecordCorner = lazy(() => import('../record/RecordCorner'))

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

function RecordOnStage() {
  const record = useUI((s) => s.record)
  if (!record) return null
  return (
    <Boundary name={MODES.record.title}>
      <Suspense fallback={null}>
        <RecordCorner />
      </Suspense>
    </Boundary>
  )
}

export function ModesOnStage() {
  return (
    <>
      <PresentingNote />
      <RecordOnStage />
      <Boundary name={MODES.buildOnly.title}>
        <ModeStage />
      </Boundary>
    </>
  )
}

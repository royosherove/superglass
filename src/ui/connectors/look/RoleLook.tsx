import { useMemo, useRef } from 'react'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button } from '../../kit'
import { roleLookButton, roleLookOf, roleLookSentence, takeLookOfRole } from './roleLookModel'

/**
 * In AI factory: how much of the selected connectors' dashes, width and ends still follows what each is in a run,
 * and, once a part of one does not, the button that gives it the look of its role again. It stands in the bar's "Line style" and
 * "Arrowheads" popovers and in the panel's "Look" section. Basic knows no roles and shows nothing here.
 */
export function RoleLook({ ids }: { ids: readonly ID[] }) {
  const factory = useUI((s) => s.appMode === 'factory')
  const doc = useDoc((s) => s.doc)
  const { following, own } = useMemo(() => roleLookOf(doc, ids), [doc, ids])
  const home = useRef<HTMLDivElement>(null)
  if (!factory || following.length === 0) return null
  return (
    <div ref={home} tabIndex={-1} className="conn-rolelook" data-testid="connector-role-look">
      <p className="insp-note">{roleLookSentence(following)}</p>
      {own.length > 0 && (
        <Button
          size="sm"
          onClick={() => {
            // The button goes with the look it gives back. The keyboard stays here, inside the popover or the
            // panel, so the next Esc closes the popover instead of reaching the stage and clearing the selection.
            home.current?.focus({ preventScroll: true })
            takeLookOfRole(ids)
          }}
        >
          {roleLookButton(following.length)}
        </Button>
      )}
    </div>
  )
}

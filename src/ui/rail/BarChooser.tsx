import { useEffect, useId, useMemo, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { plural } from '../chrome/statusText'
import { Button, Checkbox, isImeKey } from '../kit'
import { setOnBar, useBarChoices } from './barChoice'
import { barPacks, packGroups } from './packGroups'

export interface BarChooserProps {
  /** A key chose the row that opened the list: the keys go on at its first tick. */
  takesKeys: boolean
  /** Brings the shapes back. */
  onBack: () => void
  /** A character was typed on the list: it goes on in the search field. */
  onType: (character: string) => void
}

/**
 * "On the left bar": every pack that ships shapes, with a tick where its icon stands on the left bar. It stands
 * in the Library in place of the shapes. A pack without a tick only leaves the bar: its shapes stay in the
 * Library, in every search and in every diagram.
 */
export function BarChooser({ takesKeys, onBack, onType }: BarChooserProps) {
  const titleId = useId()
  const rows = useRef<HTMLDivElement>(null)
  const choices = useBarChoices()
  const packs = useMemo(() => packGroups(), [])
  const onBar = useMemo(() => new Set(barPacks(choices).map((pack) => pack.pack)), [choices])
  const noneOn = onBar.size === 0

  useEffect(() => {
    if (takesKeys) rows.current?.querySelector('input')?.focus()
  }, [takesKeys])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') {
      // Esc goes back to the shapes; the Library around the list stays open until the next one.
      e.preventDefault()
      e.stopPropagation()
      onBack()
    } else if (e.key.length === 1 && e.key !== ' ') {
      // Space is the tick's own key. Any other character is a word begun: the search field has it.
      e.preventDefault()
      onType(e.key)
    }
  }

  return (
    <div className="rail-bar-packs" role="group" aria-labelledby={titleId} data-bar-chooser="" onKeyDown={onKeyDown}>
      <div className="rail-bar-packs__head">
        <h3 id={titleId} className="rail-bar-packs__title">
          On the left bar
        </h3>
        <Button variant="ghost" size="sm" onClick={() => setOnBar(packs.map((pack) => pack.pack), noneOn)}>
          {noneOn ? 'Tick all' : 'Untick all'}
        </Button>
      </div>
      <div ref={rows} className="rail-bar-packs__rows">
        <div className="rail-bar-packs__columns">
          {packs.map((pack) => (
            <Checkbox
              key={pack.pack}
              className="rail-bar-packs__row"
              checked={onBar.has(pack.pack)}
              onChange={(on) => setOnBar([pack.pack], on)}
              // The bare number at the row's far end is said in words to who cannot see where it stands.
              aria-label={`${pack.group}, ${plural(pack.concepts.length, 'shape')}`}
              label={
                <>
                  <span className="rail-bar-packs__name">{pack.group}</span>
                  <span className="rail-library__count">{pack.concepts.length}</span>
                </>
              }
            />
          ))}
        </div>
      </div>
      <div className="rail-bar-packs__foot">
        <Button size="sm" shortcut="Escape" onClick={onBack}>
          Back to all shapes
        </Button>
      </div>
    </div>
  )
}

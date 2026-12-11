import { useEffect, useId, useMemo, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { Button, Checkbox, isImeKey, Tooltip } from '../kit'
import { forgetBarChoices, setOnBar, useBarChoices } from './barChoice'
import type { BarChoices } from './barChoice'
import { familyLayout, signatureConcept } from './families'
import { ConceptPicture } from './FamilyButton'
import { lastUsedOf, useLastUsed, useLastUsedByPack } from './lastUsed'
import { barPacks, packGroups, shownBeforeUse } from './packGroups'
import type { PackGroup } from './packGroups'
import { useShapeTheme } from './themes'

/** Side of the picture in a pack's row, in px: the picture of the pack's icon on the bar, smaller. */
const ROW_PICTURE = 20

export interface BarChooserProps {
  /** A key chose the row that opened the list: the keys go on at its first tick. */
  takesKeys: boolean
  /** Brings the shapes back. */
  onBack: () => void
  /** A character was typed on the list: it goes on in the search field. */
  onType: (character: string) => void
}

/**
 * The shape that each pack's icon shows on the left bar before anything was used from the pack, by the pack's
 * name. A pack without a tick shows what its tick would bring: its shape beside the packs that stand on the bar.
 */
function shownOnBar(packs: readonly PackGroup[], choices: BarChoices, themeId: string): ReadonlyMap<string, string> {
  const shown = new Map(shownBeforeUse(barPacks(choices), themeId))
  for (const pack of packs) {
    if (shown.has(pack.group)) continue
    const withTick = shownBeforeUse(barPacks({ ...choices, [pack.pack]: true }), themeId).get(pack.group)
    if (withTick !== undefined) shown.set(pack.group, withTick)
  }
  return shown
}

/**
 * "On the left bar": every pack that ships shapes, with a tick where its icon stands on the left bar and the
 * icon's picture before its name. It stands in the Library in place of the shapes. A pack without a tick only
 * leaves the bar: its shapes stay in the Library, in every search and in every diagram.
 */
export function BarChooser({ takesKeys, onBack, onType }: BarChooserProps) {
  const titleId = useId()
  const alwaysId = useId()
  const rows = useRef<HTMLDivElement>(null)
  const choices = useBarChoices()
  const packs = useMemo(() => packGroups(), [])
  const onBar = useMemo(() => new Set(barPacks(choices).map((pack) => pack.pack)), [choices])
  // The pictures are the diagram's, as on the bar: an icon set that changes, comes or goes draws the rows again.
  const themeId = useShapeTheme()
  useOfficialArt()
  const used = useLastUsed()
  const usedByPack = useLastUsedByPack()
  const unused = shownOnBar(packs, choices, themeId)
  // Among a set's pictures a pack that the set has not drawn carries its own mark, as its icon does.
  const marked = useMemo(() => familyLayout(themeId) === 'grid', [themeId])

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
    <div className="rail-bar-packs" role="group" aria-labelledby={titleId} aria-describedby={alwaysId} data-bar-chooser="" onKeyDown={onKeyDown}>
      <div className="rail-bar-packs__head">
        <h3 id={titleId} className="rail-bar-packs__title">
          On the left bar
        </h3>
        <Button variant="ghost" size="sm" onClick={() => setOnBar(packs.map((pack) => pack.pack), false)}>
          Untick all
        </Button>
        <Tooltip content="Forgets your ticks: the left bar is as it began.">
          <Button variant="ghost" size="sm" onClick={forgetBarChoices}>
            Reset
          </Button>
        </Tooltip>
      </div>
      <div ref={rows} className="rail-bar-packs__rows">
        <div className="rail-bar-packs__columns">
          {packs.map((pack) => {
            const face = signatureConcept(pack, lastUsedOf(pack, usedByPack, used) ?? unused.get(pack.group))
            return (
              <Checkbox
                key={pack.pack}
                className="rail-bar-packs__row"
                checked={onBar.has(pack.pack)}
                onChange={(on) => setOnBar([pack.pack], on)}
                label={
                  <>
                    <span className="rail-bar-packs__face" data-shows={face.id}>
                      <ConceptPicture concept={face} themeId={themeId} markOf={marked ? pack.group : undefined} size={ROW_PICTURE} />
                    </span>
                    <span className="rail-bar-packs__name">{pack.group}</span>
                  </>
                }
              />
            )
          })}
        </div>
        <p id={alwaysId} className="rail-bar-packs__always">
          AWS, Basic shapes and the Library never leave the bar.
        </p>
      </div>
      <div className="rail-bar-packs__foot">
        <Button size="sm" shortcut="Escape" onClick={onBack}>
          Back to all shapes
        </Button>
      </div>
    </div>
  )
}

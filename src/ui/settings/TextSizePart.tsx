import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { formatChord, getCommand } from '../../commands/registry'
import { canStoreAnything } from '../../store/browserMemory'
import { Button, Field, Segmented } from '../kit'
import type { SegmentedOption } from '../kit'
import type { SettingsPart } from './part'
import { isUsual, larger, smaller, TEXT_STEPS } from './textSizeChoice'
import type { TextSize, TextStep } from './textSizeChoice'
import { chooseTextSize, onTextSizeChange, resetTextSize, textSizeInUse, useTextSize } from './textSizeChoices'

/** The part's id in the list of Settings' parts: what opens Settings at it names it by this. */
export const TEXT_SIZE_PART_ID = 'textSize'

/** The part's heading in Settings. */
export const TEXT_SIZE_TITLE = 'Interface text size'

/** The one row. */
const SIZE_ROW = 'Size'

/** Said under the row: where more than the largest step is found, and the way back from there. */
export const LARGER_STILL = 'For larger still, use your browser’s own zoom from its menu, and come back by the same menu: it makes the drawing’s signs larger too.'

/** Said under the row where this browser keeps nothing for the page. */
export const NOT_KEPT = 'This browser keeps nothing for this page: the size lasts until the page is closed.'

/** The part's own reset, and the command that does the same from anywhere: the usual size comes back, and every other part of Settings stays as it is. */
export const USUAL_TEXT_SIZE = 'Usual interface text size'

/** The drawing's two zoom commands, whose keys the part names: a person comes here having pressed one of them. */
const ZOOM_IN = 'view.zoomIn'
const ZOOM_OUT = 'view.zoomOut'

/** The key of a zoom command that every other page answers with a larger page: its chord with Cmd or Ctrl and no Shift, in this machine's words. */
function pageZoomKey(id: string): string | undefined {
  const chord = getCommand(id)?.keys?.find((keys) => keys.includes('Mod') && !keys.includes('Shift'))
  return chord && formatChord(chord)
}

/** What the part's choice reaches, and what it never changes: the drawing's zoom is named by the keys a person pressed for it. */
function textSizeWhose(): string {
  const keys = [pageZoomKey(ZOOM_IN), pageZoomKey(ZOOM_OUT)].filter((key) => key !== undefined)
  const pressed = keys.length > 0 ? ` (${keys.join(' and ')})` : ''
  return `How large the words of this window are: its menus, bars, panels, dialogs and messages. The drawing does not change: its zoom is its own${pressed}, and so are the words on shapes and what you export.`
}

/** The steps as the row offers them, side by side: the usual one by its name, with its figure in its tooltip. */
const OFFERED: Array<SegmentedOption<TextStep>> = TEXT_STEPS.map(({ step, said }) => ({ value: step, label: said, title: said === `${step}%` ? undefined : `${step}%` }))

/** The keys that go one size on, and one size back, on the row. */
const ONE_ON = ['ArrowRight', 'ArrowDown']
const ONE_BACK = ['ArrowLeft', 'ArrowUp']

/**
 * The row stops at its ends. The kit's row goes round (the last option's next is the first), and here that is
 * one press from the largest size to the usual one, the whole page with it: a bare arrow that has no size to
 * go to is taken before the kit's row hears it.
 */
function stopAtTheEnds(pressed: KeyboardEvent, size: TextSize): void {
  if (pressed.metaKey || pressed.ctrlKey || pressed.altKey || pressed.shiftKey) return
  const none = (ONE_ON.includes(pressed.key) && !larger(size)) || (ONE_BACK.includes(pressed.key) && !smaller(size))
  if (!none) return
  pressed.preventDefault()
  pressed.stopPropagation()
}

/** The first box around an element that scrolls up and down. */
function scrollingBoxOf(inside: HTMLElement): HTMLElement | null {
  for (let box = inside.parentElement; box; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box
  }
  return null
}

/**
 * Makes a change of the size while `held` stays where it is in the window. Every part of Settings above the
 * row grows or shrinks with its words, so the row would leave the pointer at the very press: the box that
 * scrolls is scrolled by as much as the row moved. Not left to the browser: not every browser anchors a scroll.
 */
function changeHolding(held: HTMLElement | null, change: () => void): void {
  if (!held) return change()
  const before = held.getBoundingClientRect().top
  change()
  const box = scrollingBoxOf(held)
  if (box) box.scrollTop += held.getBoundingClientRect().top - before
  // Where the box cannot scroll that far, or the row itself grew past the box's edge, the least move that shows it whole.
  held.scrollIntoView({ block: 'nearest' })
}

/**
 * The part "Interface text size" of Settings (a way to make the words of the app's own page larger):
 * four sizes side by side, each one press. A choice holds at once, behind the dialog and in
 * it, and the row stays under the hand that chose. Under the row the part's own reset, greyed at the usual size.
 */
function TextSizePart() {
  const size = useTextSize()
  const usual = isUsual(size)
  const row = useRef<HTMLDivElement>(null)
  return (
    <>
      <p className="settings__flag-whose">{textSizeWhose()}</p>
      <div ref={row} className="settings__flag-rows" onKeyDownCapture={(pressed) => stopAtTheEnds(pressed, size)}>
        <Field label={SIZE_ROW} className="settings__flag-row">
          <Segmented fill value={size.step} options={OFFERED} onChange={(step) => changeHolding(row.current, () => chooseTextSize(step))} />
        </Field>
      </div>
      {!canStoreAnything() && <p className="settings__flag-whose">{NOT_KEPT}</p>}
      <p className="settings__flag-whose">{LARGER_STILL}</p>
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={usual || undefined} onClick={() => changeHolding(row.current, resetTextSize)}>
        {USUAL_TEXT_SIZE}
      </Button>
    </>
  )
}

/** The part's row of the list of Settings' parts (./parts.ts). */
export const TEXT_SIZE_PART: SettingsPart = {
  id: TEXT_SIZE_PART_ID,
  title: TEXT_SIZE_TITLE,
  Body: TextSizePart,
  atDefaults: () => isUsual(textSizeInUse()),
  reset: resetTextSize,
  onChange: onTextSizeChange,
}

import type { KeyboardEvent } from 'react'
import { canStoreAnything } from '../../store/browserMemory'
import { Segmented } from '../kit'
import type { SegmentedOption } from '../kit'
import type { SettingsPart } from './part'
import { isUsual, larger, smaller, TEXT_STEPS } from './textSizeChoice'
import type { TextSize, TextStep } from './textSizeChoice'
import { chooseTextSize, onTextSizeChange, resetTextSize, textSizeInUse, useTextSize } from './textSizeChoices'

/** The part's id in the list of Settings' parts: what opens Settings at it names it by this. */
export const TEXT_SIZE_PART_ID = 'textSize'

/** The part's heading in Settings, which names the row of sizes beside it. */
export const TEXT_SIZE_TITLE = 'Interface text size'

/** Said under the sizes at the largest one alone: where more is found. */
export const LARGER_STILL = 'For larger still, use the zoom in your browser’s own menu.'

/** Said under the sizes where this browser keeps nothing for the page. */
export const NOT_KEPT = 'This browser keeps nothing for this page: the size lasts until the page is closed.'

/** The command that brings the usual size back from anywhere (./textSizeCommands.ts). In Settings the first of the four sizes does it. */
export const USUAL_TEXT_SIZE = 'Usual interface text size'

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

/**
 * The four sizes side by side, each one press: what the part says stands beside its heading. A choice holds at
 * once, behind the dialog and in it. The size that was pressed stays under the pointer with no scrolling: the row
 * keeps its box at every size, and the part is the first of its tab, under a head and a strip of tabs that keep
 * their height (./settings.css), so nothing over the row grows with the words.
 */
function TextSizes() {
  const size = useTextSize()
  return (
    <div className="settings__text-sizes" onKeyDownCapture={(pressed) => stopAtTheEnds(pressed, size)}>
      <Segmented fill value={size.step} options={OFFERED} onChange={chooseTextSize} />
    </div>
  )
}

/** Under the heading's line, only what is out of the ordinary: that the size will not last, and at the largest size where more is found. */
function TextSizeSays() {
  const size = useTextSize()
  return (
    <>
      {!canStoreAnything() && <p className="settings__flag-whose">{NOT_KEPT}</p>}
      {!larger(size) && <p className="settings__flag-whose">{LARGER_STILL}</p>}
    </>
  )
}

/**
 * The part "Interface text size" of Settings (a way to make the words of the app's own page larger): its heading
 * and its four sizes on one line, and under the line a sentence only where there is something to say.
 */
export const TEXT_SIZE_PART: SettingsPart = {
  id: TEXT_SIZE_PART_ID,
  title: TEXT_SIZE_TITLE,
  Beside: TextSizes,
  Body: TextSizeSays,
  preview: 'stage',
  atDefaults: () => isUsual(textSizeInUse()),
  reset: resetTextSize,
  onChange: onTextSizeChange,
}

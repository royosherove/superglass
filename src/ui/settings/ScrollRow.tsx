import { SCROLLS } from '../../pointer/scroll'
import { SCROLL_NAMES, SCROLL_ROW, scrollHint } from '../../pointer/scrollWords'
import { Field, Select } from '../kit'
import { useGestures } from './choices'
import { chooseScroll, useScroll } from './scrollChoices'

/**
 * The row "Scrolling on the diagram" of the part "Mouse and track pad": what a scroll up and down does with no
 * key held. Under the choice stands one short line (`scrollHint`): how the other of zoom and pan is reached,
 * with the pan's gesture as the rows above have it, or what is taken for a track pad. A choice holds at the next scroll.
 * @param mod the word of the key that is Cmd on a Mac and Ctrl elsewhere
 */
export function ScrollRow({ mod }: { mod: string }) {
  const scroll = useScroll()
  const gestures = useGestures()
  return (
    <Field label={SCROLL_ROW} hint={scrollHint(scroll, gestures, mod)} className="settings__flag-row">
      <Select value={scroll} options={SCROLLS.map((value) => ({ value, label: SCROLL_NAMES[value] }))} onChange={chooseScroll} />
    </Field>
  )
}

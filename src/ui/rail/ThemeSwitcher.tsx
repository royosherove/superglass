import { useEffect, useId, useRef } from 'react'
import { ICON_SET } from '../../commands/defs/themeWords'
import { useChooserSets } from '../extend/icons/sets'
import { Field, Select } from '../kit'
import { chooseShapeTheme } from './themes'

export interface ThemeSwitcherProps {
  /** The diagram's shape theme. */
  themeId: string
  /** The list of themes has closed and the switcher still has the keyboard: time to hand it back. */
  onDone: () => void
}

/**
 * The shape theme of the diagram, at the top of the concept library: the theme's name in a select (each with
 * what it looks like on a second line), and the description of the one in use beside it. Choosing another one
 * re-skins every concept shape of the diagram (and the library and the rail with it) in one undo step.
 */
export function ThemeSwitcher({ themeId, onDone }: ThemeSwitcherProps) {
  const selectId = useId()
  // Read afresh every time: the registry adds to its list in place when a theme is registered while the app runs.
  const themes = useChooserSets(themeId)
  // Each theme says what it looks like on a second line, so the list can be chosen from without trying them all.
  const options = themes.map((theme) => ({ value: theme.id, label: theme.name, description: theme.description || undefined }))
  const description = themes.find((theme) => theme.id === themeId)?.description

  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })

  /*
   * While its list is open the select holds the keyboard, and it keeps it when the list closes. Left there,
   * the next thing typed (a search, as a rule) would be read as the first letters of a theme's name and
   * switch the theme. So when the list closes, the keyboard goes back to whoever lent it. The select has
   * no event for that; its trigger says so in `aria-expanded`.
   */
  useEffect(() => {
    const trigger = document.getElementById(selectId)
    if (!trigger) return
    let timer = 0
    const observer = new MutationObserver(() => {
      if (trigger.getAttribute('aria-expanded') !== 'false') return
      window.clearTimeout(timer)
      // A tick later: when Tab closed the list, the keyboard is on its way to the next control by itself.
      timer = window.setTimeout(() => {
        if (document.activeElement === trigger) done.current()
      }, 0)
    })
    observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] })
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [selectId])

  return (
    <Field className="rail-theme" label={ICON_SET} hint={description || undefined}>
      <Select id={selectId} value={themeId} options={options} onChange={chooseShapeTheme} />
    </Field>
  )
}

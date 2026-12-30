import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { LIST, tabsCounted } from '../../docTabs/words'
import { asTyped, nameRung } from '../../find/find'
import { nameKey } from '../../model/shapeFilter'
import { DiagramGlyph } from '../inspector/glyphs'
import { cx, TextField } from '../kit'

/**
 * The open tabs as a list with a field to type a name in: how one of many is found where the row of tabs does
 * not show them all. The tabs stand in the strip's order, and what is typed leaves those that it names, the
 * nearest first, by the rule of the list of commands (`nameRung`).
 *
 * The keyboard stays in the field: Up and Down go through the rows and stop at the ends, Enter goes to the row
 * in hand, Esc closes the list (the popover's own key).
 */

/** One open tab as the list shows it. */
export interface ListedTab {
  key: string
  name: string
  /** Of the tab of a diagram inside a shape: the name of its drawing. */
  within?: string
  mark: 'none' | 'changes' | 'pageOnly'
  /** The tab that is lit. */
  lit: boolean
  go: () => void
}

/** The tabs that `typed` names, the nearest first and else in the strip's order; every tab where nothing is typed. */
export function tabsNamed<T extends Pick<ListedTab, 'name'>>(tabs: readonly T[], typed: string): readonly T[] {
  const wanted = asTyped(typed)
  if (wanted === '') return tabs
  return tabs
    .flatMap((tab) => {
      const rung = nameRung(nameKey(tab.name), wanted)
      return rung === null ? [] : [{ tab, rung }]
    })
    .sort((one, other) => one.rung - other.rung)
    .map(({ tab }) => tab)
}

const intoSight = (row: HTMLDivElement | null): void => row?.scrollIntoView?.({ block: 'nearest' })

export function OpenTabsList({ tabs, close }: { tabs: readonly ListedTab[]; close: () => void }) {
  const list = useId()
  const [typed, setTyped] = useState('')
  const [inHand, setInHand] = useState(() => Math.max(0, tabs.findIndex((tab) => tab.lit)))
  const found = tabsNamed(tabs, typed)
  const at = Math.min(inHand, found.length - 1)
  const rowId = (row: number): string => `${list}-${row}`

  const choose = (tab: ListedTab | undefined): void => {
    if (!tab) return
    // Closed first: the keyboard goes back to where it was before the tab moves the stage.
    close()
    tab.go()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setInHand(Math.max(0, Math.min(at + (event.key === 'ArrowDown' ? 1 : -1), found.length - 1)))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(found[at])
    }
  }

  return (
    <>
      <TextField
        value={typed}
        onChange={(now) => {
          setTyped(now)
          setInHand(0)
        }}
        onKeyDown={onKeyDown}
        autoFocus
        placeholder={LIST.field}
        aria-label={LIST.field}
        role="combobox"
        aria-expanded={true}
        aria-autocomplete="list"
        aria-controls={list}
        aria-activedescendant={at >= 0 ? rowId(at) : undefined}
      />
      <p className="doc-tabs-list__count" role="status">
        {found.length > 0 ? tabsCounted(found.length, tabs.length) : LIST.none}
      </p>
      <div id={list} className="doc-tabs-list__rows" role="listbox" aria-label={LIST.rows} onMouseDown={(event) => event.preventDefault()}>
        {found.map((tab, row) => (
          <div
            key={tab.key}
            ref={row === at ? intoSight : undefined}
            id={rowId(row)}
            role="option"
            aria-selected={row === at}
            className={cx('doc-tabs-list__row', row === at && 'is-active')}
            title={tab.name}
            onMouseMove={() => setInHand(row)}
            onClick={() => choose(tab)}
          >
            {tab.within !== undefined && (
              <span className="doc-tabs__mark" aria-hidden="true">
                <DiagramGlyph />
              </span>
            )}
            {tab.mark !== 'none' && <span className="doc-tabs__dot" data-mark={tab.mark} aria-hidden="true" />}
            <span className="doc-tabs-list__name">{tab.name}</span>
            {tab.within !== undefined && <span className="doc-tabs-list__more">{LIST.within(tab.within)}</span>}
            {tab.lit && <span className="doc-tabs-list__more">{LIST.lit}</span>}
          </div>
        ))}
      </div>
    </>
  )
}

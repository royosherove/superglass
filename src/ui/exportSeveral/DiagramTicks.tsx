import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { cx } from '../kit'
import { SEVERAL_WORDS } from './exportSeveralWords'
import type { DiagramListed } from './severalListed'

interface DiagramTicksProps {
  rows: readonly DiagramListed[]
  ticked: ReadonlySet<string>
  onTick: (id: string) => void
  /** Enter on a row: what the button of the window does. */
  onEnter: () => void
  disabled: boolean
}

/**
 * The diagrams as a list with a tick box each: one stop of the Tab key. The arrows, Home and End move through the
 * rows, Space or a press turns the box of a row, Enter exports. A diagram that cannot be read is there, greyed.
 * Where two bear one name, each says its id beside it.
 */
export function DiagramTicks({ rows, ticked, onTick, onEnter, disabled }: DiagramTicksProps) {
  const [current, setCurrent] = useState(0)
  const elements = useRef<(HTMLDivElement | null)[]>([])
  const [twice] = useState(() => {
    const seen = new Set<string>()
    return new Set(rows.flatMap(({ name }) => (seen.has(name) ? [name] : (seen.add(name), []))))
  })
  // The list comes after the window: the keyboard goes to it then, from wherever the window had laid it.
  useEffect(() => elements.current[0]?.focus({ preventScroll: true }), [])

  const turn = ({ id, unreadable }: DiagramListed): void => {
    if (!disabled && unreadable === undefined) onTick(id)
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const last = rows.length - 1
    const to = e.key === 'ArrowDown' ? Math.min(current + 1, last) : e.key === 'ArrowUp' ? Math.max(current - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null
    if (to === null && e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (to !== null) {
      setCurrent(to)
      elements.current[to]?.focus()
    } else if (e.repeat) return
    else if (e.key === ' ') turn(rows[current])
    else onEnter()
  }

  return (
    <div className="xs__list" role="listbox" aria-label={SEVERAL_WORDS.list} aria-multiselectable aria-disabled={disabled} onKeyDown={onKeyDown}>
      {rows.map((row, at) => {
        const on = ticked.has(row.id)
        const off = row.unreadable !== undefined
        return (
          <div
            key={row.id}
            ref={(element) => {
              elements.current[at] = element
            }}
            role="option"
            aria-selected={on}
            aria-disabled={off || disabled}
            tabIndex={at === current ? 0 : -1}
            className={cx('xs__row', off && 'xs__row--off')}
            title={row.unreadable}
            onClick={() => {
              setCurrent(at)
              turn(row)
            }}
          >
            <span className={cx('xs__box', on && 'xs__box--on')} aria-hidden>
              {on && <Check size={10} strokeWidth={3} />}
            </span>
            <span className="xs__name">{row.name}</span>
            {(off || twice.has(row.name)) && <span className="xs__beside">{off ? SEVERAL_WORDS.unreadable : row.id}</span>}
          </div>
        )
      })}
    </div>
  )
}

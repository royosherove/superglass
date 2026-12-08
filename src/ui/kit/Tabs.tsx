import { useId, useRef } from 'react'
import type { HTMLAttributes, KeyboardEvent, ReactNode } from 'react'
import { ariaKeyShortcut } from './chord'
import { cx } from './cx'
import { control } from './focus'
import { Icon } from './Icon'
import { Tooltip } from './Tooltip'

export interface TabOption<T extends string = string> {
  value: T
  label: string
  icon?: ReactNode
  /** Tooltip text, when the label needs a word more. */
  title?: string
  /** Registry chord shown in the tooltip: 'J'. Display only. */
  shortcut?: string
  disabled?: boolean
}

export interface TabsProps<T extends string = string> {
  /** The tab that is showing. */
  value: T
  tabs: Array<TabOption<T>>
  onChange: (value: T) => void
  /** A press on the tab that is showing already: nothing by default. */
  onPressOpen?: (value: T) => void
  /** Ties the strip to its `TabPanel`s (`<TabPanel tabs={id} …>`). Leave out when the panels are not `TabPanel`s. */
  id?: string
  size?: 'sm' | 'md'
  className?: string
  'aria-label'?: string
}

const tabId = (base: string, value: string) => `${base}-tab-${value}`
const panelId = (base: string, value: string) => `${base}-panel-${value}`

/**
 * A strip of tabs across the top of a panel: each one shows a different view of the same space. One Tab stop;
 * ← / → move to the neighbouring tab and show it, Home / End jump to the ends.
 */
export function Tabs<T extends string = string>({
  value,
  tabs,
  onChange,
  onPressOpen,
  id,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: TabsProps<T>) {
  const ownId = useId()
  const base = id ?? ownId
  const root = useRef<HTMLDivElement>(null)
  const current = tabs.findIndex((t) => t.value === value)
  const usable: number[] = []
  tabs.forEach((t, i) => {
    if (!t.disabled) usable.push(i)
  })
  const tabStop = usable.includes(current) ? current : usable[0]

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    const at = usable.indexOf(index)
    let to: number
    if (e.key === 'ArrowRight') to = at + 1
    else if (e.key === 'ArrowLeft') to = at - 1
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = usable.length - 1
    else return
    e.preventDefault()
    e.stopPropagation()
    const next = usable[(to + usable.length) % usable.length]
    if (next === undefined || next === index) return
    root.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
    onChange(tabs[next].value)
  }

  return (
    <div
      ref={root}
      role="tablist"
      className={cx('k-tabs', size === 'sm' && 'k-tabs--sm', className)}
      aria-label={ariaLabel}
      aria-orientation="horizontal"
    >
      {tabs.map((tab, index) => {
        const button = (
          <button
            key={tab.value}
            id={tabId(base, tab.value)}
            type="button"
            role="tab"
            className="k-tabs__tab"
            aria-selected={index === current}
            aria-controls={id ? panelId(id, tab.value) : undefined}
            aria-keyshortcuts={tab.shortcut ? ariaKeyShortcut(tab.shortcut) : undefined}
            tabIndex={index === tabStop ? 0 : -1}
            disabled={tab.disabled}
            {...control}
            onClick={() => {
              if (tab.value !== value) onChange(tab.value)
              else onPressOpen?.(tab.value)
            }}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {tab.icon && <Icon>{tab.icon}</Icon>}
            <span className="k-tabs__label">{tab.label}</span>
          </button>
        )
        return tab.title || tab.shortcut ? (
          <Tooltip key={tab.value} content={tab.title ?? tab.label} shortcut={tab.shortcut} side="bottom">
            {button}
          </Tooltip>
        ) : (
          button
        )
      })}
    </div>
  )
}

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  /** The `id` of the `Tabs` this panel belongs to. */
  tabs: string
  /** The tab that shows this panel. */
  value: string
}

/**
 * The view a tab shows. Keep every panel mounted and set `hidden` on the ones that are not showing, so each
 * keeps its state (scroll position, a draft) while another tab is open.
 */
export function TabPanel({ tabs, value, className, ...rest }: TabPanelProps) {
  return (
    <div
      role="tabpanel"
      id={panelId(tabs, value)}
      aria-labelledby={tabId(tabs, value)}
      className={cx('k-tabpanel', className)}
      {...rest}
    />
  )
}

import { Check, ChevronRight } from 'lucide-react'
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { isAppChord } from './appChord'
import { ariaKeyShortcut } from './chord'
import { cx } from './cx'
import { control, restoreFocus } from './focus'
import { Icon } from './Icon'
import { Kbd } from './Kbd'
import { contain, inLayer, sealed, useLayer, useOutsidePointerDown } from './layer'
import type { LayerInfo } from './layer'
import { MenuBarContext } from './menuContext'
import type { BarOpen, MenuBarApi, MenuInitial } from './menuContext'
import type { Box, PlaceOptions, Side } from './placement'
import { Portal } from './Portal'
import { Tooltip } from './Tooltip'
import { createTypeahead, isTypingKey, typeaheadMatch } from './typeahead'
import { boxOf, useFloating } from './useFloating'

export interface MenuActionItem {
  type?: 'item'
  /** Stable key within its menu. */
  id: string
  label: string
  /** A second, quieter line under the label ("Not installed"). */
  description?: string
  /**
   * A short fact about the row in quieter ink ("told in 12 steps"): a third string, beside `label` and
   * `description`. It stands at the end of the label's line while the two fit there and on a line of its own under
   * the label when they do not, so neither cuts the other.
   */
  note?: string
  icon?: ReactNode
  /** Registry chord shown on the right: 'Mod+D'. Display only; the menu does not bind the key. */
  shortcut?: string
  /** Makes this a check item: it shows a tick when true. Leave undefined for a plain item. */
  checked?: boolean
  disabled?: boolean
  /** Destructive action (delete, discard). */
  danger?: boolean
  /**
   * The app's own name for what this row does (a command's id), for whoever must find the row on the page by
   * what it does and never by its words: the row wears it as `data-menu-command`.
   */
  command?: string
  /**
   * Runs after the menu has closed and focus is back where it was. Optional for an item that only opens a submenu.
   * A row a pointer chose is handed that click (where it was made, and when); a row a key chose is handed none.
   */
  onSelect?: (click?: MouseEvent) => void
  submenu?: MenuItem[]
}

export type MenuItem =
  | MenuActionItem
  | {
      type: 'separator'
      /**
       * Keeps this line and every row after it in view while the rows before it scroll: for a long list that ends
       * in a few actions ("New", "Rename", "Delete"). The first separator that says so counts; the keyboard walks
       * the rows in the same order as without it.
       */
      pin?: boolean
    }
  | { type: 'label'; label: string }

/** Why a menu closed. It decides where focus goes: back to the trigger (keyboard) or to where it was before. */
type CloseReason = 'select' | 'escape' | 'tab' | 'outside' | 'toggle'

/** What every list of one menu (the menu and its submenus) shares. */
interface MenuTree {
  layer: LayerInfo
  close: (reason: CloseReason) => void
  /** Present inside a MenuBar: ←/→ at the edge of a menu opens the neighbouring menu. */
  navigateBar?: (dir: -1 | 1) => void
}

function isAction(item: MenuItem | undefined): item is MenuActionItem {
  return !!item && (item.type === undefined || item.type === 'item')
}

/** What a row is found by on the page: the command it runs; a row that opens a submenu, those of every row inside it. */
function commandsOf(item: MenuActionItem): string | undefined {
  if (!item.submenu) return item.command
  const inside = item.submenu.flatMap((row) => (isAction(row) ? (commandsOf(row) ?? []) : []))
  return inside.length > 0 ? inside.join(' ') : undefined
}

function usableIndexes(items: MenuItem[]): number[] {
  const out: number[] = []
  items.forEach((item, i) => {
    if (isAction(item) && !item.disabled) out.push(i)
  })
  return out
}

function initialIndex(items: MenuItem[], initial: MenuInitial): number {
  if (initial === 'none') return -1
  const usable = usableIndexes(items)
  return (initial === 'first' ? usable[0] : usable[usable.length - 1]) ?? -1
}

/** Where the pinned group begins: the first separator with `pin` that has rows on both sides of it, else -1. */
function pinnedFrom(items: MenuItem[]): number {
  const at = items.findIndex((item) => item.type === 'separator' && item.pin === true)
  return at > 0 && at < items.length - 1 ? at : -1
}

/**
 * A menu with a pinned group is never squeezed under this: its actions and a few rows of the list still show.
 * It is also the least room below a trigger that such a menu opens downwards in.
 */
const PINNED_MIN_HEIGHT = 240

interface Point {
  x: number
  y: number
}

type Edges = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/**
 * True while the pointer travels from `prev` to `cur` inside the wedge that leads to the open submenu, so that
 * cutting across other items on the way there does not close it.
 */
function headingTo(prev: Point, cur: Point, target: Edges): boolean {
  const nearX = target.left >= prev.x ? target.left : target.right
  const run = nearX - prev.x
  if (run === 0) return false
  const t = (cur.x - prev.x) / run
  if (t <= 0) return false
  const slack = 12
  const a = prev.y + (target.top - slack - prev.y) * t
  const b = prev.y + (target.bottom + slack - prev.y) * t
  return cur.y >= Math.min(a, b) && cur.y <= Math.max(a, b)
}

/** The same wedge for a menu that hangs under its title in a bar, or stands over it: the two axes change places. */
function headingToMenuOfBar(prev: Point, cur: Point, menu: Edges): boolean {
  const turned = (point: Point): Point => ({ x: point.y, y: point.x })
  return headingTo(turned(prev), turned(cur), { left: menu.top, right: menu.bottom, top: menu.left, bottom: menu.right })
}

/**
 * How long a pointer stands on another title of a bar, having come there on its way into the open menu, before
 * that title's menu opens: under what a person takes for a wait.
 */
const BAR_REST_MS = 120

/**
 * The bar remembers the pointer's last places on it, this far apart and this many: the oldest is where the pointer
 * was a moment ago. A way of some twenty pixels says which way a hand is going; two samples one pixel apart do not.
 */
const TRAIL_STEP = 4
const TRAIL_LENGTH = 6

/** The id of the menu a trigger opens. */
const menuIdOf = (triggerId: string) => `${triggerId}-menu`

const SUBMENU_PLACEMENT: PlaceOptions = { side: 'right', align: 'start', gap: 2, alignOffset: -4 }

/** The enabled menu triggers of a bar, in document order. */
function barTriggers(bar: HTMLElement | null): HTMLButtonElement[] {
  return [...(bar?.querySelectorAll<HTMLButtonElement>('[data-k-menubar-trigger]') ?? [])].filter((t) => !t.disabled)
}

interface MenuListProps {
  id: string
  items: MenuItem[]
  anchor: () => Box | null
  placement: PlaceOptions
  initial: MenuInitial
  /** 0 for the menu itself, 1+ for submenus. */
  depth: number
  tree: MenuTree
  label?: string
  labelledBy?: string
  instant?: boolean
  /**
   * The menu picks one of its rows: with nothing highlighted, ↑ and ↓ step from the ticked row, and a list that
   * scrolls opens with that row in view.
   */
  fromChecked?: boolean
  /** The menu hangs from a trigger: with a pinned group it keeps to the room beside the trigger and scrolls there. */
  beside?: boolean
  /** Submenu only: close it and hand the keyboard back to the parent list. */
  onCloseSub?: () => void
  /** Submenu only: the pointer has reached it. */
  onPointerArrive?: () => void
}

/**
 * One `role="menu"` surface. Focus sits on the surface and the highlighted item is exposed through
 * `aria-activedescendant`, so pointer and keyboard drive one highlight and nothing inside steals focus.
 */
function MenuList({
  id,
  items,
  anchor,
  placement,
  initial,
  depth,
  tree,
  label,
  labelledBy,
  instant,
  fromChecked,
  beside,
  onCloseSub,
  onPointerArrive,
}: MenuListProps) {
  const [active, setActive] = useState(() => initialIndex(items, initial))
  const [sub, setSub] = useState<{
    index: number
    initial: MenuInitial
  } | null>(null)
  /** True while the keyboard drives the highlight: the active row then carries the accent marker. */
  const [keyboard, setKeyboard] = useState(initial !== 'none')
  const [typeahead] = useState(createTypeahead)
  const { ref: surface, style, side } = useFloating<HTMLDivElement>(true, anchor, placement)
  const timers = useRef({ open: 0, rest: 0 })
  const lastPoint = useRef<Point | null>(null)
  const latestItems = useRef(items)
  const latestAnchor = useRef(anchor)
  useLayoutEffect(() => {
    latestItems.current = items
    latestAnchor.current = anchor
  })
  const itemId = (index: number) => `${id}-${index}`
  const subId = `${id}-sub`
  const pinAt = pinnedFrom(items)

  // A menu with a pinned group is made to scroll, so it need not lie over its own trigger to show every row:
  // it is as tall as the room below the trigger, and the rows above the pinned group scroll in what is left.
  // It goes above the trigger only where the room below is too little for a list and there is more above.
  // A trigger that asks for its menu above itself has the two sides the other way round. Any other menu is placed
  // whole, as it always was: one without a pinned group, and one that opens to the left or the right of its
  // trigger, which has the window's whole height and lies over nothing.
  const { side: wanted = 'bottom', gap = 6, margin = 8 } = placement
  const fitted = beside === true && depth === 0 && pinAt >= 0 && (wanted === 'bottom' || wanted === 'top')
  const [room, setRoom] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!fitted) return
    const measure = () => {
      const box = latestAnchor.current()
      if (!box) return
      const below = window.innerHeight - margin - (box.top + box.height + gap)
      const above = box.top - gap - margin
      const [first, other] = wanted === 'top' ? [above, below] : [below, above]
      const free = Math.floor(first >= PINNED_MIN_HEIGHT || first >= other ? first : other)
      // Never taller than the window less its margins, as for every menu.
      setRoom(Math.min(window.innerHeight - 2 * margin, Math.max(PINNED_MIN_HEIGHT, free)))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [fitted, wanted, gap, margin])

  // A menu that picks one of its rows opens on that row: where the list is longer than its room, the ticked row
  // is brought to the middle. Only after a pointer open: the keyboard opens on the first row and keeps it in view.
  const tickedAt = fromChecked && initial === 'none' && depth === 0 ? items.findIndex((item) => isAction(item) && item.checked === true) : -1
  useLayoutEffect(() => {
    const row = tickedAt >= 0 ? document.getElementById(`${id}-${tickedAt}`) : null
    const scroller = row?.closest<HTMLElement>('.k-menu__scroll, .k-menu')
    if (!row || !scroller || scroller.scrollHeight <= scroller.clientHeight) return
    // Offsets, not client rectangles: those are scaled while the menu's opening animation runs. Both offsets are
    // from the menu's own edge (it is the positioned box around them), unless the menu itself is what scrolls.
    const top = row.offsetTop - (row.offsetParent === scroller ? 0 : scroller.offsetTop)
    scroller.scrollTop = Math.max(0, top - (scroller.clientHeight - row.offsetHeight) / 2)
  }, [id, tickedAt, room])

  // Take the keyboard: always for the menu itself, and for a submenu once the keyboard enters it
  // (a submenu opened by hovering leaves focus with its parent until then).
  useLayoutEffect(() => {
    if (depth > 0 && initial === 'none') return
    surface.current?.focus({ preventScroll: true })
    if (depth > 0) {
      setActive(initialIndex(latestItems.current, initial))
      setKeyboard(true)
    }
  }, [depth, initial, surface])

  useEffect(() => {
    const t = timers.current
    return () => {
      window.clearTimeout(t.open)
      window.clearTimeout(t.rest)
    }
  }, [])

  useEffect(() => {
    if (keyboard && active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [id, active, keyboard])

  const go = (index: number) => {
    window.clearTimeout(timers.current.open)
    setActive(index)
    setKeyboard(true)
    setSub(null)
  }

  const activate = (index: number, how: MenuInitial, click?: MouseEvent) => {
    const item = items[index]
    if (!isAction(item) || item.disabled) return
    if (item.submenu) {
      window.clearTimeout(timers.current.open)
      setSub({ index, initial: how })
      return
    }
    // Close (and put focus back) first: the command may open a dialog that wants focus for itself.
    tree.close('select')
    item.onSelect?.(click)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // An open menu owns the keyboard: nothing typed here may reach the app's hotkeys.
    e.stopPropagation()
    // A chord of the app's (⌘S while "Save diagram ⌘S" is on screen) does nothing here, but it must not fall
    // through to the browser either, which would save the page or add a bookmark.
    if (isAppChord(e.nativeEvent)) e.preventDefault()
    if (e.metaKey || e.ctrlKey) return
    // Any key that is not part of a word ends the word being typed.
    if (!isTypingKey(e) && e.key !== ' ') typeahead.reset()
    const usable = usableIndexes(items)
    const at = usable.indexOf(active)
    // Where ↑ and ↓ step from. Nothing is highlighted after a pointer open: the keyboard then starts at the top
    // or the bottom, unless the menu picks one of its rows, where it starts beside the one that is ticked.
    const from =
      at >= 0 || !fromChecked ? at : usable.indexOf(items.findIndex((item) => isAction(item) && item.checked === true))
    const current = items[active]
    const search = (char: string) => {
      const labels = items.map((item) => (isAction(item) && !item.disabled ? item.label : null))
      const hit = typeaheadMatch(labels, typeahead.push(char), active)
      if (hit >= 0) go(hit)
    }
    switch (e.key) {
      case 'ArrowDown':
        if (usable.length) go(usable[from < 0 ? 0 : (from + 1) % usable.length])
        break
      case 'ArrowUp':
        if (usable.length) go(usable[from < 0 ? usable.length - 1 : (from - 1 + usable.length) % usable.length])
        break
      case 'Home':
      case 'PageUp':
        if (usable.length) go(usable[0])
        break
      case 'End':
      case 'PageDown':
        if (usable.length) go(usable[usable.length - 1])
        break
      case 'ArrowRight':
        if (isAction(current) && current.submenu && !current.disabled) activate(active, 'first')
        else tree.navigateBar?.(1)
        break
      case 'ArrowLeft':
        if (depth > 0) onCloseSub?.()
        else tree.navigateBar?.(-1)
        break
      case 'Enter':
        if (active >= 0) activate(active, 'first')
        break
      case ' ':
        // Mid-word ("open an…") a space is part of what is being typed; otherwise it chooses, like Enter.
        if (typeahead.pending()) search(' ')
        else if (active >= 0) activate(active, 'first')
        break
      case 'Escape':
        if (depth > 0) onCloseSub?.()
        else tree.close('escape')
        break
      case 'Tab':
        // Not prevented: focus goes back to the trigger and Tab then moves on from there.
        tree.close('tab')
        return
      default:
        if (!isTypingKey(e)) return
        search(e.key)
    }
    e.preventDefault()
  }

  const applyHover = (index: number) => {
    const item = latestItems.current[index]
    const usable = isAction(item) && !item.disabled
    setActive(usable ? index : -1)
    setKeyboard(false)
    window.clearTimeout(timers.current.open)
    if (usable && item.submenu) {
      timers.current.open = window.setTimeout(
        () => setSub((s) => (s?.index === index ? s : { index, initial: 'none' })),
        120,
      )
    } else {
      setSub(null)
    }
  }

  const onItemPointerMove = (e: PointerEvent<HTMLDivElement>, index: number) => {
    const point = { x: e.clientX, y: e.clientY }
    const prev = lastPoint.current
    // Browsers re-send a move when content scrolls under a resting pointer; that is not the person pointing.
    if (prev && prev.x === point.x && prev.y === point.y) return
    lastPoint.current = point
    const el = surface.current
    if (el && document.activeElement !== el) el.focus({ preventScroll: true })
    window.clearTimeout(timers.current.rest)
    if (index === active && !keyboard) return
    if (sub && sub.index !== index && prev) {
      const subEl = document.getElementById(subId)
      if (subEl && headingTo(prev, point, subEl.getBoundingClientRect())) {
        // On the way to the submenu: hold the highlight, unless the pointer comes to rest here.
        timers.current.rest = window.setTimeout(() => applyHover(index), 280)
        return
      }
    }
    applyHover(index)
  }

  const hasLead = items.some((item) => isAction(item) && (item.icon !== undefined || item.checked !== undefined))
  const subItem = sub ? items[sub.index] : undefined

  const renderRow = (item: MenuItem, index: number) => {
    if (item.type === 'separator') return <div key={`sep-${index}`} role="separator" className="k-menu__sep" />
    if (item.type === 'label') {
      return (
        <div key={`label-${index}`} className="k-menu__heading">
          {item.label}
        </div>
      )
    }
    const expanded = sub?.index === index
    // Without a note the label is what it always was; with one, the two share the label's line while they fit.
    const head = item.note ? (
      <span className="k-menu__head">
        <span className="k-menu__label">{item.label}</span>
        <span className="k-menu__note">{item.note}</span>
      </span>
    ) : (
      <span className="k-menu__label">{item.label}</span>
    )
    // A ticked row is ticked where its picture would stand; one that has a picture keeps it there, as every
    // other row of its menu does (a colour's sample, a layer's mark), and is ticked after its words.
    const tick = item.checked ? (
      <Icon>
        <Check />
      </Icon>
    ) : null
    return (
      <div
        key={item.id}
        id={itemId(index)}
        role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        className={cx(
          'k-menu__item',
          item.danger && 'k-menu__item--danger',
          item.description && 'k-menu__item--two',
          item.note && !item.description && 'k-menu__item--note',
        )}
        aria-checked={item.checked}
        aria-disabled={item.disabled || undefined}
        aria-haspopup={item.submenu ? 'menu' : undefined}
        aria-expanded={item.submenu ? expanded : undefined}
        aria-keyshortcuts={item.shortcut ? ariaKeyShortcut(item.shortcut) : undefined}
        data-active={active === index || expanded || undefined}
        data-menu-command={commandsOf(item)}
        onPointerMove={(e) => onItemPointerMove(e, index)}
        onClick={(event) => activate(index, 'none', event.nativeEvent)}
      >
        {hasLead && <span className="k-menu__lead">{item.icon ? <Icon>{item.icon}</Icon> : tick}</span>}
        {item.description ? (
          <span className="k-menu__text">
            {head}
            <span className="k-menu__desc">{item.description}</span>
          </span>
        ) : (
          head
        )}
        {item.icon && tick && <span className="k-menu__lead">{tick}</span>}
        {item.submenu ? (
          <Icon className="k-menu__chevron">
            <ChevronRight />
          </Icon>
        ) : item.shortcut ? (
          <Kbd chord={item.shortcut} className="k-menu__kbd" />
        ) : null}
      </div>
    )
  }

  return (
    <>
      <Portal>
        <div
          ref={surface}
          id={id}
          role="menu"
          tabIndex={-1}
          className={cx('k-menu', pinAt >= 0 && 'k-menu--pinned')}
          aria-label={labelledBy ? undefined : label}
          aria-labelledby={labelledBy}
          aria-orientation="vertical"
          aria-activedescendant={active >= 0 ? itemId(active) : undefined}
          data-k-layer={tree.layer.path}
          data-side={side}
          data-keyboard={keyboard || undefined}
          data-instant={instant || undefined}
          data-over-dialog={tree.layer.modal || undefined}
          style={room === undefined ? style : { ...style, maxHeight: room }}
          onPointerEnter={onPointerArrive}
          onPointerLeave={() => {
            window.clearTimeout(timers.current.open)
            window.clearTimeout(timers.current.rest)
            lastPoint.current = null
            if (!sub) setActive(-1)
          }}
          {...sealed}
          onKeyDown={onKeyDown}
          onContextMenu={(e) => {
            e.preventDefault()
            contain(e)
          }}
        >
          {pinAt < 0 ? (
            items.map(renderRow)
          ) : (
            <>
              {/* No roles of their own: the rows inside are still this menu's items. */}
              <div className="k-menu__scroll" role="none">
                {items.slice(0, pinAt).map(renderRow)}
              </div>
              <div className="k-menu__pinned" role="none">
                {items.slice(pinAt).map((item, index) => renderRow(item, pinAt + index))}
              </div>
            </>
          )}
        </div>
      </Portal>
      {sub && isAction(subItem) && subItem.submenu && (
        <MenuList
          key={sub.index}
          id={subId}
          items={subItem.submenu}
          anchor={() => boxOf(document.getElementById(itemId(sub.index)))}
          placement={SUBMENU_PLACEMENT}
          initial={sub.initial}
          depth={depth + 1}
          tree={tree}
          label={subItem.label}
          onCloseSub={() => {
            setSub(null)
            setActive(sub.index)
            setKeyboard(true)
            surface.current?.focus({ preventScroll: true })
          }}
          onPointerArrive={() => {
            window.clearTimeout(timers.current.rest)
            setActive(sub.index)
          }}
        />
      )}
    </>
  )
}

export interface MenuButtonProps {
  /** The trigger's text; with `icon` it becomes the accessible name and the tooltip instead. */
  label: string
  /** The menu. A function is called each time the menu opens, so enabled / checked states are never stale. */
  items: MenuItem[] | (() => MenuItem[])
  /** Makes the trigger an icon-only button. */
  icon?: ReactNode
  /**
   * Registry chord of the command that opens this menu: 'Shift+6'. Display only; the trigger does not bind the key.
   * An icon trigger shows it as key caps in its tooltip, a trigger with words shows the caps after the words.
   * Either way the trigger carries `aria-keyshortcuts` and its accessible name stays the label alone.
   */
  shortcut?: string
  /**
   * For a menu that picks one of its rows (a list of scenarios, the one in hand ticked). Opened with the pointer a
   * menu has no highlighted row, and the first ↓ or ↑ goes to its first or last row; with this it goes to the row
   * after or before the ticked one, so a long list does not jump away from where the person is looking.
   * Opened from the keyboard the first row is highlighted, as always.
   */
  startAtChecked?: boolean
  /** Which side of the trigger the menu opens on; it flips when there is no room there. Default 'bottom'. */
  side?: Side
  /** Which edge of the trigger the menu lines up with. Default 'start'. */
  align?: 'start' | 'end'
  size?: 'sm' | 'md'
  disabled?: boolean
  className?: string
  /** Icon trigger only. */
  tooltipSide?: Side
  /**
   * The app's own name for this menu ("edit"), for whoever must find its button on the page and never by its
   * words: the trigger wears it as `data-menu`. A button that stands for several menus names them all, with a space between.
   */
  name?: string
}

/**
 * A button that opens a dropdown menu. On its own it is a plain dropdown; inside a `MenuBar` the buttons
 * behave as one desktop menu bar (←/→ between menus; while one is open the pointer opens the others, see `MenuBar`).
 */
export function MenuButton({
  label,
  items,
  icon,
  shortcut,
  startAtChecked,
  side = 'bottom',
  align = 'start',
  size = 'md',
  disabled,
  className,
  tooltipSide,
  name,
}: MenuButtonProps) {
  const id = useId()
  const menuId = menuIdOf(id)
  const bar = useContext(MenuBarContext)
  const layer = useLayer()
  const trigger = useRef<HTMLButtonElement>(null)
  const [local, setLocal] = useState<BarOpen | null>(null)
  const state = bar ? (bar.open?.id === id ? bar.open : null) : local
  const open = state !== null
  /** Standalone only (a bar keeps its own): what had focus before the menu opened. */
  const restore = useRef<Element | null>(null)
  const lastPointerType = useRef('')

  const openMenu = (initial: MenuInitial) => {
    if (disabled) return
    if (bar) {
      bar.setOpen({ id, initial })
    } else {
      restore.current = document.activeElement
      setLocal({ id, initial })
    }
  }

  const closeMenu = (reason: CloseReason) => {
    // Esc returns to the trigger only when the keyboard opened the menu. After a mouse open the trigger never had
    // focus, and leaving the keyboard on it would take arrows, Space and Enter away from the stage.
    const toTrigger = reason === 'tab' || (reason === 'escape' && state?.initial !== 'none')
    if (toTrigger) restoreFocus(trigger.current)
    else if (reason !== 'outside') restoreFocus(bar ? bar.restore.current : restore.current)
    if (bar) bar.setOpen(null)
    else setLocal(null)
  }

  useOutsidePointerDown(
    open,
    layer.path,
    (e) => {
      // A press on a sibling trigger of the same bar switches menus; that trigger handles it.
      const onSibling =
        bar && e.target instanceof Element && bar.element.current?.contains(e.target.closest('[data-k-menubar-trigger]'))
      if (!onSibling) closeMenu('outside')
    },
    [trigger],
  )

  /**
   * Press, drag onto an item, release: the item is chosen, as in a desktop menu. Only a pointer that travelled has
   * chosen, however long the press was held: a menu with no room beside its button is laid over it, and a press
   * let go where it was made leaves that menu open, whatever row lies under it.
   */
  const armDragSelect = (x: number, y: number) => {
    const onUp = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointerup', onUp, true)
      const dragged = Math.hypot(e.clientX - x, e.clientY - y) > 6
      const item = e.target instanceof Element ? e.target.closest<HTMLElement>('.k-menu__item') : null
      if (dragged && item) item.click()
    }
    window.addEventListener('pointerup', onUp, true)
  }

  const resolved = useMemo(() => (open ? (typeof items === 'function' ? items() : items) : []), [open, items])
  const tree: MenuTree = {
    layer,
    close: closeMenu,
    navigateBar: bar ? (dir) => bar.move(id, dir) : undefined,
  }

  const button = (
    <button
      ref={trigger}
      id={id}
      type="button"
      role={bar ? 'menuitem' : undefined}
      className={cx(
        icon ? 'k-iconbtn' : 'k-menubtn',
        size === 'sm' && (icon ? 'k-iconbtn--sm' : 'k-menubtn--sm'),
        open && 'is-open',
        className,
      )}
      aria-label={icon ? label : undefined}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-keyshortcuts={shortcut ? ariaKeyShortcut(shortcut) : undefined}
      disabled={disabled}
      data-k-menubar-trigger={bar ? id : undefined}
      data-menu={name}
      {...control}
      onPointerDown={(e) => {
        lastPointerType.current = e.pointerType
        if (e.pointerType !== 'mouse' || e.button !== 0 || e.ctrlKey) return
        // A mouse opens the menu on press, like a desktop menu, so one press-drag-release can choose an item.
        if (open) {
          closeMenu('toggle')
        } else {
          openMenu('none')
          armDragSelect(e.clientX, e.clientY)
        }
      }}
      onMouseDown={(e) => {
        // The menu takes focus, not the trigger.
        if (e.button === 0) e.preventDefault()
      }}
      onClick={(e) => {
        // Mouse presses were handled on pointer-down; what arrives here is the keyboard (detail 0), touch or pen.
        if (e.detail !== 0 && lastPointerType.current === 'mouse') return
        if (open) closeMenu('toggle')
        else openMenu(e.detail === 0 ? 'first' : 'none')
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          e.stopPropagation()
          openMenu(e.key === 'ArrowDown' ? 'first' : 'last')
        } else if (bar && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
          e.preventDefault()
          e.stopPropagation()
          bar.focusTrigger(id, e.key)
        }
      }}
    >
      {icon ? <Icon>{icon}</Icon> : label}
      {/* After the words, as on a Button. `aria-keyshortcuts` says the chord, so the caps stay out of the name. */}
      {!icon && shortcut && (
        <span className="k-menubtn__kbd" aria-hidden="true">
          <Kbd chord={shortcut} />
        </span>
      )}
    </button>
  )

  return (
    <>
      {icon ? (
        <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
          {button}
        </Tooltip>
      ) : (
        button
      )}
      {state && (
        <MenuList
          id={menuId}
          items={resolved}
          anchor={() => boxOf(trigger.current)}
          placement={{ side, align, gap: 4 }}
          initial={state.initial}
          depth={0}
          tree={tree}
          labelledBy={id}
          instant={state.instant}
          fromChecked={startAtChecked}
          beside
        />
      )}
    </>
  )
}

export interface MenuBarProps {
  /** `MenuButton`s. */
  children: ReactNode
  className?: string
  'aria-label'?: string
}

/**
 * A row of `MenuButton`s that work together like a desktop menu bar. One Tab stop; ←/→ move between menus.
 * While a menu is open, a pointer that comes onto another title opens that title's menu at once, unless it is on its
 * way from the bar into the open menu (a row may be wider than its title, and the straight way to it crosses the
 * next title): then the open menu stays, and the other opens only if the pointer comes to rest on its title.
 */
export function MenuBar({ children, className, 'aria-label': ariaLabel = 'Menu bar' }: MenuBarProps) {
  const element = useRef<HTMLDivElement>(null)
  const restore = useRef<Element | null>(null)
  const [open, setOpenState] = useState<BarOpen | null>(null)
  const openRef = useRef<BarOpen | null>(null)
  const trail = useRef<Point[]>([])
  const restTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(restTimer.current), [])
  /** The trigger that is in the Tab order: the one focused last, the first one until then. */
  const tabStop = useRef<HTMLElement | null>(null)

  // Roving tabindex, applied to the DOM directly: the bar is one Tab stop however many menus it has.
  // (The triggers do not set `tabIndex` themselves, so React leaves these attributes alone.)
  const syncTabStops = () => {
    const list = barTriggers(element.current)
    const stop = list.find((t) => t === tabStop.current) ?? list[0]
    for (const t of list) t.tabIndex = t === stop ? 0 : -1
  }
  useLayoutEffect(syncTabStops)

  const api = useMemo<MenuBarApi>(() => {
    const idOf = (t: HTMLButtonElement) => t.dataset.kMenubarTrigger ?? ''
    const triggers = () => barTriggers(element.current)
    const setOpen = (next: BarOpen | null) => {
      const previous = openRef.current
      if (!previous && next) restore.current = document.activeElement
      const value = next ? { ...next, instant: previous !== null } : null
      openRef.current = value
      setOpenState(value)
    }
    return {
      open,
      setOpen,
      move(fromId, dir) {
        const list = triggers()
        const i = list.findIndex((t) => idOf(t) === fromId)
        const next = list[(i + dir + list.length) % list.length]
        if (next) setOpen({ id: idOf(next), initial: 'first' })
      },
      focusTrigger(fromId, key) {
        const list = triggers()
        const i = list.findIndex((t) => idOf(t) === fromId)
        const next =
          key === 'Home'
            ? list[0]
            : key === 'End'
              ? list[list.length - 1]
              : list[(i + (key === 'ArrowRight' ? 1 : -1) + list.length) % list.length]
        next?.focus()
      },
      restore,
      element,
    }
  }, [open])

  const remember = (point: Point) => {
    const last = trail.current[trail.current.length - 1]
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < TRAIL_STEP) return
    trail.current = [...trail.current.slice(1 - TRAIL_LENGTH), point]
  }

  /** The pointer is on the bar, at rest or moving: the title under it opens its menu, at once or once the pointer rests. */
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const point = { x: e.clientX, y: e.clientY }
    const from = trail.current[0] ?? point
    remember(point)
    window.clearTimeout(restTimer.current)
    const title = (e.target as Element).closest<HTMLButtonElement>('[data-k-menubar-trigger]')
    const id = title?.dataset.kMenubarTrigger
    const showing = openRef.current
    if (!showing || !id || id === showing.id || title.disabled) return
    const change = () => {
      if (openRef.current) api.setOpen({ id, initial: 'none' })
    }
    const menu = document.getElementById(menuIdOf(showing.id))
    if (menu && headingToMenuOfBar(from, point, menu.getBoundingClientRect())) restTimer.current = window.setTimeout(change, BAR_REST_MS)
    else change()
  }

  return (
    <div
      ref={element}
      role="menubar"
      className={cx('k-menubar', className)}
      aria-label={ariaLabel}
      onFocus={(e) => {
        const t = e.target.closest<HTMLElement>('[data-k-menubar-trigger]')
        if (!t) return
        tabStop.current = t
        syncTabStops()
      }}
      onPointerOver={onPointer}
      onPointerMove={onPointer}
      // A press begins a way of its own, and so does a pointer that comes back to the bar.
      onPointerDown={(e) => {
        trail.current = [{ x: e.clientX, y: e.clientY }]
      }}
      onPointerOut={() => window.clearTimeout(restTimer.current)}
      onPointerLeave={() => {
        trail.current = []
      }}
    >
      <MenuBarContext value={api}>{children}</MenuBarContext>
    </div>
  )
}

export interface ContextMenuProps {
  items: MenuItem[]
  /** Viewport coordinates (`clientX` / `clientY`) to open at; null keeps the menu closed. */
  position: { x: number; y: number } | null
  /** Called when the menu should close (a choice, Esc, a press elsewhere): set `position` back to null. */
  onClose: () => void
  /** Accessible name. */
  label?: string
  /** A box the menu keeps off where it can: it then opens on the other side of the point, or just past the box. */
  clearOf?: Box | null
}

/** A menu that opens at a point, for right-click. The caller owns the position state. */
export function ContextMenu(props: ContextMenuProps) {
  // Keyed by the point: opening somewhere else is a new menu, not the old one moved.
  return props.position ? (
    <OpenContextMenu key={`${props.position.x},${props.position.y}`} {...props} position={props.position} />
  ) : null
}

function OpenContextMenu({
  items,
  position,
  onClose,
  label = 'Context menu',
  clearOf,
}: ContextMenuProps & { position: { x: number; y: number } }) {
  const id = useId()
  const layer = useLayer()
  const [focusedBefore] = useState(() => document.activeElement)
  const latestClose = useRef(onClose)
  useEffect(() => {
    latestClose.current = onClose
  })

  const close = (reason: CloseReason) => {
    if (reason !== 'outside') restoreFocus(focusedBefore)
    onClose()
  }

  useOutsidePointerDown(true, layer.path, () => onClose())

  // The menu belongs to a spot on the stage: once the view scrolls, zooms or resizes, that spot has moved.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      // Scrolling a long menu itself is fine.
      if (!inLayer(e.target, layer.path)) latestClose.current()
    }
    const onResize = () => latestClose.current()
    window.addEventListener('wheel', onWheel, { capture: true, passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true })
      window.removeEventListener('resize', onResize)
    }
  }, [layer.path])

  return (
    <MenuList
      id={id}
      items={items}
      anchor={() => ({ left: position.x, top: position.y, width: 0, height: 0 })}
      placement={{ side: 'bottom', align: 'start', gap: 0, clearOf }}
      initial="none"
      depth={0}
      tree={{ layer, close }}
      label={label}
    />
  )
}

import { createContext } from 'react'
import type { RefObject } from 'react'

/** Which entry is highlighted when a menu opens: the keyboard opens on the first (or last), the pointer on none. */
export type MenuInitial = 'first' | 'last' | 'none'

export interface BarOpen {
  /** Id of the MenuButton whose menu is open. */
  id: string
  initial: MenuInitial
  /** True when this menu replaced another open one (hover or ←/→): it appears without the open animation. */
  instant?: boolean
}

/** Shared by the MenuButtons inside a MenuBar so that they behave as one desktop-style menu bar. */
export interface MenuBarApi {
  open: BarOpen | null
  setOpen: (next: BarOpen | null) => void
  /** Opens the menu before (-1) or after (+1) the given one, wrapping around. */
  move: (fromId: string, dir: -1 | 1) => void
  /** Moves focus between the closed triggers. */
  focusTrigger: (fromId: string, key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End') => void
  /** What had focus before the first menu opened; it gets focus back after a selection. */
  restore: RefObject<Element | null>
  element: RefObject<HTMLDivElement | null>
}

export const MenuBarContext = createContext<MenuBarApi | null>(null)

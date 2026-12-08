import { Menu } from 'lucide-react'
import { memo, useEffect, useRef, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { refreshThemeCommands } from '../../commands/defs'
import { splitDefs } from '../../commands/meta'
import { onCommandsChanged, registerCommands } from '../../commands/registry'
import { recentRows } from '../../persistence/recentList'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { MenuBar, MenuButton } from '../kit'
import type { MenuItem } from '../kit'
import { partAwayBecause, partShown } from '../modes/parts'
import { toMenuItems } from './menuItems'
import { menusOnBar, registryLookup, resolveMenu } from './menuModel'
import type { MenuContext } from './menuModel'
import { FACTORY_MENUS, MENUS, menusFor } from './menuSpec'
import type { MenuSpec } from './menuSpec'

/**
 * Read straight from the stores at the moment a menu opens, so the bar itself has to re-render only when the
 * set of menus on it changes.
 */
function contextNow(): MenuContext {
  const ui = useUI.getState()
  return {
    lookup: registryLookup,
    doc: useDoc.getState().doc,
    viewMode: ui.viewMode,
    recent: recentRows(),
    factory: {
      appMode: ui.appMode,
      view: ui.factoryView,
      lens: ui.lens[ui.factoryView],
      dockOpen: ui.dock[ui.factoryView].open,
      presenting: ui.presenting,
    },
  }
}

export function itemsOf(spec: MenuSpec, ctx: MenuContext = contextNow()): MenuItem[] {
  return toMenuItems(resolveMenu(spec.entries, ctx), spec.id, undefined, { reasons: spec.saysWhy })
}

/** One stable function per menu of either interface: the kit calls it each time that menu opens. */
const OPENERS = new Map([...MENUS, ...FACTORY_MENUS].map((spec) => [spec.id, () => itemsOf(spec)]))

/**
 * The ids of the menus that are on the bar now, in one string (a snapshot that can be compared): those of the
 * interface in use, less a menu that still waits for its commands.
 */
function idsOnBar(appMode: AppMode): string {
  return menusOnBar(menusFor(appMode), contextNow())
    .map((spec) => spec.id)
    .join(' ')
}

/** Everything in one menu, each top-level menu as a submenu: what the bar folds into when the window is narrow. */
export function allMenus(): MenuItem[] {
  const ctx = contextNow()
  return menusOnBar(menusFor(useUI.getState().appMode), ctx).map((spec) => ({ id: spec.id, label: spec.label, submenu: itemsOf(spec, ctx) }))
}

/**
 * A shape theme can be added while the app runs, and the commands module gives a new theme its command when it
 * is asked to. A menu is about to list those commands, so this asks: on the press, click or key that can open
 * a menu, which is before the kit reads the rows. (It reads them while it renders, and registering a command
 * there would update whatever listens to the registry in the middle of a render.) With no new theme this is
 * a handful of lookups.
 */
export function beforeMenuOpens(): void {
  refreshThemeCommands()
}

/**
 * Opens the first menu that is on screen (File, or the folded menu) the way the keyboard would: first row
 * highlighted, arrows to move, Esc to leave. A scripted click is how the kit tells a key press from a pointer.
 */
function openFirstMenu(area: HTMLElement | null): void {
  const triggers = area?.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? []
  const first = [...triggers].find((button) => button.offsetParent !== null && !button.disabled)
  first?.click()
}

/**
 * On the stage Tab walks through the shapes, so the menus need a key of their own to be reachable without a
 * pointer. It is registered as a command (the one command the chrome owns, because it is about the chrome) so
 * that it shows up in the palette and the cheat sheet like every other key. `area` is the element that holds
 * the menus of whoever registers it: the command opens the first menu in it. A registration replaces the one
 * before it, so the top that was mounted last holds the key: the menu bar, or the simple UI's "Menu".
 */
export function menuBarKey(area: RefObject<HTMLElement | null>): void {
  registerCommands(
    splitDefs([
      {
        id: 'help.menuBar',
        title: 'Open the menu bar',
        group: 'Help',
        keys: ['F10', 'Alt+/'],
        keywords: 'menus file edit keyboard navigate',
        // The bar is the top bar's: not while the interface is hidden, nor in a mode that has the bar off the screen.
        enabled: () => partShown('topBar'),
        meta: { unavailable: () => partAwayBecause('topBar') },
        // After the current event: a palette or dialog that ran this is still closing and would take focus back.
        run: () => void window.setTimeout(() => openFirstMenu(area.current), 0),
      },
    ]),
  )
}

/**
 * The menu bar: File, Edit, Insert, Arrange, Layers, View, Flow, Agent, Help; in the AI factory interface the
 * Factory menu stands where Flow is (docs/design/ai-factory-core.md, 1.5).
 * Which of the two forms shows (the full bar or the single folded menu) is decided in CSS by the width of the
 * top bar, so both are always rendered.
 */
export const AppMenus = memo(function AppMenus() {
  const area = useRef<HTMLDivElement>(null)
  const appMode = useUI((s) => s.appMode)
  // A menu that waits for its commands comes onto the bar when the first of them is registered.
  const onBar = useSyncExternalStore(onCommandsChanged, () => idsOnBar(appMode)).split(' ')
  const menus = menusFor(appMode).filter((spec) => onBar.includes(spec.id))

  useEffect(() => menuBarKey(area), [])

  return (
    // Capture, so it runs ahead of the trigger's own handler, which is what opens the menu.
    <div
      ref={area}
      className="chrome-menu-area"
      onPointerDownCapture={beforeMenuOpens}
      onClickCapture={beforeMenuOpens}
      onKeyDownCapture={beforeMenuOpens}
    >
      <MenuBar className="chrome-menus" aria-label="Main menu">
        {menus.map((spec) => (
          <MenuButton key={spec.id} name={spec.id} label={spec.label} items={OPENERS.get(spec.id) ?? []} />
        ))}
      </MenuBar>
      <span className="chrome-menus-folded">
        <MenuButton name={menus.map((spec) => spec.id).join(' ')} label="Menu" icon={<Menu />} items={allMenus} tooltipSide="bottom" />
      </span>
    </div>
  )
})

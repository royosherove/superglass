import { getCommand, runCommand } from '../../commands/registry'
import { TAB_MENU, TITLE } from '../../docTabs/words'
import type { MenuItem } from '../kit'
import { isPinned } from '../../docTabs/tabs'
import { closeSeveral, duplicateTab, noneToClose, noNewTab, noOtherTab, noPin, setPinned, TABS } from './commands'
import { closeTab } from './openTabs'
import { useDocTabs } from './store'

/**
 * The rows of the menu of one tab of the strip, which a right click on the tab opens: "New tab" and "Duplicate
 * tab", under a rule "Pin tab" (on a pinned tab "Unpin tab"), and under a rule what closes this tab, every other
 * one, or those to its right. The tab need not be in front, and only "Duplicate tab" brings it there: a diagram
 * is copied as it stands on the stage. A row that cannot run is grey and says why.
 */

const keyOf = (command: string): string | undefined => getCommand(command)?.keys?.[0]

/** One row: `command` names what it does, and `why` greys it with its reason. */
function row(command: string, label: string, why: string | undefined, onSelect: () => void, shortcut?: string): MenuItem {
  return { id: command, command, label, shortcut, disabled: why !== undefined, ...(why ? { description: why } : {}), onSelect }
}

export function tabMenuItems(key: string): MenuItem[] {
  const { strip } = useDocTabs.getState()
  const inFront = key === strip.front
  const pin = !isPinned(strip, key)
  return [
    row(TABS.new, TITLE.new, noNewTab(), () => void runCommand(TABS.new), keyOf(TABS.new)),
    row(TABS.duplicate, TITLE.duplicate, noNewTab(), () => void duplicateTab(key)),
    { type: 'separator' },
    row(pin ? TABS.pin : TABS.unpin, pin ? TITLE.pin : TITLE.unpin, noPin(pin, key), () => setPinned(pin, key)),
    { type: 'separator' },
    // The key of "Close tab" closes the tab in front: on another tab's menu it would name a different tab than the row.
    row(TABS.close, TAB_MENU.close, noOtherTab(), () => void closeTab(key), inFront ? keyOf(TABS.close) : undefined),
    row(TABS.closeOthers, TITLE.closeOthers, noneToClose('others', key), () => void closeSeveral('others', key)),
    row(TABS.closeRight, TITLE.closeRight, noneToClose('right', key), () => void closeSeveral('right', key)),
  ]
}

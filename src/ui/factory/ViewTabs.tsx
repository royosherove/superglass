import { isBuiltInView, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { Tabs } from '../kit'
import type { TabOption } from '../kit'
import { openTabPressed } from '../phases/hold'
import { useAddedTabsSheet } from './addedTabsSheet'
import { openView } from './shell'
import { useShellCommands } from './useShellCommand'
import { viewRow, viewTip } from './viewList'
import type { ViewRow } from './viewList'
import { FACTORY_VIEW_INFO, useViewsWithTab } from './views'

/**
 * The view tabs at the left end of the strip (docs/design/ai-factory-core.md, 1.3): Build, Story, Simulate,
 * Observe and Bottleneck, icon and word, the open one underlined in the accent colour, each with what it is for
 * and its chord in its tooltip. Switching is instant and keeps everything else as it is. All five are drawn in
 * the first paint; a view that waits for its card (views.ts, `viewHasTab`) would have
 * its tab from the moment it has registered one, and none is drawn for it until then.
 *
 * The tabs are the rows of the list of views (./viewList.ts) that are on the strip, in its order: a view that
 * is added while the app runs stands after the fifth, icon and word, with its name and what it is for in its
 * tooltip and no chord, since it has no key of its own. One hook reads every tab's command, so the strip follows
 * a list that changes its length. What the strip does where it has no room for the added tabs' words, or for
 * the tabs themselves, is ./addedTabs.css: an added tab is drawn once those rules are there.
 */
export function ViewTabs() {
  const view = useUI((s) => s.factoryView)
  // One of the five is drawn from the shell's table, as it always was; a view that was added from its row.
  const onStrip = useViewsWithTab()
    .map((one): Pick<ViewRow, 'view' | 'name' | 'about' | 'icon' | 'command'> | undefined => (isBuiltInView(one) ? FACTORY_VIEW_INFO[one] : viewRow(one)))
    .filter((row) => row !== undefined)
  // The added tabs' rules load with the first of them (a person who adds nothing downloads none of it), and the
  // added tabs wait for them.
  const sheetThere = useAddedTabsSheet(onStrip.some((row) => !isBuiltInView(row.view)))
  const rows = sheetThere ? onStrip : onStrip.filter((row) => isBuiltInView(row.view))
  const commands = useShellCommands(rows.map((row) => row.command))

  const tabs = rows.map(({ view: value, name, about, icon: Icon }, index): TabOption<AnyView> => {
    const command = commands[index]
    return {
      value,
      label: name,
      icon: <Icon />,
      title: isBuiltInView(value) ? about : viewTip({ name, about }),
      shortcut: command?.chord,
      // The open view is never greyed out, whatever its command says.
      disabled: value !== view && command?.enabled === false,
    }
  })

  return <Tabs<AnyView> className="factory-tabs" aria-label="Views" value={view} tabs={tabs} onChange={openView} onPressOpen={openTabPressed} />
}

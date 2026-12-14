import { useDocTabs } from './store'

/**
 * The diagrams of the workspace that stand in the tabs behind the one in front, by the ids the workspace knows
 * them by: each once, in one order however the tabs stand. The tab in front is never among them (it keeps
 * nothing here: its diagram is on the stage), and neither is a drawing that is in no workspace.
 */
export function workspaceBehind(): string[] {
  const { strip, kept } = useDocTabs.getState()
  const ids = strip.tabs.filter((tab) => tab.key !== strip.front).map((tab) => kept[tab.key]?.workspace)
  return [...new Set(ids.filter((id) => typeof id === 'string'))].sort()
}

import { LINK_SAYS, placeOfLink } from '../../model/linkedDiagram'
import type { LinkPlace } from '../../model/linkedDiagram'
import type { NodeItem } from '../../model/types'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { readWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { noNewTab } from './commands'
import { inNewTab } from './openTabs'
import { useDocTabs } from './store'
import { bringToFront, handIsBusy } from './swap'
import { linkedAs } from './taken'

/**
 * Following the link of a Diagram shape (src/model/linkedDiagram.ts): the diagram of the workspace it names
 * comes to the front in the tab it has, or opens in a new tab beside the one in front. The tab a person came
 * from is the way back. Where every tab is taken nothing opens, and the app says what "New tab" says then: a
 * press on a shape never puts a drawing away.
 *
 * A link that leaves the workspace is refused before anyone is asked anything of it. Every other path becomes
 * the id the workspace knows a diagram by, and the diagram is asked for by that id.
 *
 * A link that is an address of the web is not followed here: a person is asked about it at their own press on
 * the shape and nowhere else (src/ui/linked/goInside.ts). Whoever comes this way with one is a program or the
 * app itself, and for them nothing is opened, asked or said.
 */

/** The key of the tab that shows the workspace's diagram `id`, where one does. */
function tabOfWorkspace(id: string): string | undefined {
  const { strip, kept } = useDocTabs.getState()
  if (linkedAs(useDoc.getState()) === id) return strip.front
  return strip.tabs.find((tab) => kept[tab.key]?.workspace === id)?.key
}

/** The workspace's id of the diagram a path leads to, or the one sentence that says why it opens nothing. */
async function leadsTo(place: Exclude<LinkPlace, { kind: 'address' }> | undefined): Promise<{ id: string } | { says: string }> {
  if (place === undefined) return { says: LINK_SAYS.none }
  if (place.kind === 'refused') return { says: place.why }
  const names = await readWorkspaceNames()
  if (!names) return { says: LINK_SAYS.noWorkspace(place.file) }
  return place.id !== undefined && names.has(place.id) ? { id: place.id } : { says: LINK_SAYS.notInWorkspace(place.file) }
}

/** Opens the diagram a Diagram shape links to, in a tab. Nothing happens while a shape is in hand or a label is typed. */
export async function openLinkOf(node: Pick<NodeItem, 'linkedDiagram'>): Promise<void> {
  if (handIsBusy()) return
  const place = node.linkedDiagram === undefined ? undefined : placeOfLink(node.linkedDiagram)
  if (place?.kind === 'address') return
  const say = useUI.getState().toast
  const to = await leadsTo(place)
  if ('says' in to) {
    say(to.says, node.linkedDiagram === undefined ? 'info' : 'error')
    return
  }
  const open = tabOfWorkspace(to.id)
  if (open === useDocTabs.getState().strip.front) say(LINK_SAYS.here)
  else if (open !== undefined) await bringToFront(open)
  else await openInNewTab(to.id)
}

/** Why no tab can be made now, in the sentence "New tab" says then; undefined where one can. */
export function whyNoTab(): string | undefined {
  const why = noNewTab()
  return why === undefined ? undefined : `${why}.`
}

/** Whether a tab can be made now. Where none can, the app says why. */
export function tabCanBeMade(): boolean {
  const why = whyNoTab()
  if (why !== undefined) useUI.getState().toast(why)
  return why === undefined
}

async function openInNewTab(id: string): Promise<void> {
  if (!tabCanBeMade()) return
  await inNewTab(async () => {
    await openDiagramOfWorkspace(id)
  })
}

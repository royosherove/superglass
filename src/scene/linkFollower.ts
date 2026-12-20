import type { LinkAddress } from '../model/linkAddress'
import type { ID, NodeItem } from '../model/types'

/**
 * Who follows the link of a Diagram shape (src/model/linkedDiagram.ts), and who asks a person about a link
 * that is an address of the web.
 *
 * Going into a diagram (./diagramTransition.ts) meets such a shape and has its link followed, but it cannot name
 * the tabs that follow it. They stand on the link to the workspace, which stands on that module, and whatever
 * loads that module for a run or for a connector's card would load the tabs, the workspace and the side panels
 * with it. So the follower is said here once, as the app's commands load (src/commands/defs/diagrams.ts), and
 * asked for here. The question about an address opens a dialog and leads to the tabs too, so who asks it is said
 * and asked for in the same way.
 */
type FollowsLink = (node: Pick<NodeItem, 'linkedDiagram'>) => Promise<void>

let follower: FollowsLink | undefined

/** Says who follows the link of a Diagram shape from now on. */
export function linksAreFollowedBy(follows: FollowsLink): void {
  follower = follows
}

/** Has the link of a Diagram shape followed. Nothing happens while nobody has been said to follow links. */
export async function followLinkOf(node: Pick<NodeItem, 'linkedDiagram'>): Promise<void> {
  await follower?.(node)
}

type AsksAboutAddress = (address: LinkAddress, shape: ID) => void

let asker: AsksAboutAddress | undefined

/** Says who asks a person about a link that is an address of the web from now on. */
export function addressesAreAskedBy(asks: AsksAboutAddress): void {
  asker = asks
}

/**
 * Has a person asked whether the diagram at an address is to be downloaded, and says which shape they pressed
 * that links to it. For a person's own press alone: its one caller is `goInsideByPress`
 * (src/ui/linked/goInside.ts). Nothing happens while nobody has been said to ask.
 */
export function askAboutAddress(address: LinkAddress, shape: ID): void {
  asker?.(address, shape)
}

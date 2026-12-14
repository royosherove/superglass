import type { ArchClient } from './client'

/** What stands under the address in the place of "Opened in the browser." where a tab of the app has the diagram open. */
export const ALREADY_OPEN = 'Already open in a browser tab.'
/** What stands there where no tab has the diagram in front and the open app holds it in a tab behind the one in front. */
export const IN_A_TAB_BEHIND = 'Already in the open app, as a tab behind the one in front: click its tab to see it.'

/** How long the server may take to say how many tabs have a diagram open, in ms: as long as a look at its health may take. */
const TABS_WITHIN = 1500

/** What became of opening a diagram for a person. */
export interface Opening {
  /** Whether the opener was handed the address and says that it started something. */
  opened: boolean
  /** How many tabs of the app have the diagram open, where the server said so in time. */
  tabs?: number
  /** How many tabs of the app hold the diagram in a tab behind the one in front, where the server says a number above 0. */
  behind?: number
  /** Only where the open app has the diagram, so that nothing was opened: the sentence that says where. */
  said?: string
}

/** A number that the server says of tabs, where it is a whole number of 0 or more. */
const counted = (figure: unknown): number | undefined => (typeof figure === 'number' && Number.isInteger(figure) && figure >= 0 ? figure : undefined)

/** How many tabs of the app have the diagram open and how many hold it behind the one in front: each where the server says so in time, in one answer. */
async function tabsOn(client: Pick<ArchClient, 'view'>, id: string): Promise<{ tabs?: number; behind?: number }> {
  try {
    const { tabs, behind } = await client.view(id, TABS_WITHIN)
    return { tabs: counted(tabs), behind: counted(behind) }
  } catch {
    return {}
  }
}

/**
 * Opens the address of a diagram with `open`, unless the app that is open on the server behind `client` has
 * that diagram already: in the tab in front, or, where no tab has it in front, in a tab behind. A second
 * browser tab would show the same diagram, so nothing is opened and `said` says where it is. The question never
 * costs a person the browser: where the server does not answer it in time, `open` is called, and a server that
 * says nothing of tabs behind is taken to have none.
 */
export async function openOnce(client: Pick<ArchClient, 'view'>, id: string, url: string, open: (url: string) => boolean): Promise<Opening> {
  const { tabs, behind = 0 } = await tabsOn(client, id)
  const figures = { ...(tabs === undefined ? {} : { tabs }), ...(behind > 0 ? { behind } : {}) }
  if (tabs !== undefined && tabs > 0) return { opened: false, ...figures, said: ALREADY_OPEN }
  if (tabs === 0 && behind > 0) return { opened: false, ...figures, said: IN_A_TAB_BEHIND }
  return { opened: open(url), ...figures }
}

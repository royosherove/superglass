import type { ArchClient } from './client'

/** What stands under the address in the place of "Opened in the browser." where a tab of the app has the diagram open. */
export const ALREADY_OPEN = 'Already open in a browser tab.'

/** How long the server may take to say how many tabs have a diagram open, in ms: as long as a look at its health may take. */
const TABS_WITHIN = 1500

/** What became of opening a diagram for a person. */
export interface Opening {
  /** Whether the opener was handed the address and says that it started something. */
  opened: boolean
  /** How many tabs of the app have the diagram open, where the server said so in time. */
  tabs?: number
  /** Only where a tab has the diagram open, so that nothing was opened: the sentence that says so. */
  said?: string
}

/** How many tabs of the app have the diagram open, or undefined where the server does not say so in time. */
async function tabsOn(client: Pick<ArchClient, 'view'>, id: string): Promise<number | undefined> {
  try {
    const { tabs } = await client.view(id, TABS_WITHIN)
    return Number.isInteger(tabs) && tabs >= 0 ? tabs : undefined
  } catch {
    return undefined
  }
}

/**
 * Opens the address of a diagram with `open`, unless a tab of the app has that diagram open on the server
 * behind `client`: a second tab would show the same diagram, so nothing is opened and `said` says why.
 * The question never costs a person the browser: where the server does not answer it in time, `open` is called.
 */
export async function openOnce(client: Pick<ArchClient, 'view'>, id: string, url: string, open: (url: string) => boolean): Promise<Opening> {
  const tabs = await tabsOn(client, id)
  if (tabs !== undefined && tabs > 0) return { opened: false, tabs, said: ALREADY_OPEN }
  return { opened: open(url), ...(tabs === undefined ? {} : { tabs }) }
}

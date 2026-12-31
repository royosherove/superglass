import { MAX_MADE_TABS } from '../src/docTabs/tabs'
import { otherIdSaid } from '../src/api/takenId'
import type { ArchDocument } from '../src/model/types'
import type { CreatedDiagram } from './client'
import type { Context } from './command'
import { openItWith } from './commands/view'
import { placeTyped, serveItWith } from './many'
import { resolveWhere } from './where'

/** A new diagram, as the command that made it answers: where it is as data, and in two lines (where it is, and how to open it). */
export interface Kept {
  json: Record<string, unknown>
  lines: string[]
}

/** What a diagram made on a running app is followed by: nothing opened it, the command that opens it, and its address. */
const notOpenedYet = (id: string, url: string, place: string): string => `Not opened yet. ${openItWith(id, place)}, or give this address: ${url}`

/** What a diagram made in a folder is followed by: the command that serves that folder. */
export const noServerYet = ({ dir }: Context['globals']): string => `No server is running. To open it in the app, start one: ${serveItWith(dir)}`

/** What the open app does with a diagram that an agent made, as every answer of a making begins to say it where a tab of the app was told. */
export const ADDED_AS_TAB = `The open app adds it as a tab behind the one in front, up to ${MAX_MADE_TABS} new tabs at a time`

/** Whether a tab of the app was told of a new diagram. A server of an earlier version does not say: then nobody counts as told. */
export const toldATab = ({ tabsTold }: Pick<CreatedDiagram, 'tabsTold'>): boolean => tabsTold !== undefined && Number.isInteger(tabsTold) && tabsTold > 0

/** What a diagram made on a running app is followed by: what the open app does with it where a tab was told of it, else that nothing opened it. */
export const afterMaking = (created: Pick<CreatedDiagram, 'id' | 'url' | 'tabsTold'>, globals: Context['globals']): string =>
  toldATab(created) ? `${ADDED_AS_TAB}: click its tab to see it. Address: ${created.url}` : notOpenedYet(created.id, created.url, placeTyped(globals))

/**
 * Puts a document into the workspace as a new diagram: on the running server, or in the workspace folder. With
 * no id the workspace makes one from the document's name, and adds a number while a diagram of that id is there.
 */
export async function keepNew(doc: ArchDocument, id: string | undefined, ctx: Context): Promise<Kept> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind === 'server') {
    const created = await where.client.create({ name: doc.name, id, document: doc })
    return { json: { id: created.id, server: where.client.url, url: created.url }, lines: [`Created "${created.id}" on ${where.client.url}`, ...otherIdSaid(created), afterMaking(created, ctx.globals)] }
  }
  const created = await where.workspace.create({ name: doc.name, id, document: doc }, 'cli')
  return { json: { id: created.id, dir: where.workspace.dir }, lines: [`Created "${created.id}" in ${where.workspace.dir}`, ...otherIdSaid(created), noServerYet(ctx.globals)] }
}

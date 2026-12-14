import type { ArchDocument } from '../src/model/types'
import type { Context } from './command'
import { openItWith } from './commands/view'
import { commandName } from './host/installed'
import { resolveWhere } from './where'

/** A new diagram, as the command that made it answers: where it is as data, and in two lines (where it is, and how to open it). */
export interface Kept {
  json: Record<string, unknown>
  lines: string[]
}

/** What a diagram made on a running app is followed by: nothing opened it, the command that opens it, and its address. */
export const notOpenedYet = (id: string, url: string): string => `Not opened yet. ${openItWith(id)}, or give this address: ${url}`

/**
 * Puts a document into the workspace as a new diagram: on the running server, or in the workspace folder. With
 * no id the workspace makes one from the document's name, and adds a number while a diagram of that id is there.
 */
export async function keepNew(doc: ArchDocument, id: string | undefined, ctx: Context): Promise<Kept> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind === 'server') {
    const created = await where.client.create({ name: doc.name, id, document: doc })
    return { json: { id: created.id, server: where.client.url, url: created.url }, lines: [`Created "${created.id}" on ${where.client.url}`, notOpenedYet(created.id, created.url)] }
  }
  const created = await where.workspace.create({ name: doc.name, id, document: doc }, 'cli')
  return { json: { id: created.id, dir: where.workspace.dir }, lines: [`Created "${created.id}" in ${where.workspace.dir}`, `No server is running: start one with "${commandName()} serve --background" to open it in the app.`] }
}

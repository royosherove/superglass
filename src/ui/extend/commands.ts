import type { CommandDef } from '../../commands/meta'
import { kinds } from '../../extend/kinds'
import { openExtensions } from './open'

/**
 * The two commands of extensions: "Extensions" (File, Extensions) and "Add an extension from a file".
 *
 * What the app is made of and what a person added is no part of the AI factory: both commands are in Basic as in
 * AI factory, the last two of the app's own list, and File has its row "Extensions" in both.
 */

/**
 * What a person might type for them, and the kinds this app reads by their ids ("view"; "icons" from the day
 * that kind is registered): the palette answers no word with a kind the app cannot read.
 */
function keywords(): string {
  return ['add-on', 'plug-in', 'customise', 'extend', ...kinds().map((kind) => kind.id)].join(' ')
}

/** The commands for the app's list (`commandDefs`). */
export function extendCommands(): CommandDef[] {
  return [
    { id: 'extend.manage', title: 'Extensions', group: 'File', keywords: keywords(), run: () => openExtensions() },
    { id: 'extend.addFile', title: 'Add an extension from a file', group: 'File', keywords: keywords(), run: () => openExtensions({ pick: true }) },
  ]
}

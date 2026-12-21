/**
 * Stands in the viewer for the talk of the app with a server (src/remote/sync.ts). A still drawing is linked to
 * no workspace and opens no connection: every function here says so where it is called. The name that a
 * window gives itself, which the reader of stored files takes along, is one name for every frame here, in the
 * form of the app's own. A value that no file on the road of the viewer takes stands empty, and a row holds
 * that none is taken.
 */
import type * as App from '../../remote/sync'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('talk with a server')

export const NOW_IN_BROWSER = ''
export const sayNothingOf: typeof App.sayNothingOf = cannot
export const askedNow: typeof App.askedNow = cannot
export const heldInFile: typeof App.heldInFile = cannot
export const tellOfSaved: typeof App.tellOfSaved = cannot
export const clientId = 'browser-still'
export const sayTabsBehind: typeof App.sayTabsBehind = cannot
export const agentTurnEnded: typeof App.agentTurnEnded = cannot
export const openWorkspaceDiagram: typeof App.openWorkspaceDiagram = cannot
export const connectToWorkspace: typeof App.connectToWorkspace = cannot
export const readWorkspaceDiagrams: typeof App.readWorkspaceDiagrams = cannot
export const tellOfMade: typeof App.tellOfMade = cannot
export const disconnectFromWorkspace: typeof App.disconnectFromWorkspace = cannot

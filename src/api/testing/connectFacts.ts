import { mcpEntry } from '../connect'
import type { ConnectFacts } from '../connect'

/**
 * What a server on this computer says of itself, for the tests of everything that reads it (the pure
 * sentences, the page's store, the dialog, the status, the command): one place.
 */
export const HOME = '/home/ada'
export const ADDRESS = 'http://127.0.0.1:5861'
export const SCRIPT = `${HOME}/superglass/cli/bin.js`

export function connectFacts(over: Partial<ConnectFacts> = {}): ConnectFacts {
  return {
    address: ADDRESS,
    reach: 'this-computer',
    workspace: `${HOME}/diagrams`,
    home: HOME,
    command: { script: SCRIPT, built: true },
    entry: mcpEntry(SCRIPT, { server: ADDRESS }),
    skill: { folder: `${HOME}/superglass/skills/superglass`, address: `${ADDRESS}/api/skill` },
    open: [{ id: 'orders', name: 'Orders', tabs: 1 }],
    ...over,
  }
}

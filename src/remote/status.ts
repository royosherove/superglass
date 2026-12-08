import { create } from 'zustand'

/**
 * Where this tab stands with the local Superglass server, for the chrome to show (a "saved to workspace" mark, the
 * name of the workspace diagram) and for scripts to wait on.
 */
export interface RemoteStatus {
  /** The page is served by a Superglass server (`superglass serve`), and it is answering. */
  connected: boolean
  /** The workspace diagram this tab has open (`?doc=<id>`), or null when it is working on its own. */
  documentId: string | null
  /**
   * - idle:    no workspace diagram is open
   * - loading: fetching it
   * - unsaved: there are edits that have not been sent yet
   * - saving:  sending them
   * - saved:   the workspace file holds what is on the stage
   * - error:   the last save did not go through; it will be tried again
   */
  state: 'idle' | 'loading' | 'unsaved' | 'saving' | 'saved' | 'error'
  /**
   * The workspace's own sentence where it refused this tab's last save, while `state` is 'error'; null in every
   * other state, and in 'error' where it refused no save (no answer came, the server failed, or a load failed).
   */
  refused: string | null
  /** The revision of the workspace diagram this tab last saw. */
  revision: number | null
  /** When the stage and the workspace file last matched (milliseconds since the epoch). */
  syncedAt: number | null
}

export const useRemote = create<RemoteStatus>()(() => ({
  connected: false,
  documentId: null,
  state: 'idle',
  refused: null,
  revision: null,
  syncedAt: null,
}))

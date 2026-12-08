import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { keepHandle } from './handles'
import { noteFile } from './opened'
import { useKeeping } from './status'
import { FILE_KEY, readTabItem, writeTabItem } from './storage'

/**
 * The file on disk that the open diagram was saved to or opened from, in browsers that hand out a handle to it.
 * With it, Save writes straight back to that file instead of producing another download.
 *
 * The handle is tied to the diagram it belongs to and dropped the moment another diagram takes its place:
 * saving must never overwrite a file with a different diagram.
 *
 * The name of the file is known in every browser, handle or not, and is published for the interface to show
 * (`useKeeping.fileName`). The tab remembers it with the diagram it belongs to, so that a reload, which brings
 * the diagram back, still says which file it is in (`fileNameBeforeReload`). The handle does not survive a
 * reload: the first Save after one asks where the diagram goes.
 *
 * Each file is also noted as a place a diagram lives (`opened.ts`), and its handle is kept in the browser's
 * database (`handles.ts`), so that File, Recent diagrams can name the file and read it again.
 */

let current: { handle: FileSystemFileHandle; documentId: ID } | null = null

export function rememberFile(handle: FileSystemFileHandle, documentId: ID): void {
  current = { handle, documentId }
  rememberFileName(handle.name)
  const { name } = useDoc.getState().doc
  void keepHandle(documentId, handle).then((kept) => {
    if (kept) noteFile(documentId, name, handle.name, true)
  })
}

/** The name of the file the open diagram was opened from or last saved to, where there is no handle to it. */
export function rememberFileName(name: string | null): void {
  if (useKeeping.getState().fileName !== name) useKeeping.setState({ fileName: name })
  const { doc } = useDoc.getState()
  writeTabItem(FILE_KEY, name === null ? null : JSON.stringify({ id: doc.id, name }))
  if (name !== null) noteFile(doc.id, doc.name, name, false)
}

/**
 * The name of the file the given diagram was saved to or opened from in this tab before it was reloaded; null
 * when it had none, or when what the tab remembers is about another diagram.
 */
export function fileNameBeforeReload(documentId: ID): string | null {
  try {
    const value: unknown = JSON.parse(readTabItem(FILE_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) return null
    const { id, name } = value as Record<string, unknown>
    return id === documentId && typeof name === 'string' && name !== '' ? name : null
  } catch {
    return null
  }
}

/** The file of this diagram, if the browser gave us one and the diagram has not been replaced since. */
export function fileOf(documentId: ID): FileSystemFileHandle | null {
  return current?.documentId === documentId ? current.handle : null
}

/** Cuts the link to the file: another diagram has taken the place of the one it belonged to. */
export function forgetFile(): void {
  current = null
  rememberFileName(null)
}

/** Drops the handle but not the name: the next Save asks where the diagram goes. */
export function forgetFileHandle(): void {
  current = null
}

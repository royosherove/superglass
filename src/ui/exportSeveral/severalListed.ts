import { isFoundId } from '../../api/fields'
import { levelsOf } from '../../api/levels'
import { withoutUnseen } from '../../api/unseen'
import { UNNAMED } from '../../embed/block/blockPage'
import { jsonOf, oneLine } from '../../model/line'
import type { ArchDocument } from '../../model/types'
import { bodyUpTo } from '../../remote/boundedBody'
import { pageHealth } from '../../remote/health'
import { LONGEST_LIST_BYTES } from '../../remote/newest'
import { useDocTabs } from '../docTabs/store'
import { documentOf } from '../docTabs/room'

/**
 * The diagrams that the window "Export several diagrams" lists: those of the workspace, as the server lists them,
 * and where there is no server or the workspace is empty, those that are open in tabs.
 */

/** One row of the list. */
export interface DiagramListed {
  /** The workspace's id of the diagram; of an open one, the id of its drawing. */
  id: string
  /** Its name on one line, with nothing in it that nobody sees. */
  name: string
  /** How many diagrams it holds inside its shapes. */
  inside: number
  /** Why the server cannot read it: such a row is never ticked. */
  unreadable?: string
  /** The drawing itself, of one that is open in a tab. */
  open?: ArchDocument
}

export interface SeveralListed {
  from: 'workspace' | 'tabs'
  /** Why the list is of the tabs. */
  because?: 'no server' | 'empty workspace'
  /** The folder of the workspace, as the server named it when the list was asked for. */
  folder?: string
  rows: DiagramListed[]
}

/** How long the server's list is waited for: a large folder takes seconds, and a server that is gone refuses at once. */
const LIST_WAIT_MS = 20_000

/** A name as the window and the names of what failed say it. */
export const nameSaid = (name: string): string => oneLine(withoutUnseen(name)) || UNNAMED

/** The rows of an answer to `GET /api/diagrams`, in its order. Null for an answer that is no list. Pure. */
export function rowsOf(body: unknown): DiagramListed[] | null {
  const listed = typeof body === 'object' && body !== null ? (body as { diagrams?: unknown }).diagrams : undefined
  if (!Array.isArray(listed)) return null
  return listed.flatMap((row: unknown): DiagramListed[] => {
    if (typeof row !== 'object' || row === null) return []
    const { id, name, subDiagrams, error } = row as Record<string, unknown>
    if (typeof id !== 'string' || !isFoundId(id)) return []
    return [
      {
        id,
        name: nameSaid(typeof name === 'string' && name !== '' ? name : id),
        inside: typeof subDiagrams === 'number' && Number.isInteger(subDiagrams) && subDiagrams > 0 ? subDiagrams : 0,
        ...(typeof error === 'string' ? { unreadable: nameSaid(error) } : {}),
      },
    ]
  })
}

async function workspaceRows(): Promise<DiagramListed[] | null> {
  try {
    const response = await fetch('/api/diagrams', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(LIST_WAIT_MS) })
    const text = response.ok ? await bodyUpTo(response, LONGEST_LIST_BYTES) : null
    return text === null ? null : rowsOf(jsonOf(text))
  } catch {
    return null
  }
}

/** The diagrams that are open in tabs, in the order of the strip. */
function openRows(): DiagramListed[] {
  return useDocTabs.getState().strip.tabs.flatMap(({ drawing }) => {
    const open = documentOf(drawing)
    return open === undefined ? [] : [{ id: drawing, name: nameSaid(open.name), inside: levelsOf(open).length - 1, open }]
  })
}

/** The folder of the workspace that the server behind the page has now; undefined where none is named. */
export const folderOfNow = async (): Promise<string | undefined> => (await pageHealth(true)).folder ?? undefined

/**
 * Reads the list anew. It never throws: where no server answers with one, the list is of what is open. The folder is
 * asked for first, so a list of another workspace never stands under it unseen.
 */
export async function listSeveral(): Promise<SeveralListed> {
  const folder = await folderOfNow()
  const rows = await workspaceRows()
  if (rows !== null && rows.length > 0) return { from: 'workspace', rows, ...(folder === undefined ? {} : { folder }) }
  return { from: 'tabs', because: rows === null ? 'no server' : 'empty workspace', rows: openRows() }
}

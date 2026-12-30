import type { Originals } from '../../api/originals'
import { asTyped, nameRung } from '../../find/find'
import { nameKey } from '../../model/shapeFilter'
import type { ArchDocument } from '../../model/types'
import { readWorkspaceDiagrams } from '../../remote/sync'
import { useRemote } from '../../remote/status'

/** The diagrams of the workspace that can be copied, and one of them as the operations are handed it. */

export interface DiagramToCopy {
  id: string
  name: string
  shapes: number
  /** How many diagrams stand inside its shapes. */
  inside: number
  /** The server could not read its file: it is listed, and cannot be chosen. */
  unreadable: boolean
}

const number = (value: unknown): number => (typeof value === 'number' && value > 0 ? value : 0)

/** The rows of the server's list, by name; the diagram on the stage is not one of them. Null for an answer that is no list. */
export function rowsToCopy(body: unknown, itself: string | null): DiagramToCopy[] | null {
  const listed = typeof body === 'object' && body !== null ? (body as { diagrams?: unknown }).diagrams : undefined
  if (!Array.isArray(listed)) return null
  const rows = (listed as Array<Record<string, unknown> | null>).flatMap((row): DiagramToCopy[] => {
    if (typeof row?.id !== 'string' || row.id === '' || row.id === itself) return []
    const name = typeof row.name === 'string' && row.name.trim() !== '' ? row.name : row.id
    return [{ id: row.id, name, shapes: number(row.shapes), inside: number(row.subDiagrams), unreadable: typeof row.error === 'string' }]
  })
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

/** Asks the server for them. Null where it does not answer: it never throws. */
export async function diagramsToCopy(): Promise<DiagramToCopy[] | null> {
  try {
    const response = await fetch('/api/diagrams', { cache: 'no-store' })
    return response.ok ? rowsToCopy(await response.json(), useRemote.getState().documentId) : null
  } catch {
    return null
  }
}

/** The diagrams that a typing finds by name or by id, the best match first; those that cannot be read last. */
export function diagramsFound(all: readonly DiagramToCopy[], query: string): DiagramToCopy[] {
  const typed = asTyped(query)
  const rung = ({ id, name }: DiagramToCopy): number => (typed === '' ? 1 : Math.min(nameRung(nameKey(name), typed) ?? Infinity, nameRung(nameKey(id), typed) ?? Infinity))
  return all
    .map((row) => ({ row, at: rung(row) }))
    .filter(({ at }) => at < Infinity)
    .sort((a, b) => Number(a.row.unreadable) - Number(b.row.unreadable) || a.at - b.at)
    .map(({ row }) => row)
}

/** A diagram of the workspace as it is now: `gone` where there is none of that id, null where it could not be read. */
export async function originalNow(id: string): Promise<ArchDocument | 'gone' | null> {
  const [asked] = readWorkspaceDiagrams([id], true)
  return asked
}

/** What the operations are handed of the workspace: that one diagram. */
export const originalsOf = (id: string, doc: ArchDocument): Originals => ({ itself: useRemote.getState().documentId, read: new Map([[id, { doc }]]), there: [] })

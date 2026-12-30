import { act } from 'react'
import { vi } from 'vitest'
import { createFromOps } from '../../api/ops'
import type { ArchDocument, ID } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { forgetServer } from '../../remote/health'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'

/** For the tests of this folder: a made-up town whose workspace the page reads, and a server that answers for it. */

/** A bakery of two shapes, with a diagram further in, one story and one decision. */
export const bakery = (more: readonly unknown[] = []): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' },
    { op: 'addShape', kind: 'box', id: 'counter', label: 'Counter' },
    { op: 'connect', from: 'oven', to: 'counter', label: 'bread' },
    { op: 'createSubDiagram', shape: 'oven', name: 'In the oven' },
    { op: 'setDecision', title: 'Bake at night' },
    ...more,
  ]).doc

/** The town that the copies go into: Bread has nothing inside, Milk has a diagram that holds one shape and that Cream opens too. */
export const town = (): ArchDocument =>
  createFromOps('Town', [
    { op: 'addShape', kind: 'box', id: 'bread', label: 'Bread' },
    { op: 'addShape', kind: 'box', id: 'milk', label: 'Milk' },
    { op: 'addShape', kind: 'box', id: 'cream', label: 'Cream' },
    { op: 'createSubDiagram', shape: 'milk', name: 'In the milk' },
  ]).doc

/** The diagram that a shape of the open diagram opens. */
export const insideOf = (shape: ID) => {
  const { doc } = useDoc.getState()
  return doc.diagrams?.[doc.nodes[shape].explodesTo as ID]
}

/** What the server holds: a drawing by its id, or null for a file that it cannot read. */
export type Workspace = Record<string, ArchDocument | null>

/** Puts a server behind the page. Answers the paths it was asked for. */
export function serveWorkspace(held: Workspace, open: string | null = 'town'): string[] {
  const asked: string[] = []
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  forgetServer()
  const mark = document.createElement('meta')
  mark.name = 'superglass-server'
  document.head.append(mark)
  useRemote.setState({ connected: true, documentId: open })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input)
    asked.push(path)
    if (path.endsWith('/health')) return answer({ name: 'arch3d' })
    if (path === '/api/diagrams') {
      return answer({
        diagrams: Object.entries(held).map(([id, doc]) =>
          doc ? { id, name: doc.name, shapes: [doc, ...Object.values(doc.diagrams ?? {})].reduce((sum, { nodes }) => sum + Object.keys(nodes).length, 0), subDiagrams: Object.keys(doc.diagrams ?? {}).length } : { id, name: id, shapes: 0, subDiagrams: 0, error: 'It is no diagram.' },
        ),
      })
    }
    const doc = held[decodeURIComponent(path.replace('/api/diagrams/', ''))]
    return doc ? answer({ document: JSON.parse(serializeDocument(doc)) as unknown, revision: 1 }) : answer({ error: 'Not here.' }, doc === null ? 422 : 404)
  })
  return asked
}

export function noServer(): void {
  document.head.querySelector('meta[name="superglass-server"]')?.remove()
  useRemote.setState({ connected: false, documentId: null })
  vi.unstubAllGlobals()
}

/** Lets what was asked come, until `there` answers something. */
export async function until<T>(there: () => T | null | undefined | false): Promise<T> {
  return vi.waitFor(async () => {
    await act(async () => {
      await Promise.resolve()
    })
    const found = there()
    if (!found) throw new Error('It has not come.')
    return found
  }, 10_000)
}

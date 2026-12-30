import { vi } from 'vitest'
import { useBrands } from './brandsKept'
import { useRemote } from './status'

/**
 * A workspace that keeps brands, for a row: it answers `/api/brands` as the server does (server/brandDoor.ts), from
 * the files that it is handed, and keeps what is sent. `asked`: every request, in its order. A file with a word
 * `torn` cannot be read, and that word says why.
 */
export function brandShelf(files: Record<string, Record<string, unknown>>): { files: Record<string, Record<string, unknown>>; asked: string[]; answers: { down: boolean } } {
  const asked: string[] = []
  const answers = { down: false }
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  vi.stubGlobal('fetch', async (address: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${address}`)
    if (answers.down) throw new TypeError('no answer')
    const [path, query = ''] = address.split('?')
    const id = path.split('/')[3]
    if (id === undefined) return json(200, { brands: Object.entries(files).map(([one, file]) => (file.torn !== undefined ? { id: one, error: file.torn } : { id: one, name: file.name, colours: 1, rules: 1, ...((file.pictures as { logo?: string } | undefined)?.logo !== undefined && { logo: true }) })), more: false })
    if (init?.method === 'PUT') {
      if (Object.hasOwn(files, id) && !query.includes('replace')) return json(409, { error: `There is a brand "${id}" already, and it was left as it is.` })
      files[id] = JSON.parse(String(init.body)) as Record<string, unknown>
      return json(200, { id })
    }
    if (Object.hasOwn(files, id) && files[id].torn !== undefined) return json(422, { error: files[id].torn })
    return Object.hasOwn(files, id) ? json(200, { id, brand: files[id] }) : json(404, { error: `There is no brand "${id}".` })
  })
  useBrands.setState({ brands: [], unreadable: [] })
  useRemote.setState({ connected: true })
  return { files, asked, answers }
}

/** The page as it is where no server answers. */
export function noShelf(): void {
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
  useBrands.setState({ brands: [], unreadable: [] })
}

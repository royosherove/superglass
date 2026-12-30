import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../name.mjs'
import { useDoc } from '../../store/docStore'
import { freshTabs, useDocTabs } from '../docTabs/store'
import { listSeveral, rowsOf } from './severalListed'

/** The diagrams that the window lists: those of the workspace, and those of the tabs where no list comes. */

const listed = (body: unknown): void => {
  vi.stubGlobal('fetch', async () => new Response(typeof body === 'string' ? body : JSON.stringify(body)))
}
afterEach(() => vi.unstubAllGlobals())

const row = (id: string, more: object = {}): object => ({ id, name: `The ${id}`, subDiagrams: 0, ...more })

describe('the rows of the server’s list', () => {
  it('keep its order, each with its name and how many diagrams it holds inside', () => {
    expect(rowsOf({ diagrams: [row('bakery', { subDiagrams: 2 }), row('mill')] })).toEqual([
      { id: 'bakery', name: 'The bakery', inside: 2 },
      { id: 'mill', name: 'The mill', inside: 0 },
    ])
  })

  it('leave out an id that no workspace gives, and say of a file that cannot be read why', () => {
    expect(rowsOf({ diagrams: [row('../bakery'), row(''), 7, null, row('cellar', { name: 'cellar', error: 'It is no JSON.' })] })).toEqual([{ id: 'cellar', name: 'cellar', inside: 0, unreadable: 'It is no JSON.' }])
  })

  it('show a name on one line, with nothing in it that nobody sees', () => {
    const name = `Oven${String.fromCodePoint(0x202e)}\nroom`
    expect(rowsOf({ diagrams: [row('oven', { name })] })?.[0].name).toBe('Oven room')
  })

  it('are none for an answer that is no list', () => {
    expect([rowsOf(null), rowsOf([]), rowsOf({ diagrams: 'x' })]).toEqual([null, null, null])
  })
})

describe('what the window lists', () => {
  it('is the workspace where the server lists one', async () => {
    listed({ diagrams: [row('bakery')] })
    expect(await listSeveral()).toMatchObject({ from: 'workspace', rows: [{ id: 'bakery' }] })
  })

  it('comes with the folder of the workspace, asked for before the list', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (address: string) => {
      asked.push(address)
      return new Response(JSON.stringify(address === '/api/health' ? { name: TECH.healthName.written, workspace: '/srv/town' } : { diagrams: [row('bakery')] }))
    })
    expect([(await listSeveral()).folder, asked]).toEqual(['/srv/town', ['/api/health', '/api/diagrams']])
  })

  it.each([
    ['<!doctype html>', 'no server'],
    [{ diagrams: [] }, 'empty workspace'],
  ])('is what is open where the answer is %j, and says why: %s', async (body, because) => {
    listed(body)
    useDocTabs.setState(freshTabs(), true)
    const { doc } = useDoc.getState()
    const { from, because: why, rows } = await listSeveral()
    expect([from, why, rows.map(({ id, open }) => [id, open === doc])]).toEqual(['tabs', because, [[doc.id, true]]])
  })
})

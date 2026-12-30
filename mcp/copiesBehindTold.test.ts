import { describe, expect, it } from 'vitest'
import { copiesBehindSaid, copiesLeftSaid } from '../src/api/copiesCheck'
import { appliedText } from './text'

/** What the tools say of the diagrams that hold a copy of one that was changed. */

const SUMMARY = { name: 'x', shapeTheme: 'tiles', layers: 1, shapes: 0, connectors: 0, views: 0, subDiagrams: 0, totalShapes: 0, totalConnectors: 0 }
const said = (copies?: unknown): string[] => appliedText({ id: 'bakery', revision: 2, results: [], warnings: [], summary: SUMMARY, copies }).split('\n').slice(1)

describe('copies that are behind after a change', () => {
  it('are named by apply_ops with the call that brings one up to date', () => {
    expect(said({ behind: ['town'] })).toEqual(['', 'A copy of this diagram is in town, and it is behind now. To bring it up to date: apply_ops {"id": "town", "ops": [{ "op": "updateFromOriginal" }]}'])
    expect(said({ behind: ['harbour', 'town'] })).toEqual(['', 'Copies of this diagram are in harbour and town, and they are behind now. This brings every copy up to date: apply_ops {"ids": "all", "ops": [{ "op": "updateFromOriginal" }]}'])
  })

  it.each([undefined, null, 'town', {}, { behind: 'town' }, { behind: [] }, { behind: [7] }])('are not said for an answer that names none: %j', (copies) => {
    expect(said(copies)).toEqual([])
  })

  it('are counted past eight, and so are those that were not looked at', () => {
    const many = Array.from({ length: 11 }, (_, at) => `shop-${at}`)
    const text = copiesBehindSaid({ behind: many, notRead: 1 }, { door: 'http' })
    expect(text).toContain('shop-6, shop-7 and 3 more, and they are behind now. 1 more holds a copy and was not looked at.')
    expect(copiesLeftSaid(many, { door: 'cli', command: 'superglass', place: ' --dir /srv/town' })).toMatch(/^Copies in shop-0, .* and 3 more are behind their originals now\. .*\| superglass apply --all - --dir \/srv\/town$/)
  })
})

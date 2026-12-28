import { describe, expect, it } from 'vitest'
import { renameSavedView } from './savedViewNamed'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from './testing/namesTyped'
import type { SavedView } from './types'

const pose = { position: [0, 9, 9], target: [0, 0, 0], projection: 'perspective', zoom: 1 } as const
const views = (): SavedView[] => [
  { id: 'v1', name: 'Porch', pose: { ...pose, position: [...pose.position], target: [...pose.target] } },
  { id: 'v2', name: 'Porch', pose: { ...pose, position: [...pose.position], target: [...pose.target] }, start: true, slowTurn: true },
]
const named = (id: string, typed: string): SavedView[] => {
  const list = views()
  renameSavedView(list, id, typed)
  return list
}

describe('renameSavedView', () => {
  it('names the view of that id and changes nothing else', () => {
    const [first, second] = views()
    expect(named('v2', '  Garden ')).toEqual([first, { ...second, name: 'Garden' }])
    expect(named('v1', PAYMENTS_WITH_MARKS)).toEqual([{ ...first, name: 'Payments' }, second])
  })

  it.each([['v1', ''], ['v1', '  '], ['v1', MARKS_ALONE], ['v7', 'Garden'], ['Porch', 'Garden']])('leaves every name where nothing of the new one is kept or no view has the id (%#)', (id, typed) => {
    expect(named(id, typed)).toEqual(views())
  })
})

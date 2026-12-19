import { describe, expect, it } from 'vitest'
import { grown, ListsById, PlaceLists } from './placeLists'

describe('lists of places in typed arrays', () => {
  it('reads a list in the order its members were added, whatever was added between them', () => {
    const lists = new PlaceLists()
    for (const [list, member] of [[2, 0], [0, 1], [2, 3], [0, 4], [2, 7]]) lists.add(list, member)
    const read = (list: number): number[] => {
      const members: number[] = []
      for (let member = lists.first(list); member >= 0; member = lists.next(member)) members.push(member)
      return members
    }
    expect([read(0), read(1), read(2), read(5_000)]).toEqual([[1, 4], [], [0, 3, 7], []])
    expect([lists.last(0), lists.last(1), lists.last(2), lists.last(5_000)]).toEqual([4, -1, 7, -1])
    expect([lists.next(2), lists.next(9_000), lists.previous(3)]).toEqual([-1, -1, -1])
  })

  it('reads a list backwards where it was made for that', () => {
    const lists = new PlaceLists(true)
    for (const member of [5, 6, 2_000]) lists.add(1, member)
    lists.add(0, 7)
    expect([lists.previous(2_000), lists.previous(6), lists.previous(5), lists.previous(7), lists.previous(8), lists.previous(9_000)]).toEqual([6, 5, -1, -1, -1, -1])
  })

  it('keeps what an array held when it grows', () => {
    const small = Int32Array.of(4, 5)
    expect(grown(small, 2)).toBe(small)
    const longer = grown(small, 3)
    expect([longer.length >= 3, longer[0], longer[1], longer[2]]).toEqual([true, 4, 5, 0])
  })
})

describe('lists by an id of the record', () => {
  it('names a list by the place of an item, and gives every other id a list of its own', () => {
    const lists = new ListsById()
    // Three items have their place as their id; the ids 7, 2.5, -1 and NaN are no such place.
    const added: Array<[id: number, member: number]> = [[0, 0], [7, 1], [2, 2], [0, 3], [2.5, 4], [7, 5], [-1, 6], [Number.NaN, 8], [2, 9]]
    for (const [id, member] of added) lists.add(id, member, 3)
    expect([lists.of(0), lists.of(1), lists.of(2), lists.of(7), lists.of(2.5), lists.of(-1), lists.of(Number.NaN), lists.of(3), lists.of(1e12)]).toEqual([[0, 3], [], [2, 9], [1, 5], [4], [6], [8], [], []])
  })

  it('keeps the list an id was given first when the record later has an item at that place', () => {
    const lists = new ListsById()
    lists.add(4, 0, 2)
    lists.add(4, 1, 9)
    lists.add(5, 2, 9)
    expect([lists.of(4), lists.of(5)]).toEqual([[0, 1], [2]])
  })
})

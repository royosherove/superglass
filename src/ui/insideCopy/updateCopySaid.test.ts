import { describe, expect, it } from 'vitest'
import { alsoLost, bothRow, broughtSaid, copyLine, firstNames, goesToo, nothingNew, staysHere } from './updateCopySaid'

const none = { shapes: 0, connectors: 0, others: 0 }
const some = { shapes: 2, connectors: 1, others: 0 }

describe('what is said of a copy', () => {
  it('names the original and what was changed here', () => {
    expect(copyLine('Bakery', false, none)).toBe('A copy of “Bakery”.')
    expect(copyLine('Bakery', false, some)).toBe('A copy of “Bakery”. 2 shapes and 1 connector changed here.')
    expect(copyLine('Bakery', true, undefined)).toBe('Part of a copy of “Bakery”.')
  })

  it('says what stays and what the choice of the original loses', () => {
    expect([staysHere(none), staysHere(some)]).toEqual(['Places and colours given here stay.', 'Changed here alone, and stays: 2 shapes and 1 connector. Places and colours given here stay.'])
    expect([alsoLost(none), alsoLost(some)]).toEqual([undefined, 'This also undoes what was changed here alone: 2 shapes and 1 connector.'])
    expect([nothingNew('Bakery', none), nothingNew('Bakery', some)]).toEqual(['The copy is as “Bakery” is now.', 'Nothing in “Bakery” is new. Changed here, and stays: 2 shapes and 1 connector.'])
  })

  it('names what was drawn here and goes with a shape of the original', () => {
    const along = [{ sort: 'connector', name: 'asks' }, { sort: 'connector', name: '' }, { sort: 'loop', name: 'again' }] as const
    expect([goesToo([], []), goesToo(along.slice(1, 2), []), goesToo(along, [{ name: 'Cellar', shapes: 5 }]), goesToo(along.slice(0, 1), [], true)]).toEqual([
      undefined,
      'Drawn or changed here, and goes too: 1 connector.',
      'Drawn or changed here, and goes too: 1 diagram with 5 shapes, 2 connectors, 1 loop (Cellar, asks, again).',
      'Drawn or changed here, and gone too: 1 connector (asks).',
    ])
  })

  it('shows the first five names and how many more there are', () => {
    expect([firstNames([]), firstNames(['Oven', '']), firstNames(['a', 'b', 'c', 'd', 'e', 'f', 'g'])]).toEqual(['', 'Oven', 'a, b, c, d, e and 2 more'])
  })

  it('names a thing that was changed in both by what it is where it is no shape', () => {
    expect(bothRow({ why: 'both', sort: 'shape', name: 'Oven' }, 'Bakery')).toBe('“Oven”: changed in both')
    expect(bothRow({ why: 'goneThere', sort: 'connector', name: 'bread' }, 'Bakery')).toBe('Connector “bread”: changed here, gone from “Bakery”')
    expect(bothRow({ why: 'goneHere', sort: 'layer', name: '' }, 'Bakery')).toBe('Layer: taken out here, changed in “Bakery”')
  })
})

describe('what is said after an update', () => {
  const plain = { original: 'Bakery', came: none, went: none, taken: none, onAnother: [], undo: '⌘Z' }

  it('counts what came, went and changed, and names a new shape that lies on another', () => {
    expect(broughtSaid({ ...plain, came: some, went: { ...none, shapes: 1 }, onAnother: [['Till', 'Kitchen']], filesLeft: 1, picturesLeft: 1 })).toBe(
      'Brought the copy of “Bakery” up to date: 2 shapes and 1 connector new, 1 shape gone. “Till” is new and lies on “Kitchen”: move one of them. 2 files and pictures did not come along: the drawing has no room for more. ⌘Z brings it back as it was.',
    )
  })

  it('says so where all of it stays as it is here', () => {
    expect(broughtSaid(plain)).toBe('The copy of “Bakery” stays as it is here. ⌘Z brings it back as it was.')
  })
})

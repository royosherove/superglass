import { describe, expect, it } from 'vitest'
import { backWords, barredLabel, foldWords, moreWords, outsideAllLabel, outsideHead, outsideLabel, outsideSmall, outsideWords, sideHead, tileLabel, whereWords } from './words'

const NOBODY_OUTSIDE = { in: [], out: [] }

describe('what stands over a side of the map', () => {
  it('counts its neighbours', () => {
    expect(sideHead('in', 4, null)).toBe('Comes in · 4')
    expect(sideHead('out', 7, null)).toBe('Goes out · 7')
  })

  it('says that there is none', () => {
    expect(sideHead('in', 0, null)).toBe('Nothing comes in')
    expect(sideHead('out', 0, null)).toBe('Nothing goes out')
  })

  it('says that there is none within the diagram inside a shape, by that diagram’s name', () => {
    expect(sideHead('in', 0, 'Inside CI')).toBe('Nothing comes in within “Inside CI”')
    expect(sideHead('out', 0, 'Inside CI')).toBe('Nothing goes out within “Inside CI”')
  })

  it('counts the neighbours within a diagram inside as anywhere', () => {
    expect(sideHead('in', 2, 'Inside CI')).toBe('Comes in · 2')
  })
})

describe('the tile of a shape outside the open diagram', () => {
  it('stands under a line that says its side and counts the shapes outside', () => {
    expect(outsideHead('in', 1)).toBe('From outside · 1')
    expect(outsideHead('out', 3)).toBe('To outside · 3')
  })

  it('calls that line, where it is a button, by how many shapes it lists and what a press does', () => {
    expect(outsideAllLabel('in', 3)).toBe('3 shapes outside lead here. Show them all.')
    expect(outsideAllLabel('out', 2)).toBe('This leads to 2 shapes outside. Show them all.')
  })

  it('begins its small line with “outside”: then what its connector says, else the diagram it stands in', () => {
    expect(outsideSmall('failed', 'AI software factory', true)).toBe('outside · failed')
    expect(outsideSmall('', 'AI software factory', true)).toBe('outside, in “AI software factory”')
  })

  it('ends its small line “not shown” where its layer is hidden in the diagram above', () => {
    expect(outsideSmall('', 'Top', false)).toBe('outside, in “Top” · not shown')
    expect(outsideSmall('2 connectors', 'Top', false)).toBe('outside · 2 connectors · not shown')
  })

  it('is called by its name, that it is outside and where, and that a press leaves for it; no going is promised where none goes', () => {
    expect(outsideLabel('Source control', 'AI software factory', true)).toBe('Source control, outside this diagram, in “AI software factory”. Leave and go to it.')
    expect(outsideLabel('Source control', 'AI software factory', false)).toBe('Source control, outside this diagram, in “AI software factory”.')
  })
})

describe('the shapes outside the open diagram, in the one line the map folds to', () => {
  it('are named in one line for their side', () => {
    expect(outsideWords('in', ['Source control'])).toBe('From outside: Source control')
    expect(outsideWords('out', ['Deploy', 'Monitor'])).toBe('To outside: Deploy and Monitor')
  })

  it('are three names and how many more where they are many', () => {
    expect(outsideWords('in', ['A', 'B', 'C', 'D', 'E'])).toBe('From outside: A, B, C and 2 more')
  })
})

describe('the row for the neighbours that have no row of their own', () => {
  it('says how many they are', () => {
    expect(moreWords(4, 0)).toBe('and 4 more')
  })

  it('says how many of them are not shown', () => {
    expect(moreWords(4, 3)).toBe('and 4 more · 3 not shown')
  })
})

describe('the one line the map folds to', () => {
  it('counts each side', () => {
    expect(foldWords({ in: 4, out: 7 }, NOBODY_OUTSIDE, 0)).toBe('4 come in · 7 go out')
  })

  it('says one as one, and how many are not shown', () => {
    expect(foldWords({ in: 1, out: 7 }, NOBODY_OUTSIDE, 4)).toBe('1 comes in · 7 go out · 4 not shown')
    expect(foldWords({ in: 2, out: 1 }, NOBODY_OUTSIDE, 0)).toBe('2 come in · 1 goes out')
  })

  it('leaves out a side that has no neighbour', () => {
    expect(foldWords({ in: 0, out: 3 }, NOBODY_OUTSIDE, 0)).toBe('3 go out')
  })

  it('names what leads to a side from outside where that side has no neighbour, and never beside its count', () => {
    expect(foldWords({ in: 0, out: 2 }, { in: ['Source control'], out: ['Deploy'] }, 0)).toBe('From outside: Source control · 2 go out')
  })
})

describe('what a tile is called', () => {
  it('says the neighbour, what its line says and its layer, and that a press goes to it', () => {
    expect(tileLabel('Reviewer', ['gave up'], 'People', true)).toBe('Reviewer, gave up, on the layer “People”. Go to it.')
  })

  it('says the name alone for a plain hand-off on the shape’s own layer', () => {
    expect(tileLabel('Pull request', [], null, true)).toBe('Pull request. Go to it.')
  })

  it('says each thing its line says', () => {
    expect(tileLabel('Conversation', ['calls', 'posts'], null, true)).toBe('Conversation, calls, posts. Go to it.')
  })

  it('promises no press where the tile is none', () => {
    expect(tileLabel('Reviewer', ['gave up'], 'People', false)).toBe('Reviewer, gave up, on the layer “People”.')
  })

  it('says where a neighbour is that cannot be taken in hand, in the words of “Select a shape by its name…”', () => {
    expect(barredLabel('hidden', 'Post to conversation', 'Models and tools', false)).toBe('Post to conversation is on the hidden layer “Models and tools”.')
    expect(barredLabel('away', 'Reviewer', 'People', false)).toBe('Reviewer is not showing now.')
  })

  it('says what a press does where such a tile is pressed: one that is not shown is shown first, one that cannot be worked on is looked at', () => {
    expect(barredLabel('hidden', 'Post to conversation', 'Models and tools', true)).toBe('Post to conversation is on the hidden layer “Models and tools”. Show its layer and go to it.')
    expect(barredLabel('away', 'Reviewer', 'People', true)).toBe('Reviewer is not showing now. Show it and go to it.')
    expect(barredLabel('locked', 'Reviewer', 'People', true)).toBe('Reviewer is on the locked layer “People”. Look at it.')
  })

  it('names the way back after the shape that was left', () => {
    expect(backWords('New ticket')).toBe('Back to New ticket')
  })
})

describe('where a neighbour is that cannot be taken in hand, on its tile’s small line', () => {
  it('is its layer’s name beside the crossed eye or the lock, for a hidden or a locked layer', () => {
    expect(whereWords('hidden', 'Models and tools')).toEqual({ icon: 'hidden', words: 'Models and tools' })
    expect(whereWords('locked', 'Computers')).toEqual({ icon: 'locked', words: 'Computers' })
  })

  it('is the row of “Select a shape by its name…” for every other reason, and for a layer with no name', () => {
    expect(whereWords('dimmed', 'People')).toEqual({ icon: null, words: 'On a dimmed layer' })
    expect(whereWords('faded', 'People')).toEqual({ icon: null, words: 'On a layer the zoom has faded' })
    expect(whereWords('away', 'People')).toEqual({ icon: null, words: 'Not showing now' })
    expect(whereWords('hidden', '')).toEqual({ icon: null, words: 'On a hidden layer' })
  })
})

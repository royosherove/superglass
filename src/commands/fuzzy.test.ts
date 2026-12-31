import { describe, expect, it } from 'vitest'
import { matchQuery, matchWord, SCORE_EXACT, typedAsOneAt } from './fuzzy'

function score(word: string, text: string): number {
  return matchWord(word, text)?.score ?? -1
}

/** The texts ordered best match first; texts that do not match are left out. */
function rank(word: string, texts: string[]): string[] {
  return texts
    .map((text) => ({ text, score: score(word, text) }))
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.text)
}

describe('matchWord', () => {
  it('matches letters in order, whatever their case', () => {
    expect(matchWord('ztf', 'Zoom to fit')).not.toBeNull()
    expect(matchWord('ZOOM', 'Zoom to fit')).not.toBeNull()
    expect(matchWord('fz', 'Zoom to fit')).toBeNull()
    expect(matchWord('zoomx', 'Zoom')).toBeNull()
  })

  it('gives the whole text the top score', () => {
    expect(score('undo', 'Undo')).toBe(SCORE_EXACT)
    expect(score('undo', 'Undo')).toBeGreaterThan(score('undo', 'Undo all'))
  })

  it('reports which characters matched', () => {
    expect(matchWord('diam', 'Diamond')?.positions).toEqual([0, 1, 2, 3])
    expect(matchWord('red', 'Fill: Red')?.positions).toEqual([6, 7, 8])
    expect(matchWord('ztf', 'Zoom to fit')?.positions).toEqual([0, 5, 8])
  })

  it('ranks a prefix above a later word start, and that above a run inside a word', () => {
    expect(rank('diam', ['Change shape to diamond', 'Diamond', 'Radiameter'])).toEqual([
      'Diamond',
      'Change shape to diamond',
      'Radiameter',
    ])
  })

  it('ranks a whole word above the start of a longer one', () => {
    expect(rank('red', ['Redo', 'Fill: Red'])).toEqual(['Fill: Red', 'Redo'])
    // …but while the word is still being typed, the name that starts with it leads.
    expect(rank('re', ['Fill: Red', 'Redo'])).toEqual(['Redo', 'Fill: Red'])
  })

  it('ranks initials above scattered letters', () => {
    expect(rank('al', ['Scale', 'Align left'])[0]).toBe('Align left')
    expect(score('sa', 'Select all')).toBeGreaterThan(score('sa', 'Rotate straight'))
  })

  it('keeps scattered matches below every other kind', () => {
    const scattered = matchWord('undo', 'Rounded box')
    expect(scattered?.loose).toBe(true)
    expect(scattered!.score).toBeLessThan(score('box', 'Rounded box'))
    expect(scattered!.score).toBeLessThan(score('ounde', 'Rounded box'))
    expect(matchWord('box', 'Rounded box')?.loose).toBe(false)
    expect(matchWord('ztf', 'Zoom to fit')?.loose).toBe(false)
  })

  it('prefers shorter texts among equally good matches', () => {
    expect(rank('zoom', ['Zoom to selection', 'Zoom in'])).toEqual(['Zoom in', 'Zoom to selection'])
  })

  it('treats punctuation and camelCase as word boundaries', () => {
    expect(matchWord('red', 'Fill: Red')?.loose).toBe(false)
    expect(score('box', 'roundedBox')).toBeGreaterThan(score('box', 'toolboxes'))
    expect(score('3d', '3D view')).toBeGreaterThan(score('3d', 'Model (3D)'))
    expect(matchWord('3d', 'Model (3D)')?.loose).toBe(false)
  })

  it('finds words that are typed as one, from the start of any of them, and marks their letters', () => {
    expect(matchWord('flourmill', 'Flour mill')).toMatchObject({ positions: [0, 1, 2, 3, 4, 6, 7, 8, 9], loose: false, midWord: false })
    expect(matchWord('flourm', 'Old flour mill')).toMatchObject({ positions: [4, 5, 6, 7, 8, 10], loose: false, midWord: false })
    // A hyphen, a slash and a dot stand between words as a blank does, alone or with blanks beside them.
    for (const title of ['Flour-mill', 'Flour/mill', 'Flour.mill', 'Flour / mill', 'Flour - mill']) expect(matchWord('flourmill', title)?.loose, title).toBe(false)
    expect(matchWord('breadandbutter', 'Bread and butter')?.loose).toBe(false)
  })

  it('takes letters for words typed as one only from the start of a word, with no letter left out, and from five letters on', () => {
    expect(matchWord('lourmill', 'Flour mill')?.loose).toBe(true)
    expect(matchWord('flourill', 'Flour mill')?.loose).toBe(true)
    expect(matchWord('flourmill', 'Flour: mill')?.loose).toBe(true)
    expect(matchWord('amill', 'A mill')?.loose).toBe(false)
    expect(matchWord('amil', 'A mill')?.loose).toBe(true)
  })

  it('ranks words typed as one below the start of a later word, and above initials and letters inside a word', () => {
    expect(rank('teapot', ['Tea pot', 'Large teapots'])).toEqual(['Large teapots', 'Tea pot'])
    expect(rank('teapo', ['Tall elm and pine oak', 'Steapots', 'Tea pot'])).toEqual(['Tea pot', 'Tall elm and pine oak', 'Steapots'])
  })

  it('says where the words begin that are typed as one', () => {
    expect(typedAsOneAt('flourm', 'Flour mill')).toBe(0)
    expect(typedAsOneAt('FlourMill', 'Old flour mill')).toBe(4)
    // One word, or a part of one, is no two words typed as one.
    expect(typedAsOneAt('flour', 'Flour mill')).toBe(-1)
    expect(typedAsOneAt('flourbag', 'Flour mill')).toBe(-1)
  })

  it('matches an empty word everywhere, with nothing to highlight', () => {
    expect(matchWord('', 'Anything')).toEqual({ score: 0, positions: [], loose: false, midWord: false })
  })

  it('takes the plain apostrophe and the typographic one for the same character', () => {
    // Titles are written with ’ and a keyboard types ': either way the word is found, at the same letters.
    const typed = matchWord("view's", 'Show this view’s panel')
    expect(typed).toMatchObject({ positions: [10, 11, 12, 13, 14, 15], loose: false })
    expect(matchWord('view’s', 'Show this view’s panel')).toEqual(typed)
    expect(matchWord('view’s', "Show this view's panel")).toEqual(typed)
    expect(matchWord('‘quoted’', "A 'quoted' word")?.positions).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    // Typed out whole it is the whole text, whichever apostrophe each has.
    expect(score("step's", 'Step’s')).toBe(SCORE_EXACT)
  })
})

describe('matchQuery', () => {
  const fields = (title: string, keywords = '', group = '') => [
    { text: title, weight: 1 },
    { text: keywords, weight: 0.6 },
    { text: group, weight: 0.5 },
  ]

  it('needs every word to match somewhere', () => {
    expect(matchQuery('layer add', fields('Add layer above'))).not.toBeNull()
    expect(matchQuery('layer zebra', fields('Add layer above'))).toBeNull()
  })

  it('lets each word match in a different field', () => {
    const match = matchQuery('view top', fields('Top view'))
    expect(match).not.toBeNull()
    expect(matchQuery('hide grid', fields('Show grid', 'lines hide toggle'))).not.toBeNull()
    expect(matchQuery('insert dia', fields('Diamond', '', 'Insert'))).not.toBeNull()
  })

  it('scores a title match above the same match in the keywords', () => {
    const inTitle = matchQuery('database', fields('Database'))!
    const inKeywords = matchQuery('database', fields('Cylinder', 'a database or other store'))!
    expect(inTitle.score).toBeGreaterThan(inKeywords.score)
    expect(inKeywords.positions).toEqual([])
  })

  it('highlights only what matched in the title', () => {
    expect(matchQuery('layer add', fields('Add layer above'))?.positions).toEqual([0, 1, 2, 4, 5, 6, 7, 8])
  })

  it('rewards words that appear together as typed', () => {
    const together = matchQuery('add layer', fields('Add layer above'))!
    const apart = matchQuery('add above', fields('Add layer above'))!
    expect(together.score).toBeGreaterThan(apart.score)
  })

  it('finds words typed together with the keyboard’s apostrophe in a title written with the typographic one', () => {
    const fields = [{ text: 'Write this step’s caption', weight: 1 }]
    const typed = matchQuery("step's caption", fields)
    expect(typed).not.toBeNull()
    // The words stand together in the title as typed: the same bonus as with the title's own apostrophe.
    expect(typed!.score).toBe(matchQuery('step’s caption', fields)!.score)
    expect(typed!.score).toBeGreaterThan(matchQuery('caption step', fields)!.score)
  })

  it('says for each typed word whether it is, or begins, a word of its field, is words of it typed as one, and stands there whole', () => {
    const how = (query: string, title: string) => matchQuery(query, fields(title))?.words
    expect(how('flour mi', 'Flour mill')).toEqual([{ field: 0, whole: true, begins: true }, { field: 0, whole: false, begins: true }])
    expect(how('flourm ill', 'Flour mill')).toEqual([{ field: 0, whole: false, begins: false, asOne: true }, { field: 0, whole: false, begins: false }])
    expect(how('flourmill', 'Flour mill')).toEqual([{ field: 0, whole: true, begins: false, asOne: true }])
    expect(how('flll', 'Flour mill')).toEqual([{ field: 0, whole: false, begins: false }])
  })

  it('is loose when any word only matched as scattered letters', () => {
    expect(matchQuery('undo', fields('Rounded box'))?.loose).toBe(true)
    expect(matchQuery('box', fields('Rounded box'))?.loose).toBe(false)
    // A solid keyword match beats a scattered title match, so the word is not loose.
    expect(matchQuery('hide', fields('Show the wide', 'hide'))?.loose).toBe(false)
  })

  it('finds words typed as one in a title, and not in a field of keywords or of another name', () => {
    expect(matchQuery('flourmill', fields('Flour mill'))?.loose).toBe(false)
    expect(matchQuery('flourmill', [{ text: 'Bakery', weight: 1 }, { text: 'flour mill', weight: 0.6, wordStartsOnly: true }])).toBeNull()
    expect(matchQuery('flourmill', [{ text: 'Bakery', weight: 1 }, { text: 'flour mill', weight: 1, wholeOnly: true }])).toBeNull()
    // A field that has the word itself is what counts, though the title says it as one.
    expect(matchQuery('flourmill', [{ text: 'Flour mill', weight: 1 }, { text: 'a flourmill', weight: 0.6, wordStartsOnly: true }])?.words).toEqual([{ field: 1, whole: true, begins: true }])
    // Beside another word each is found its own way.
    expect(matchQuery('old flourmill', fields('Old flour mill'))?.positions).toEqual([0, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13])
  })

  it('can require a field to match from the start of a word', () => {
    const strict = (title: string, keywords: string) => [
      { text: title, weight: 1 },
      { text: keywords, weight: 0.6, wordStartsOnly: true },
    ]
    // "red" hides inside "hundred": a coincidence in keywords, so it does not count there…
    expect(matchQuery('red', strict('Zoom to 100%', 'one hundred percent'))).toBeNull()
    expect(matchQuery('hun', strict('Zoom to 100%', 'one hundred percent'))).not.toBeNull()
    // …while the title may still match in the middle of a word.
    expect(matchQuery('amon', strict('Diamond', ''))).not.toBeNull()
    expect(matchWord('amon', 'Diamond')?.midWord).toBe(true)
    expect(matchWord('diam', 'Diamond')?.midWord).toBe(false)
  })

  it('can require a field to be typed out whole', () => {
    const named = (title: string, name: string) => [
      { text: title, weight: 1 },
      { text: name, weight: 1, wholeOnly: true },
    ]
    // The other name, typed out, counts as the name itself would…
    expect(matchQuery('agent', named('Chat with an agent', 'Agent'))?.score).toBe(1000)
    expect(matchQuery('AGENT', named('Talk it over', 'Agent'))?.score).toBe(1000)
    // …and is nothing until then: the title alone decides while it is being typed, and for longer words.
    expect(matchQuery('agen', named('Talk it over', 'Agent'))).toBeNull()
    expect(matchQuery('agents', named('Talk it over', 'Agent'))).toBeNull()
    expect(matchQuery('agen', named('Chat with an agent', 'Agent'))?.score).toBe(matchQuery('agen', [{ text: 'Chat with an agent', weight: 1 }])?.score)
    // Each word of a query still finds its own field.
    expect(matchQuery('stop agent', named('Stop it', 'Agent'))).not.toBeNull()
    expect(matchQuery('loop agent', named('Stop it', 'Agent'))).toBeNull()
  })

  it('does not read the first letters of a description as initials', () => {
    const strict = (title: string, description: string) => [
      { text: title, weight: 1 },
      { text: description, weight: 0.6, wordStartsOnly: true },
    ]
    // c-t-r-l start four words of this sentence, in order: a coincidence, not a mention of the Ctrl key.
    expect(matchQuery('ctrl', strict('Drag a handle', 'Corners resize it, the knob rotates it, the arrow lifts it'))).toBeNull()
    expect(matchQuery('ctrl', strict('Drag a handle', 'Hold Ctrl to keep the proportions'))).not.toBeNull()
    // In a name, initials are how people abbreviate it.
    expect(matchQuery('ztf', strict('Zoom to fit', ''))).not.toBeNull()
  })

  it('a field of keywords never counts letters that are scattered', () => {
    const strict = (title: string, keywords: string, name = '') => [
      { text: title, weight: 1 },
      { text: keywords, weight: 0.6, wordStartsOnly: true },
      { text: name, weight: 1, wholeOnly: true },
    ]
    // u-n-d-o stand in "Rounded box" in order, with gaps: a name is found by them, loosely…
    expect(matchQuery('undo', strict('Rounded box', ''))?.loose).toBe(true)
    // …and keywords or another name are not: there only letters side by side count.
    expect(matchQuery('undo', strict('Shape', 'Rounded box'))).toBeNull()
    expect(matchQuery('undo', strict('Shape', '', 'Rounded box'))).toBeNull()
  })

  it('matches everything for an empty query', () => {
    expect(matchQuery('   ', fields('Anything'))).toEqual({ score: 0, positions: [], loose: false, midWord: false })
  })

  describe('filler words (visual-chrome-1: a command typed the way a button words it)', () => {
    const strict = (title: string, keywords = '') => [
      { text: title, weight: 1 },
      { text: keywords, weight: 0.6, wordStartsOnly: true },
    ]

    it('does not rule an item out for a filler word it lacks', () => {
      // The flow bar's words for the command the palette calls "Stop and reset data flow".
      expect(matchQuery('Stop and clear the packets', strict('Stop and reset data flow', 'clear packets rewind halt'))).not.toBeNull()
      // The panel's words for "Use this diagram for…".
      expect(matchQuery('Also use it for', strict('Use this diagram for everything of the same type', 'also apply'))).not.toBeNull()
      // A word that says what is wanted still has to be there.
      expect(matchQuery('Stop and clear the zebras', strict('Stop and reset data flow', 'clear packets rewind halt'))).toBeNull()
    })

    it('does not take the letters of a filler, scattered or inside another word, for the word', () => {
      // "it" is inside "Fit" and inside "with": neither is the word "it", so neither is marked nor scored.
      const match = matchQuery('fit it', strict('Fit the diagram'))!
      expect(match).not.toBeNull()
      expect(match.loose).toBe(false)
      expect(match.positions).toEqual([0, 1, 2])
      expect(matchQuery('use it', strict('Use with care'))!.score).toBe(matchQuery('use it', strict('Use that care'))!.score)
      // Where it stands as a word, it counts.
      expect(matchQuery('use it', strict('Use it well'))!.score).toBeGreaterThan(matchQuery('use it', strict('Use with care'))!.score)
      // Here its letters are only scattered (d-I-agram … T-he): the word is left out, and the match stays solid.
      const scattered = matchQuery('diagram it', strict('Diagram of the day'))!
      expect(scattered).not.toBeNull()
      expect(scattered.loose).toBe(false)
      expect(scattered.positions).toEqual([0, 1, 2, 3, 4, 5, 6])
    })

    it('ranks an item that has the filler above one that lacks it', () => {
      const has = matchQuery('back to top', strict('Back to top'))!
      const lacks = matchQuery('back to top', strict('Back top'))!
      expect(has.score).toBeGreaterThan(lacks.score)
    })

    it('still needs a filler typed on its own, or with nothing but fillers, to match', () => {
      // "the" is how "theme" starts.
      expect(matchQuery('the', strict('Shape theme: Tiles'))).not.toBeNull()
      expect(matchQuery('the', strict('Zoom in'))).toBeNull()
      expect(matchQuery('of the', strict('Zoom in'))).toBeNull()
    })
  })
})

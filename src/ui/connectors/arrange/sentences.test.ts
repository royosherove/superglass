import { describe, expect, it } from 'vitest'
import { keyWord } from '../../../commands/registry'
import { shortNameInMarks } from '../../../commands/shortNameInMarks'
import { NAME_ROOM, NAME_ROOM_ALONE } from '../../phases/words'
import {
  ARRANGE_HINT,
  ARRANGE_ZONES_TOO_DEEP,
  ARRANGE_LAYER_DOWN_TITLE,
  ARRANGE_LAYER_HINT,
  ARRANGE_LAYER_NO_SHAPES,
  ARRANGE_LAYER_NONE_FREE,
  ARRANGE_LAYER_RIGHT_TITLE,
  arrangedFacts,
  arrangedLayerToast,
  arrangedShownToast,
  arrangedToast,
  closeBy,
  inTheWay,
  leftConnectors,
  noRoom,
  pastTheDrawing,
  tooLong,
  tidiedFacts,
  tidiedToast,
} from './sentences'

const NOTHING = { kept: 0, crossings: 0, crossingsBefore: 0, through: 0, freedOnly: 0, left: 0 }

describe('what a tidy says', () => {
  it('first what was done and the way back, with the hand-made routes when there were any', () => {
    expect(tidiedToast(41, 22, 'Ctrl+Z')).toBe('Tidied 41 connectors. Ctrl+Z brings 22 hand-made routes back.')
    expect(tidiedToast(2, 1, 'Ctrl+Z')).toBe('Tidied 2 connectors. Ctrl+Z brings 1 hand-made route back.')
    expect(tidiedToast(12, 0, '⌘Z')).toBe('Tidied 12 connectors. ⌘Z puts them back.')
    expect(tidiedToast(1, 0, 'Ctrl+Z')).toBe('Tidied 1 connector. Ctrl+Z puts it back.')
    expect(tidiedToast(3, 0, undefined)).toBe('Tidied 3 connectors. Undo puts them back.')
  })

  it('then what is so, in two short sentences at the most, and nothing where nothing of it is', () => {
    expect(tidiedFacts(NOTHING)).toBe('')
    expect(tidiedFacts({ ...NOTHING, kept: 11, crossings: 58, crossingsBefore: 82 })).toBe('58 crossings now, 82 before. 11 hand-made routes stayed.')
    expect(tidiedFacts({ ...NOTHING, kept: 1 })).toBe('1 hand-made route stayed.')
    // The crossings are said only when the two numbers differ.
    expect(tidiedFacts({ ...NOTHING, crossings: 7, crossingsBefore: 7 })).toBe('')
    expect(tidiedFacts({ ...NOTHING, crossings: 0, crossingsBefore: 5 })).toBe('No crossings now, 5 before.')
    expect(tidiedFacts({ ...NOTHING, crossings: 1, crossingsBefore: 5 })).toBe('1 crossing now, 5 before.')
    expect(tidiedFacts({ ...NOTHING, crossings: 86, crossingsBefore: 82 })).toBe('86 crossings now, 82 before.')
    expect(tidiedFacts({ ...NOTHING, crossings: 2, crossingsBefore: 0 })).toBe('2 crossings now, none before.')
    expect(tidiedFacts({ ...NOTHING, freedOnly: 2 })).toBe('2 straight or curved ones were only freed of their bend points.')
    expect(tidiedFacts({ ...NOTHING, freedOnly: 1, left: 4 })).toBe('1 straight or curved one was only freed of its bend points. 4 connectors that are not on the stage were left as they were.')
    expect(leftConnectors(1)).toBe('1 connector that is not on the stage was left as it was.')
    // Where more is so than two sentences hold: a connector through a shape first, then the crossings.
    expect(tidiedFacts({ kept: 13, crossings: 59, crossingsBefore: 82, through: 2, freedOnly: 3, left: 4 })).toBe('2 connectors now run through a shape. 59 crossings now, 82 before.')
    expect(tidiedFacts({ kept: 13, crossings: 59, crossingsBefore: 59, through: 1, freedOnly: 3, left: 4 })).toBe('1 connector now runs through a shape. 13 hand-made routes stayed.')
  })
})

describe('what an arrangement says', () => {
  it('first what was arranged, which way, and the way back', () => {
    expect(arrangedToast(51, 8, 'right', 'Ctrl+Z')).toBe('Arranged 51 shapes on 8 layers, left to right. Ctrl+Z puts everything back.')
    expect(arrangedToast(5, 1, 'down', 'Ctrl+Z')).toBe('Arranged 5 shapes, top to bottom. Ctrl+Z puts everything back.')
    expect(arrangedToast(1, 1, 'right', undefined)).toBe('Arranged 1 shape, left to right. Undo puts everything back.')
  })

  it('then what is so, and the two refusals', () => {
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 0 })).toBe('')
    expect(arrangedFacts({ handMade: 35, through: 3, stayed: 0 })).toBe('35 hand-made routes went with the old arrangement. 3 connectors now run through a shape.')
    expect(arrangedFacts({ handMade: 1, through: 0, stayed: 1 })).toBe('1 hand-made route went with the old arrangement. 1 shape that is locked or not on the stage stayed where it was.')
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 2 })).toBe('2 shapes that are locked or not on the stage stayed where they were.')
    // Two sentences at the most: where all three are so, the hand-made routes give way.
    expect(arrangedFacts({ handMade: 35, through: 1, stayed: 2 })).toBe('1 connector now runs through a shape. 2 shapes that are locked or not on the stage stayed where they were.')
    expect(inTheWay(2)).toBe('2 shapes that stay where they are stand in the way. Unlock them, or arrange a selection.')
    expect(inTheWay(1)).toBe('1 shape that stays where it is stands in the way. Unlock it, or arrange a selection.')
    // The way out it names is one that works: "Unlock" only where a lock is what holds them.
    expect(inTheWay(2, 'other')).toBe('2 shapes that stay where they are stand in the way. Arrange a selection instead.')
    expect(inTheWay(1, 'other')).toBe('1 shape that stays where it is stands in the way. Arrange a selection instead.')
    // While "Show only" is on, what is shown is arranged as a selection is.
    expect(arrangedShownToast(4, 'right', 'Ctrl+Z')).toBe('Arranged the 4 shapes that are shown, left to right. Ctrl+Z puts everything back.')
    expect(arrangedShownToast(2, 'down', undefined)).toBe('Arranged the 2 shapes that are shown, top to bottom. Undo puts everything back.')
    expect(noRoom({ shapes: 5, apart: false })).toBe('There is no room here to arrange these 5 shapes. Move them clear of the rest, or make their zone larger, first.')
    // Shapes of different zones: moving them clear of the rest would not help.
    expect(noRoom({ shapes: 5, apart: true }, 'down')).toBe('There is no room to arrange these 5 shapes top to bottom with each kept in its zone. The other direction may have room. Else arrange those of one zone at a time.')
  })

  it('says which two shapes stand close, and the crossings where there are more: two things at the most, the most needed ones', () => {
    const [close, crossings] = [closeBy('“Dough”', '“Oven”', 4), { now: 27, before: 19 }]
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 0, close, crossings })).toBe(`${close} 27 crossings now, 19 before.`)
    expect(arrangedFacts({ handMade: 3, through: 1, stayed: 2, close, crossings })).toBe(`${close} 1 connector now runs through a shape.`)
    expect(arrangedFacts({ handMade: 3, through: 0, stayed: 0, crossings })).toBe('3 hand-made routes went with the old arrangement. 27 crossings now, 19 before.')
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 2, crossings: { now: 19, before: 19 } })).toBe('2 shapes that are locked or not on the stage stayed where they were.')
    const long = shortNameInMarks('A name of a great many letters', NAME_ROOM)
    expect(closeBy(long, long, 23).length).toBeLessThanOrEqual(120)
  })

  it('and where the search for room of a selection ended at its bound of work: what to do, in 120 letters at the most', () => {
    expect(tooLong(5)).toBe('Finding room for these 5 shapes would take too long in this drawing. Arrange fewer of them at a time.')
    expect(tooLong(20_000).length).toBeLessThanOrEqual(120)
  })

  it('and where the zones stand too deep inside one another: two ways out, in 120 letters at the most', () => {
    expect(ARRANGE_ZONES_TOO_DEEP).toBe('These zones stand too deep inside one another to arrange. Take some out of one another, or arrange a selection.')
    expect(ARRANGE_ZONES_TOO_DEEP.length).toBeLessThanOrEqual(120)
  })

  it('and where it would set shapes outside the drawing or make a zone too large: how many and what to do, in 120 letters at the most', () => {
    expect(pastTheDrawing(4, 0, true)).toBe('Arranging would put 4 shapes outside the drawing. Nothing moved. Make the largest shapes smaller.')
    expect(pastTheDrawing(1, 0, false)).toBe('Arranging would put 1 shape outside the drawing. Nothing moved. Move far shapes nearer the middle of the drawing.')
    expect(pastTheDrawing(0, 1, false)).toBe('Arranging would make 1 zone too large. Nothing moved. Make the shapes in it smaller, or take some out.')
    expect(pastTheDrawing(0, 3, true)).toBe('Arranging would make 3 zones too large. Nothing moved. Make the shapes in them smaller, or take some out.')
    // Where both are so, the shapes are said.
    expect(pastTheDrawing(4, 2, true)).toBe(pastTheDrawing(4, 0, true))
    for (const large of [true, false]) for (const [shapes, zones] of [[20_000, 0], [0, 20_000]]) expect(pastTheDrawing(shapes, zones, large).length).toBeLessThanOrEqual(120)
  })

  it('counts every connector that runs through a shape since the press, in the sentence it had', () => {
    expect(arrangedFacts({ handMade: 13, through: 6, stayed: 0 })).toBe('13 hand-made routes went with the old arrangement. 6 connectors now run through a shape.')
    expect(arrangedFacts({ handMade: 0, through: 1, stayed: 0 })).toBe('1 connector now runs through a shape.')
  })

  it('says so where the connectors it counts are not on the stage: a person sees none of them, or only some', () => {
    expect(arrangedFacts({ handMade: 0, through: 13, throughOffStage: 13, stayed: 0 })).toBe('13 connectors that are not on the stage now run through a shape.')
    const ranInto = { from: '“Flour”', to: '“Oven”', shape: '“Rack”', tidies: true }
    expect(arrangedFacts({ handMade: 0, through: 1, ranInto, stayed: 0 })).toBe('“Flour” to “Oven” now runs through “Rack”. Tidy with nothing selected to lead it round.')
    expect(arrangedFacts({ handMade: 0, through: 3, ranInto, stayed: 0 })).toBe('“Flour” to “Oven” now runs through “Rack”, and 2 more run through a shape. Tidy with nothing selected to lead them round.')
    expect(arrangedFacts({ handMade: 0, through: 1, ranInto: { ...ranInto, tidies: false }, stayed: 0 })).toBe('“Flour” to “Oven” now runs through “Rack”. Move the shape clear of it.')
    expect(arrangedFacts({ handMade: 0, through: 2, ranInto: { ...ranInto, tidies: false }, stayed: 0 })).toBe('“Flour” to “Oven” now runs through “Rack”, and 1 more runs through a shape.')
    expect(arrangedFacts({ handMade: 0, through: 1, throughOffStage: 1, stayed: 0 })).toBe('1 connector that is not on the stage now runs through a shape.')
    expect(arrangedFacts({ handMade: 0, through: 15, throughOffStage: 13, stayed: 0 })).toBe('15 connectors now run through a shape, 13 of them not on the stage.')
    expect(arrangedFacts({ handMade: 0, through: 2, throughOffStage: 1, stayed: 0 })).toBe('2 connectors now run through a shape, 1 of them not on the stage.')
    expect(arrangedFacts({ handMade: 0, through: 2, throughOffStage: 0, stayed: 0 })).toBe('2 connectors now run through a shape.')
  })

  it('counts the shapes that stayed with their zone, and says why they did', () => {
    // A locked shape in a zone: the zone and the other shape in it stay too.
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 1, held: 2 })).toBe('3 shapes stayed where they were: 1 is locked or not on the stage, and a zone stays whole.')
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 2, held: 9 })).toBe('11 shapes stayed where they were: 2 are locked or not on the stage, and a zone stays whole.')
    expect(arrangedFacts({ handMade: 35, through: 3, stayed: 1, held: 7 })).toBe('3 connectors now run through a shape. 8 shapes stayed where they were: 1 is locked or not on the stage, and a zone stays whole.')
    // With no zone in it the sentence is the one it was.
    expect(arrangedFacts({ handMade: 0, through: 0, stayed: 2, held: 0 })).toBe('2 shapes that are locked or not on the stage stayed where they were.')
  })
})

describe('what the arrangement of one layer says', () => {
  it('first the count, the layer by its name, the direction and the way back', () => {
    expect(arrangedLayerToast(5, 'Services', 'right', 'Ctrl+Z')).toBe('Arranged 5 shapes on Services, left to right. Ctrl+Z puts everything back.')
    expect(arrangedLayerToast(1, 'Services', 'down', '⌘Z')).toBe('Arranged 1 shape on Services, top to bottom. ⌘Z puts everything back.')
    expect(arrangedLayerToast(3, 'Data', 'down', undefined)).toBe('Arranged 3 shapes on Data, top to bottom. Undo puts everything back.')
  })

  it('a layer with no name reads "this layer"', () => {
    expect(arrangedLayerToast(2, '', 'right', 'Ctrl+Z')).toBe('Arranged 2 shapes on this layer, left to right. Ctrl+Z puts everything back.')
  })

  it('while "Show only" is on it says that the shapes which are shown were arranged', () => {
    expect(arrangedLayerToast(4, 'Services', 'right', 'Ctrl+Z', true)).toBe('Arranged the 4 shapes shown on Services, left to right. Ctrl+Z puts everything back.')
    expect(arrangedLayerToast(2, '', 'down', 'Ctrl+Z', true)).toBe('Arranged the 2 shapes shown on this layer, top to bottom. Ctrl+Z puts everything back.')
  })

  it('has room in the status line with the longest name, a count of three figures and the key written out', () => {
    const name = 'N'.repeat(NAME_ROOM_ALONE)
    const undo = `${keyWord('Ctrl')}+Z`
    for (const shownOnly of [false, true]) expect(arrangedLayerToast(999, name, 'down', undo, shownOnly).length).toBeLessThanOrEqual(120)
  })

  it('the titles, the reasons and the hints say "layer", "shape" and "arrange", and nothing of how it is done', () => {
    expect([ARRANGE_LAYER_RIGHT_TITLE, ARRANGE_LAYER_DOWN_TITLE]).toEqual(['Arrange this layer left to right', 'Arrange this layer top to bottom'])
    expect([ARRANGE_LAYER_NO_SHAPES, ARRANGE_LAYER_NONE_FREE]).toEqual(['This layer has no shapes yet', 'Every shape of this layer is hidden, locked or dimmed'])
    expect(ARRANGE_LAYER_HINT).toBe('Only the shapes of this layer move. One undo step.')
    expect(ARRANGE_HINT).toBe('Every shape moves, or the selected ones with their lines.')
    for (const said of [ARRANGE_LAYER_RIGHT_TITLE, ARRANGE_LAYER_DOWN_TITLE, ARRANGE_LAYER_NO_SHAPES, ARRANGE_LAYER_NONE_FREE, ARRANGE_LAYER_HINT, ARRANGE_HINT, arrangedLayerToast(2, 'Services', 'right', 'Ctrl+Z')]) {
      expect(said).not.toMatch(/layout|strategy|scope|flow/i)
    }
  })
})

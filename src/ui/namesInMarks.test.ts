import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { expectNameSaidSafely } from '../testing/namesSaid'
import { notOpened, ofAnother, ofEarlierOne, ofOneGone, openAndGoOn } from './agent/history/words'
import { nameShown } from './agentSign/elsewhere'
import { atWorkIn, nameAlone, openNamed } from './agentSign/words'
import { logoSaid, standsSaid } from './brandMake/brandSayings'
import { outOfReach } from './connectTo/outOfReach'
import { leftWords } from './inside/words'
import { noneCalled } from './insideCopy/putCopySaid'
import { deletedLayerMessage, mergedDownMessage, mergedMessage, movedSelectionMessage, splitMessage } from './layers/layerMath'
import { presentTip } from './modes/words'
import { keptAlready, noRoomToKeep, tooLargeToKeep } from './myShapes/kept'
import { outsideLabel, outsideSmall, sideHead, tileLabel } from './neighbours/words'
import { refusedSays } from './patterns/words'
import { movedInEveryPhaseSays } from './phases/words'
import { saysBudget } from './putIn/words'
import { nowOn } from './voice/words'
import { lostWaysToast, noMatch, wrappedToast } from './wrap/words'

/** What a source sets between the curly marks by itself: the words up to the brace that ends them. */
const SET_BY_HAND = /“\$?\{([^{}]*)\}/g
/** The app's own words: a constant, the title of a command or a tutorial, a row, a button or a page of the app. */
const OF_THE_APP = /^(?:[A-Z][A-Z0-9_]*(?:\.\w+|\[\w+\])*|(?:(?:command|word|door|list|getCommand\(\w+\)\?)\.)?title|row(?:\.\w+)*|pressed\.suitingRow|control|restart|saveView|turnsBack|phrase|folder)$/
/** What a person just typed into a search or said aloud, shown back to them; and an id, which is of plain letters. */
const TYPED_OR_ID = /^(?:(?:query|typed)\.trim\(\)|(?:line\.|state\.)?words|id)$/
/** Two files whose one `name` is no name as it was given: the title of a command, and a diagram's name as `nameShown` made it ready. */
const HELD_BEFORE = ['src/ui/stageRoom/noRoomWords.ts: name', 'src/ui/agentSign/words.ts: name']

describe('a name between the curly marks of the app', () => {
  it('is set there by a sayer that keeps it inside them, in every source of the interface', () => {
    const byHand = sourcesOf('src/ui').flatMap((file) => {
      const found = [...readFileSync(file, 'utf8').matchAll(SET_BY_HAND)].map((match) => match[1])
      return found.filter((said) => !said.startsWith('insideCurlyMarks(') && !OF_THE_APP.test(said) && !TYPED_OR_ID.test(said)).map((said) => `${file}: ${said}`)
    })
    expect(byHand.filter((one) => !HELD_BEFORE.includes(one)), 'say the name through nameInMarksWhole of src/api/labelSaid.ts').toEqual([])
  })

  const says: Record<string, (name: string) => string> = {
    'a chat of another diagram': ofAnother,
    'a chat of a diagram that is gone': ofOneGone,
    'a chat of an earlier diagram': ofEarlierOne,
    'the way to go on with a chat': openAndGoOn,
    'a diagram that could not be opened': notOpened,
    'the picture that is a logo': logoSaid,
    'a brand that stands': (name) => standsSaid(name, { id: 'bakery', named: 1 }),
    'one of two brands': (name) => standsSaid(name, { id: 'bakery', named: 2 }),
    'a picture that is lost': (name) => standsSaid('Bakery', { id: 'bakery', named: 1, lost: [name] }),
    'a hidden layer': (name) => outOfReach('hidden', 'Oven', name).why,
    'a faded layer': (name) => outOfReach('faded', 'Oven', name).why,
    'the diagram that was left': (name) => leftWords(name, 'Oven', 'Bakery', 'Back', true),
    'the diagram above': (name) => leftWords('Dough', 'Oven', name, 'Back', true),
    'a diagram that is not found': noneCalled,
    'the layer that others merged into': (name) => mergedMessage(2, name, undefined),
    'a layer that merged down': (name) => mergedDownMessage(name, 'Shop', undefined),
    'the layer below it': (name) => mergedDownMessage('Shop', name, undefined),
    'a layer made by a split': (name) => splitMessage(1, name, { name: 'Shop' }, 0, undefined),
    'the layer that was split': (name) => splitMessage(1, 'Shop', { name }, 0, undefined),
    'a layer that was deleted': (name) => deletedLayerMessage(name, 0, undefined),
    'the layer that shapes moved to': (name) => movedSelectionMessage(1, name),
    'the story to present': presentTip,
    'a shape that is kept already': keptAlready,
    'a shape that is too large to keep': tooLargeToKeep,
    'a shape with no room left': noRoomToKeep,
    'the diagram of a side': (name) => sideHead('in', 0, name),
    'the diagram of a small tile': (name) => outsideSmall('', name, true),
    'the diagram of a tile': (name) => outsideLabel('Oven', name, true),
    'the layer of a tile': (name) => tileLabel('Oven', [], name, true),
    'a reference that is refused': (name) => refusedSays(name, 'It is not read.'),
    'a shape that moved in every phase': (name) => movedInEveryPhaseSays(name, 1),
    'the holder of a budget': (name) => saysBudget({ holder: name, onlyIn: null }),
    'the zone of a budget': (name) => saysBudget({ holder: 'Oven', onlyIn: name }),
    'the diagram of a new chat': nowOn,
    'a shape that is not found': noMatch,
    'the shape that others were wrapped in': (name) => wrappedToast(2, name, 0, undefined, undefined),
    'the shape whose ways were lost': (name) => lostWaysToast([{ connector: 'a', end: 'source', shape: 'b', name }], undefined),
  }
  it.each(Object.entries(says))('%s: the name stays inside its marks, and a plain one is said to the letter', (_, sentence) => {
    expectNameSaidSafely(sentence, { whole: true })
  })

  it.each([nameAlone, atWorkIn, openNamed])('the sign of an agent, by $name: so does the name as the sign shows it', (sentence) => {
    expectNameSaidSafely((name) => sentence(nameShown(name) ?? ''))
  })
})

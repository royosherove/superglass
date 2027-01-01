import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newTeam } from '../factory/teams/words'
import { sayBeside, sayElsewhere } from '../factory/traces/words'
import { layerTakesNone, typeItsName } from '../factory/words/leanLines'
import { noWayIn } from '../model/block'
import { createLayer } from '../model/defaults'
import { layerMoveRefusal } from '../model/layerMove'
import { planLayerSplit } from '../model/layerSplit'
import { leftEmptySentence } from '../model/layersLeft'
import { noSuchPhase } from '../model/phases'
import type { Layer } from '../model/types'
import { quoteName } from '../scene/overlay/diagramPlace'
import { removedThoughRead } from '../startEnd/words'
import { sourcesOf } from '../testing/imports'
import { CLOSES, expectNameSaidSafely } from '../testing/namesSaid'
import { actAsText } from '../tutorials/told'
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

/** The folders whose sentences a person reads in the app; the words of src/api, which an agent reads too, are said by `quoted` of src/api/labelSaid.ts. */
const FOLDERS = ['src/ui', 'src/commands', 'src/model', 'src/factory', 'src/tutorials', 'src/embed', 'src/scene', 'src/drop', 'src/startEnd', 'src/visited', 'src/find', 'src/export']
/** What a source sets between two curly marks, up to the mark that closes them or the end of the line; and each value in it. A brace of a pattern, which has its backslash, holds none. */
const BETWEEN_MARKS = /“([^”\n]*)/g
const SET_BY_HAND = /(?<!\\p?)\$?\{([^{}]*)\}/g
/** The app's own words: a constant, the title of a command or a tutorial, a row, a button or a page of the app, and a title or a view that a lesson names by its id. */
const OF_THE_APP =
  /^(?:[A-Z][A-Z0-9_]*(?:\.\w+|\[\w+\])*|(?:(?:command|word|door|list|tutorial|getCommand\(\w+\)\?)\.)?title|(?:title|view):[\w.]+|row(?:\.\w+)*|pressed\.suitingRow|control|restart|saveView|turnsBack|phrase|folder)$/
/** What a person just typed into a search or said aloud, shown back to them; and an id, which is of plain letters. */
const TYPED_OR_ID = /^(?:(?:query|typed)\.trim\(\)|(?:line\.|state\.)?words|id)$/
/** Each value that is right to stand between marks as it comes, by its file, with the reason. */
const LEFT: Record<string, string> = {
  'src/ui/stageRoom/noRoomWords.ts: name': 'the title of a command',
  'src/ui/agentSign/words.ts: name': 'a diagram’s name as `nameShown` made it ready',
  'src/ui/find/ItemRow.tsx: says.explained.said': 'the words of an explanation that were found, cut to their room: no name',
  'src/ui/find/ItemRow.tsx: says.explained.runs': 'where the found letters stand in those words',
  'src/find/words.ts: explained.said': 'the words of an explanation that were found, cut to their room: no name',
  'src/embed/block/blockText.ts: name': 'the name as `nameSaid` of that file made it ready: the script of a block carries no more than it needs',
  'src/commands/defs/slowTurnWords.ts: setsOne': 'the title of a command',
  'src/drop/modelWords.ts: file': 'a name that a model asks for, of printed ASCII letters alone: src/solid/model/answerHeld.ts lets no other through',
  'src/factory/words/leanLines.ts: goTo': 'the title of a dialog',
  'src/factory/words/leanLines.ts: single': 'the title of a command',
  'src/factory/words/leanLines.ts: door': 'the name of a door of the app’s list',
  'src/factory/words/leanLines.ts: part': 'the heading of a part of a dialog',
  'src/factory/words/leanLines.ts: typed': 'what a person just typed, shown back to them',
  'src/startEnd/words.ts: setTitle(which)': 'the title of a command',
  'src/tutorials/told.ts: act.type': 'what a lesson has a person type',
  'src/tutorials/told.ts: ranLast': 'the title of a command',
  'src/tutorials/told.ts: words[button]': 'the words of a button',
  'src/tutorials/told.ts: message.replace(/\\s+/g, \' \').trim()': 'a whole sentence of the app: a name in it is in marks of its own',
}

const LAYER = createLayer('Shop', 0, 'shop')

function refusalOfSplit(layer: Layer): string {
  const plan = planLayerSplit({ layers: [layer], nodes: {} }, layer.id, [])
  return 'refusal' in plan ? plan.refusal : ''
}

describe('a name between the curly marks of the app', () => {
  it('is set there by a sayer that keeps it inside them, in every source that speaks to a person', () => {
    const byHand = FOLDERS.flatMap(sourcesOf).flatMap((file) => {
      const between = [...readFileSync(file, 'utf8').matchAll(BETWEEN_MARKS)].map((match) => match[1])
      const found = between.flatMap((words) => [...words.matchAll(SET_BY_HAND)].map((match) => match[1]))
      return found.filter((said) => !said.startsWith('insideCurlyMarks(') && !OF_THE_APP.test(said) && !TYPED_OR_ID.test(said)).map((said) => `${file}: ${said}`)
    })
    expect(byHand.filter((one) => !(one in LEFT)), 'say the name through nameInMarksWhole of src/api/labelSaid.ts').toEqual([])
    expect(Object.keys(LEFT).filter((one) => !byHand.includes(one)), 'a reason that no source needs any longer').toEqual([])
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
    'a block that only starts work': noWayIn,
    'a layer that cannot be moved': (name) => layerMoveRefusal({ layers: [{ ...LAYER, name, locked: true }], nodes: {} }, LAYER.id) ?? '',
    'a layer that cannot be split': (name) => refusalOfSplit({ ...LAYER, name, locked: true }),
    'a layer that was left empty': (name) => leftEmptySentence({ gone: [{ ...LAYER, name }], locked: [] }),
    'a team that is new': newTeam,
    'the scenario beside a recorded run': (name) => sayBeside(60, name, 60),
    'the scenario of another view': (name) => sayElsewhere({ view: 'Simulate', scenario: name, chord: 'Shift+4' }),
    'the shape that is no longer a start point': (name) => removedThoughRead('start', 1, 1, name),
    'the shape that is no longer an end point': (name) => removedThoughRead('end', 1, 1, name),
    'the shape that a lesson selects': (name) => actAsText({ select: name }),
  }
  it.each(Object.entries(says))('%s: the name stays inside its marks, and a plain one is said to the letter', (_, sentence) => {
    expectNameSaidSafely(sentence, { whole: true })
  })

  it.each([
    ['the layer in hand, in the simple interface', layerTakesNone(`Odd${CLOSES} back`, 'hidden'), `Odd${CLOSES} back is hidden: nothing can land on it. Show it under “Layer: Odd’ back”, at the foot.`],
    ['the name that a shape came with, in the simple interface', typeItsName('Enter', `Odd${CLOSES} back`), 'Type its name. Enter again keeps “Odd’ back”.'],
    ['a phase that is there, and a word that names none', noSuchPhase({ phases: [{ id: 'opening', name: `Odd${CLOSES}  back` }] }, `Even${CLOSES}`), 'No phase “Even’”. The phases are “Odd’  back”.'],
  ])('%s: a mark that would close the place is said as the single one', (_, said, line) => {
    expect(said).toBe(line)
  })

  it('the diagram that the stage goes back to: the name stays inside its marks, in the room of a menu and of a hint', () => {
    expectNameSaidSafely((name) => quoteName(name, 40))
    expect(quoteName(`Odd${CLOSES} back`)).toBe('“Odd’ back”')
    expect(quoteName('x'.repeat(41), 40)).toBe(`“${'x'.repeat(39)}…”`)
  })

  it.each([nameAlone, atWorkIn, openNamed])('the sign of an agent, by $name: so does the name as the sign shows it', (sentence) => {
    expectNameSaidSafely((name) => sentence(nameShown(name) ?? ''))
  })
})

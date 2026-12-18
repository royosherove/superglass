import { readSankeys, SANKEY_USUAL } from '../../model/sankey'
import { SANKEY_STYLES, SANKEY_THEMES, sankeyStyleDrawn, sankeyThemeDrawn } from '../../model/sankeyStyle'
import type { SankeyStyleWord, SankeyThemeWord } from '../../model/sankeyStyle'
import type { Sankey } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { SankeyLook } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentDoc, keyHint, toast } from '../context'
import type { CommandDef } from '../meta'
import { COLOUR_NAMES, COLOURS_KEYWORDS, coloursReplaced, coloursTitle, NO_SANKEY_PICKED, STEPS_HINT, STEPS_KEYWORDS, STEPS_TITLE, STYLE_KEYWORDS, STYLE_NAMES, styleTitle } from './sankeyWords'

/**
 * What a person changes of the Sankeys they picked, from the menu of a bar or of a band and from the list of
 * commands: the style, the colours, and whether the columns step down in the 3D view. A pick changes every
 * picked Sankey whole, in one undo step; a tick stands only where all of them agree.
 */

/** The Sankeys that the picked shapes are bars of and the picked connectors are bands of, each once, in the order made. */
export function pickedSankeys(): Sankey[] {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length + edgeIds.length === 0) return []
  const doc = currentDoc()
  const { sankeys, sankeyOfBar, sankeyOf, isBand } = readSankeys(doc)
  const found = new Set<Sankey | undefined>(nodeIds.map(sankeyOfBar))
  for (const id of edgeIds) {
    const edge = doc.edges[id]
    if (edge && isBand(edge)) found.add(sankeyOf(edge.sankey))
  }
  return sankeys.filter((sankey) => found.has(sankey))
}

const whyNot = (): string | undefined => (pickedSankeys().length > 0 ? undefined : NO_SANKEY_PICKED)

/** What every command of a Sankey shares: it answers while a bar or a band is picked, and says so while none is. */
const OF_PICKED = { group: 'Style', enabled: () => whyNot() === undefined, meta: { unavailable: whyNot } } as const

/** Gives a look to these Sankeys in one step, and answers how many colours of a person's own it replaced. */
function give(sankeys: readonly Sankey[], look: SankeyLook): number {
  return useDoc.getState().setSankeyLook(sankeys.map((sankey) => sankey.id), look)
}

/* ------------------------------------------------------------------ the two words of a look: style and colours */

/** The two words of the look of a Sankey as its record names them. */
type LookWord = 'style' | 'theme'

/** A word as a person chooses it: the word in the file, its name, and the command that gives it to the picked Sankeys. */
export interface LookChoice<Word extends string> {
  word: Word
  name: string
  id: string
}
export type StyleChoice = LookChoice<SankeyStyleWord>
export type ColoursChoice = LookChoice<SankeyThemeWord>

/** The words of a table of the model that this build offers, in its order: a word that is not built has no command and no row. */
function choices<Word extends string>(table: ReadonlyMap<Word, { built: boolean }>, names: Readonly<Record<Word, string>>, door: string): LookChoice<Word>[] {
  return [...table].filter(([, one]) => one.built).map(([word]) => ({ word, name: names[word], id: `sankey.${door}.${word}` }))
}

export const SANKEY_STYLE_CHOICES: readonly StyleChoice[] = choices(SANKEY_STYLES, STYLE_NAMES, 'style')
export const SANKEY_COLOURS_CHOICES: readonly ColoursChoice[] = choices(SANKEY_THEMES, COLOUR_NAMES, 'colours')

/** The word of a Sankey: a record that leaves it out says the usual one. */
const said = (key: LookWord) => (sankey: Sankey): string => sankey[key] ?? SANKEY_USUAL[key]

/** A word of the picked Sankeys that this build does not draw: a newer version wrote it. */
export interface UndrawnWord {
  word: string
  /** Whether every picked Sankey says it. */
  all: boolean
  /** The name of what is drawn in its place. */
  drawnAs: string
}

/** The words of the picked Sankeys that this build does not draw, each once. */
function undrawn<Word extends string>(key: LookWord, drawn: (word: unknown) => Word, names: Readonly<Record<Word, string>>): UndrawnWord[] {
  const words = pickedSankeys().map(said(key))
  return [...new Set(words.filter((word) => drawn(word) !== word))].map((word) => ({ word, all: words.every((one) => one === word), drawnAs: names[drawn(word)] }))
}

export const undrawnStyles = (): UndrawnWord[] => undrawn('style', sankeyStyleDrawn, STYLE_NAMES)
export const undrawnColours = (): UndrawnWord[] => undrawn('theme', sankeyThemeDrawn, COLOUR_NAMES)

/** The command of a choice: ticked where every picked Sankey says its word; a pick gives the word to all of them. */
const choiceCommand = (key: LookWord, { word, id }: LookChoice<string>, title: string, keywords: string, run: (picked: Sankey[]) => void): CommandDef => ({
  ...OF_PICKED,
  id,
  title,
  keywords,
  checked: () => {
    const picked = pickedSankeys()
    return picked.length > 0 && picked.every((sankey) => said(key)(sankey) === word)
  },
  run: () => run(pickedSankeys()),
})

const styleCommand = (choice: StyleChoice): CommandDef => choiceCommand('style', choice, styleTitle(choice.name), STYLE_KEYWORDS, (picked) => void give(picked, { style: choice.word }))

/** The word that the file says for the colours finds their commands too; no sentence says it. */
const COLOURS_FOUND_BY = `theme ${COLOURS_KEYWORDS}`

/** Colours that replaced colours of a person's own say so once, with the way back. */
const coloursCommand = (choice: ColoursChoice): CommandDef =>
  choiceCommand('theme', choice, coloursTitle(choice.name), COLOURS_FOUND_BY, (picked) => {
    const own = give(picked, { theme: choice.word })
    if (own > 0) toast(coloursReplaced(choice.name, own, keyHint('edit.undo')))
  })

/* ------------------------------------------------------------------ steps down in 3D */

export const SANKEY_STEPS = 'sankey.steps'

const stepsDown = (sankey: Sankey): boolean => (sankey.fall ?? 0) > 0

/**
 * Steps the picked Sankeys that lie flat down by the usual fall of a new Sankey; one that steps down by a
 * number of its own keeps it. Where all of them step down, lays them flat.
 */
function turnSteps(): void {
  const picked = pickedSankeys()
  const flat = picked.filter((sankey) => !stepsDown(sankey))
  if (flat.length > 0) give(flat, { fall: SANKEY_USUAL.fall })
  else give(picked, { fall: 0 })
}

/** The commands of a picked Sankey, for the app's list (`commandDefs`). */
export function sankeyCommands(): CommandDef[] {
  return [
    ...SANKEY_STYLE_CHOICES.map(styleCommand),
    ...SANKEY_COLOURS_CHOICES.map(coloursCommand),
    {
      ...OF_PICKED,
      id: SANKEY_STEPS,
      title: STEPS_TITLE,
      keywords: STEPS_KEYWORDS,
      checked: () => {
        const picked = pickedSankeys()
        return picked.length > 0 && picked.every(stepsDown)
      },
      run: turnSteps,
      meta: { ...OF_PICKED.meta, hint: STEPS_HINT },
    },
  ]
}

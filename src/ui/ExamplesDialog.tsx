import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import '../samples/browser/examples.css'
import { BLANK, exampleTabs, loadThumbnails } from '../samples/browser/catalog'
import type { ExampleCard, ExamplesTab, Thumbnails } from '../samples/browser/catalog'
import { ExampleCardView } from '../samples/browser/ExampleCardView'
import { openBlank, openSample, takeDownOpenedMessages } from '../samples/browser/open'
import { findExamples, foundSays, SEARCH_EXAMPLES } from '../samples/browser/search'
import { useUI } from '../store/uiStore'
import { openByClick } from './docTabs/byClick'
import { LandingRule } from './docTabs/LandingRule'
import { Dialog, isImeKey, Kbd, TextField } from './kit'
import { GalleryTabs, KEYS, PATTERNS, PATTERNS_DESCRIPTION, PatternsFoot, PatternsTab, useCardKeys, useTabInFront } from './patterns/gallery'

const NO_THUMBNAILS: Thumbnails = new Map()

/**
 * The examples browser: a field to search the examples, one strip of tabs, and under it the cards of the tab in
 * front. "Start here" holds the first example of each kind that is marked for it and a blank diagram; each kind
 * of example has a tab of its own; Patterns is the last. Choosing a card replaces the open diagram with a fresh
 * copy of that example.
 *
 * Only the tab in front is drawn: an example that stands on "Start here" and under its own kind is one card
 * on the page at any moment. While the field holds a word, how many examples it finds stands in the place of
 * the strip, and the cards are the ones found, of whatever tab.
 *
 * Keyboard: the arrow keys (and Home / End) move between the cards, Enter or Space opens the one in focus, Esc
 * closes the dialog. Only one card is a Tab stop, so Tab leaves the cards in a single step; Shift+Tab from them
 * reaches the strip, where Left and Right change the tab, and once more the field. A letter or a digit typed
 * anywhere in the dialog goes to the field; there Down goes to the first card and Enter opens the first one
 * found; Esc clears the field while it holds a word.
 */
export function ExamplesDialog() {
  const open = useUI((s) => s.dialog === 'examples')

  // What was said about the example opened last would lie over the last row of cards, and take their clicks.
  useEffect(() => {
    if (open) takeDownOpenedMessages()
  }, [open])

  // What was typed into the field goes with the dialog: it opens on its tabs.
  return open ? <OpenExamples /> : null
}

function OpenExamples() {
  const openDialog = useUI((s) => s.openDialog)
  const inFront = useTabInFront()
  const patterns = inFront === PATTERNS
  const [typed, setTyped] = useState('')
  // Patterns holds no example and has no field: nothing is searched while it is in front.
  const word = patterns ? '' : typed.trim()
  const found = useMemo(() => (word === '' ? null : findExamples(word)), [word])

  return (
    <Dialog
      open
      onClose={() => openDialog(null)}
      title="Examples"
      description={patterns ? PATTERNS_DESCRIPTION : undefined}
      width={880}
      className="ex-dialog"
      footer={
        patterns ? (
          <PatternsFoot />
        ) : (
          <>
            <LandingRule />
            <KeyLegend found={found ? found.length : null} />
          </>
        )
      }
    >
      <TabsAndCards inFront={inFront} typed={typed} onType={setTyped} found={found} />
    </Dialog>
  )
}

interface Typing {
  /** What the field holds. */
  typed: string
  onType: (typed: string) => void
}

/**
 * The field, the strip, and under it what the tab in front shows. Drawn only while the dialog is open: the
 * examples are built, and their pictures drawn, when it first opens. Patterns holds no example and has no field.
 * While the field holds a word, how many examples it finds stands in the strip's place, over their cards:
 * `found` is those cards, null while no word is typed.
 */
function TabsAndCards({ inFront, typed, onType, found }: { inFront: string; found: readonly ExampleCard[] | null } & Typing) {
  const tabs = exampleTabs()
  // The one tab that is none of the examples' is Patterns.
  const tab = tabs.find((one) => one.id === inFront)
  const [thumbnails, setThumbnails] = useState<Thumbnails>(NO_THUMBNAILS)
  const says = found ? foundSays(found.length, typed.trim()) : ''
  // What a search finds stands as one more group of cards, in the place of the tab's.
  const group: ExamplesTab | undefined = found ? { id: 'found', name: says, cards: found } : tab

  useEffect(() => {
    let mounted = true
    void loadThumbnails().then((drawn) => {
      if (mounted) setThumbnails(drawn)
    })
    return () => {
      mounted = false
    }
  }, [])

  return (
    <>
      {tab && <SearchField typed={typed} onType={onType} first={found?.[0]} />}
      {found ? (
        <p className="ex-found" role="status">
          {says}
        </p>
      ) : (
        <GalleryTabs examples={tabs} />
      )}
      {group ? group.cards.length > 0 && <ExampleGrid key={group.id} tab={group} thumbnails={thumbnails} /> : <PatternsTab />}
    </>
  )
}

const openCard = (card: ExampleCard) => (card.id === BLANK ? openBlank() : openSample(card.id))

/** The field of the search. Down goes from it to the first card; Enter opens `first`, the first card that was found. */
function SearchField({ typed, onType, first }: Typing & { first: ExampleCard | undefined }) {
  const field = useRef<HTMLInputElement>(null)
  useTypingFromAnywhere(field, typed.trim(), onType)

  return (
    <TextField
      ref={field}
      className="ex-search"
      icon={<Search />}
      value={typed}
      onChange={onType}
      placeholder={SEARCH_EXAMPLES}
      aria-label={SEARCH_EXAMPLES}
      autoComplete="off"
      spellCheck={false}
      onKeyDown={(event) => {
        if (isImeKey(event.nativeEvent)) return
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          event.currentTarget.closest('.ex-dialog')?.querySelector<HTMLElement>('.ex-card')?.focus()
        } else if (event.key === 'Enter' && first) {
          openByClick(event, () => openCard(first))
        }
      }}
    />
  )
}

/** One letter or one digit, as a key names it. */
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u

/** True for what takes typing itself: a letter typed there is its own. */
const takesTyping = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))

/**
 * The search's two keys wherever the keyboard is in the dialog, and where nothing has it (the card that had it
 * went with its tab): a typed letter or digit goes to the field, and Esc clears the field while it holds a word.
 * Heard before anything else hears the key: the dialog would close on that Esc.
 */
function useTypingFromAnywhere(field: RefObject<HTMLInputElement | null>, word: string, onType: (typed: string) => void): void {
  const latest = useRef({ word, onType })
  useEffect(() => {
    latest.current = { word, onType }
  })

  useEffect(() => {
    const input = field.current
    const dialog = input?.closest<HTMLElement>('[role="dialog"]')
    if (!input || !dialog) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      const { target } = event
      // A key pressed in something that lies over this dialog is not the search's.
      if (!(target instanceof Node) || (target !== document.body && !dialog.contains(target))) return
      if (isImeKey(event) || event.ctrlKey || event.metaKey || event.altKey) return
      const { word, onType } = latest.current
      if (event.key === 'Escape' && word !== '') onType('')
      else if (LETTER_OR_DIGIT.test(event.key) && !takesTyping(target)) onType(input.value + event.key)
      else return
      event.preventDefault()
      input.focus()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [field])
}

/** The cards of one tab, or of what a search found. Made anew for each tab that comes in front, so that its first card is the Tab stop. */
function ExampleGrid({ tab, thumbnails }: { tab: ExamplesTab; thumbnails: Thumbnails }) {
  const { tabStop, setCurrent, buttons, onKeyDown } = useCardKeys(tab.cards.length, 0)
  return (
    <div className="ex-grid ex-cards" role="group" aria-label={tab.name} onKeyDown={onKeyDown}>
      {tab.cards.map((card, index) => (
        <ExampleCardView
          key={card.id}
          ref={(el) => {
            buttons.current[index] = el
          }}
          card={card}
          thumbnail={thumbnails.get(card.id)}
          tabStop={index === tabStop}
          initialFocus={index === 0}
          onOpen={(event) => openByClick(event, () => openCard(card))}
          onFocus={() => setCurrent(index)}
        />
      ))}
    </div>
  )
}

/** The keys of the dialog, in its foot. `found`: how many examples the typed word finds, null while no word is typed. */
function KeyLegend({ found }: { found: number | null }) {
  const searching = found !== null
  return (
    <p className="ex-keys">
      {/* Where nothing is found there is no card to move to or to open. */}
      {found !== 0 && (
        <>
          <span className="ex-keys__item">
            <Kbd chord="ArrowLeft" />
            <Kbd chord="ArrowRight" />
            <Kbd chord="ArrowUp" />
            <Kbd chord="ArrowDown" />
            Move
          </span>
          <span className="ex-keys__item">
            <Kbd chord="Enter" />
            Open
          </span>
        </>
      )}
      {/* While a word is typed no tab is on the screen, and Esc takes the word away first. */}
      {!searching && (
        <span className="ex-keys__item">
          <Kbd chord="Shift+Tab" />
          {KEYS.tabs}
        </span>
      )}
      <span className="ex-keys__item">
        <Kbd chord="Escape" />
        {searching ? 'Clear' : 'Close'}
      </span>
    </p>
  )
}

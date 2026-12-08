import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import '../samples/browser/examples.css'
import { BLANK, exampleCards, loadThumbnails, SECTIONS } from '../samples/browser/catalog'
import type { ExampleCard, Thumbnails } from '../samples/browser/catalog'
import { ExampleCardView } from '../samples/browser/ExampleCardView'
import { moveFocus } from '../samples/browser/gridNav'
import { openBlank, openSample, takeDownOpenedMessages } from '../samples/browser/open'
import { useUI } from '../store/uiStore'
import { openByClick } from './docTabs/byClick'
import { LandingRule } from './docTabs/LandingRule'
import { Dialog, Kbd } from './kit'
import { GalleryTabs, PATTERNS_DESCRIPTION, PatternsFoot, PatternsTab, usePatternsInFront } from './patterns/gallery'

const NO_THUMBNAILS: Thumbnails = new Map()
const MOVE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * The examples browser: a card per built-in example, plus a blank diagram, under three headings: the AI factories
 * first, then the other examples, then the ones to finish. Choosing a card replaces the open diagram with a fresh
 * copy of that example.
 *
 * Keyboard: the arrow keys (and Home / End) move between the cards, across the headings, Enter or Space opens
 * the one in focus, Esc closes the dialog. Only one card is a Tab stop, so Tab leaves the cards in a single step.
 */
export function ExamplesDialog() {
  const open = useUI((s) => s.dialog === 'examples')
  const openDialog = useUI((s) => s.openDialog)
  const patterns = usePatternsInFront()

  // What was said about the example opened last would lie over the last row of cards, and take their clicks.
  useEffect(() => {
    if (open) takeDownOpenedMessages()
  }, [open])

  return (
    <Dialog
      open={open}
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
            <KeyLegend />
          </>
        )
      }
    >
      <GalleryTabs />
      {patterns ? <PatternsTab /> : <ExampleGrid />}
    </Dialog>
  )
}

function ExampleGrid() {
  const cards = exampleCards()
  const [thumbnails, setThumbnails] = useState<Thumbnails>(NO_THUMBNAILS)
  /** The card the arrow keys move from; it is also the grid's one Tab stop. */
  const [current, setCurrent] = useState(0)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    let mounted = true
    void loadThumbnails().then((drawn) => {
      if (mounted) setThumbnails(drawn)
    })
    return () => {
      mounted = false
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!MOVE_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    // Measured at the moment of the key press: how many cards fit in a row depends on the window.
    const rects = cards.map((_, i) => buttons.current[i]?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 })
    const next = moveFocus(rects, current, e.key)
    const button = buttons.current[next]
    if (next === current || !button) return
    setCurrent(next)
    button.focus()
    button.scrollIntoView({ block: 'nearest' })
    // A card in the first row of its group brings the group's heading back into view with it.
    const section = button.closest('.ex-section')
    const firstInGroup = section?.querySelector('.ex-card')
    if (firstInGroup && firstInGroup.getBoundingClientRect().top === button.getBoundingClientRect().top) {
      section?.querySelector('.ex-section__title')?.scrollIntoView({ block: 'nearest' })
    }
  }

  /** `index` is the card's place in reading order. */
  const renderCard = (card: ExampleCard, index: number) => (
    <ExampleCardView
      key={card.id}
      ref={(el) => {
        buttons.current[index] = el
      }}
      card={card}
      thumbnail={thumbnails.get(card.id)}
      tabStop={index === current}
      initialFocus={index === 0}
      onOpen={(event) => openByClick(event, () => (card.id === BLANK ? openBlank() : openSample(card.id)))}
      onFocus={() => setCurrent(index)}
    />
  )

  return (
    <div className="ex-sections" onKeyDown={onKeyDown}>
      {SECTIONS.map((section) => {
        const id = `ex-section-${section === SECTIONS[0] ? 'factories' : section === SECTIONS[1] ? 'more' : 'finish'}`
        return (
          <section key={section} className="ex-section" aria-labelledby={id}>
            <h3 id={id} className="ex-section__title">
              {section}
            </h3>
            <div className="ex-grid" role="group" aria-labelledby={id}>
              {cards.map((card, index) => (card.section === section ? renderCard(card, index) : null))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function KeyLegend() {
  return (
    <p className="ex-keys">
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
      <span className="ex-keys__item">
        <Kbd chord="Escape" />
        Close
      </span>
    </p>
  )
}

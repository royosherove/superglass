import { useEffect, useState } from 'react'
import '../samples/browser/examples.css'
import { BLANK, exampleTabs, loadThumbnails } from '../samples/browser/catalog'
import type { ExamplesTab, Thumbnails } from '../samples/browser/catalog'
import { ExampleCardView } from '../samples/browser/ExampleCardView'
import { openBlank, openSample, takeDownOpenedMessages } from '../samples/browser/open'
import { useUI } from '../store/uiStore'
import { openByClick } from './docTabs/byClick'
import { LandingRule } from './docTabs/LandingRule'
import { Dialog, Kbd } from './kit'
import { GalleryTabs, KEYS, PATTERNS, PATTERNS_DESCRIPTION, PatternsFoot, PatternsTab, useCardKeys, useTabInFront } from './patterns/gallery'

const NO_THUMBNAILS: Thumbnails = new Map()

/**
 * The examples browser: one strip of tabs, and under it the cards of the tab in front. "Start here" holds one
 * example of each kind and a blank diagram; each kind of example has a tab of its own; Patterns is the last.
 * Choosing a card replaces the open diagram with a fresh copy of that example.
 *
 * Only the tab in front is drawn: an example that stands on "Start here" and under its own kind is one card
 * on the page at any moment.
 *
 * Keyboard: the arrow keys (and Home / End) move between the cards of the tab in front, Enter or Space opens
 * the one in focus, Esc closes the dialog. Only one card is a Tab stop, so Tab leaves the cards in a single step;
 * Shift+Tab from them reaches the strip, where Left and Right change the tab.
 */
export function ExamplesDialog() {
  const open = useUI((s) => s.dialog === 'examples')
  const openDialog = useUI((s) => s.openDialog)
  const inFront = useTabInFront()
  const patterns = inFront === PATTERNS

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
      <TabsAndCards inFront={inFront} />
    </Dialog>
  )
}

/**
 * The strip, and under it what the tab in front shows. Drawn only while the dialog is open: the examples are
 * built, and their pictures drawn, when it first opens.
 */
function TabsAndCards({ inFront }: { inFront: string }) {
  const tabs = exampleTabs()
  // The one tab that is none of the examples' is Patterns.
  const tab = tabs.find((one) => one.id === inFront)
  const [thumbnails, setThumbnails] = useState<Thumbnails>(NO_THUMBNAILS)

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
      <GalleryTabs examples={tabs} />
      {tab ? <ExampleGrid key={tab.id} tab={tab} thumbnails={thumbnails} /> : <PatternsTab />}
    </>
  )
}

/** The cards of one tab. Made anew for each tab that comes in front, so that its first card is the Tab stop. */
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
          onOpen={(event) => openByClick(event, () => (card.id === BLANK ? openBlank() : openSample(card.id)))}
          onFocus={() => setCurrent(index)}
        />
      ))}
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
        <Kbd chord="Shift+Tab" />
        {KEYS.tabs}
      </span>
      <span className="ex-keys__item">
        <Kbd chord="Escape" />
        Close
      </span>
    </p>
  )
}

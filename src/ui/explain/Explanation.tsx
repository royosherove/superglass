import { useMemo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { neighbours, wordsOfRuns } from '../../model/explanation'
import { linkOf, linkWords, readHeld } from '../../model/explanationRead'
import type { ReadAs } from '../../model/explanationRead'
import { headingSize } from '../../model/noteDoc'
import { measureOf } from '../../model/pictureMeasure'
import type { ExplanationBlock, ExplanationRun, HeadingDepth } from '../../model/types'
import { Tooltip } from '../kit'
import { notHandedSays } from './pictureAsked'
import { largeOf, showLarge } from './shownLarge'
import { VideoPlate } from './VideoPlate'
import { PICTURE_MISSING, pictureNumbered, SHOW_LARGER, showLarger } from './words'
import './explain.css'

/**
 * THE ONE RENDERER of an explanation: in the side panel's section, in the dialog's look, in the card. Blocks
 * become React elements and every word a text node; no markup is ever made from data. What it can put on the
 * page is thirteen elements, each with a fixed list of attributes (the table of Explanation.test.tsx). What comes
 * from the data into an attribute is a link's `href`, which has passed `linkOf` at this very moment, a
 * picture's `src`, which has passed `pictureOf` as the blocks were read and whose first bytes are asked before the
 * element gets it (./pictureAsked.ts), what the picture shows (`alt`; where its line has no words for it, that
 * it is a picture and its number), and the picture's own measure: two whole numbers read off its first bytes
 * (`roomOf`). A video is a plate of the same elements (./VideoPlate.tsx): its name, and the letters that name it
 * inside the one address the app makes.
 *
 * The blocks are read again as they are drawn (`readHeld`: a picture by its head): they may come from a store
 * that something else wrote, and whatever they are, this never throws. The answer is held for as long as the
 * blocks are the same: the card is placed again after every frame.
 */
export interface ExplanationProps {
  blocks: readonly ExplanationBlock[]
  /**
   * True where a link and a picture can be pressed: a link is an `a` that says where it goes, a picture a button
   * that shows it large. False (the card): a link is its words, a picture the picture alone.
   */
  live: boolean
  /** What is drawn where it is no explanation (a note): the bounds by which the blocks are read again. */
  as?: ReadAs
  /** How many pictures stand before these blocks where they are a part of what is drawn: the pictures count on from them. */
  picturesBefore?: number
}

export function Explanation({ blocks, live, as, picturesBefore = 0 }: ExplanationProps) {
  const read = useMemo(() => readHeld(blocks, as).blocks, [blocks, as])
  // The number of each picture from the top: what a picture with no words for what it shows says in their place.
  const numbers = useMemo(() => {
    const counted: number[] = []
    let seen = picturesBefore
    for (const block of read) counted.push(block.block === 'picture' ? (seen += 1) : 0)
    return counted
  }, [read, picturesBefore])
  // A press on one picture hands the viewer all of them, so that the arrows go on to the next.
  const pictures = useMemo(() => largeOf(read), [read])
  return (
    <div className="explain">
      {read.map((block, i) => (
        <Block key={i} block={block} number={numbers[i]} live={live} sized={as?.levels === true} showLarge={(src) => showLarge(pictures, pictures.findIndex((one) => one.src === src))} />
      ))}
    </div>
  )
}

interface BlockProps {
  block: ExplanationBlock
  /** Of a picture: its number among the pictures, from the top. */
  number: number
  live: boolean
  /** True where a heading is set in a size by its level (a note); false where every heading is one heading. */
  sized: boolean
  /** Shows the explanation's picture of this `src` large. */
  showLarge: (src: string) => void
}

/** The classes of a heading: the one of every heading and, where headings are sized, the one of its size. */
const headingClass = (level: HeadingDepth | undefined, sized: boolean): string => (sized ? `explain__heading explain__heading--${headingSize(level)}` : 'explain__heading')

function Block({ block, number, live, sized, showLarge }: BlockProps) {
  if (block.block === 'picture') return <Picture src={block.src} alt={block.alt} number={number} live={live} showLarge={showLarge} />
  // A block of code is one text node, set from the left whatever its letters (./explain.css). It is drawn where what is read holds one (a note).
  if (block.block === 'code') return <pre className="explain__code">{block.text}</pre>
  if (block.block === 'video') return <VideoPlate video={block} live={live} />
  if (block.block === 'list') {
    const List = block.ordered ? 'ol' : 'ul'
    return (
      <List dir="auto">
        {block.items.map((runs, i) => (
          <li key={i}>
            <Runs runs={runs} live={live} />
          </li>
        ))}
      </List>
    )
  }
  return (
    <p className={block.block === 'heading' ? headingClass(block.level, sized) : undefined} dir="auto">
      <Runs runs={block.runs} live={live} />
    </p>
  )
}

/**
 * The picture's own measure as its rule of the sheet reads it (./explain.css): the picture takes its room BEFORE
 * its bytes are drawn, so that what holds it is laid once, at the size it will have. A card that grew when its
 * picture arrived grew over the pointer that rested on its shape, and was taken for a card the pointer had gone
 * onto and left. The measure is read off the picture's first bytes, a handful of them at every drawing. Nothing
 * where a picture says none: it takes its room as it is drawn.
 */
function roomOf(src: string): CSSProperties | undefined {
  const measure = measureOf(src)
  return measure ? ({ '--explain-picture-w': measure.width, '--explain-picture-h': measure.height } as CSSProperties) : undefined
}

/**
 * A picture: as wide as the words at the most and twelve times their size high (./explain.css). Where it can be
 * pressed it is a button that shows it large over the stage (./Viewer.tsx): a room cannot read a screenshot at
 * a card's size. The `img` carries `src`, `alt`, `decoding` and its own measure (`roomOf`), and nothing else: a
 * screen reader says its `alt` and that it is a picture, so a picture with no words says its number there. A
 * picture that is not there (its drawing came without it) is a plate that says so, with what the picture showed;
 * so is a picture that no element is handed, and its plate says why (`notHandedSays`).
 */
function Picture({ src, alt, number, live, showLarge }: { src: string | undefined; alt: string; number: number; live: boolean; showLarge: (src: string) => void }) {
  // Asked once an address, however often the card is laid again.
  const notDrawn = useMemo(() => (src === undefined ? PICTURE_MISSING : notHandedSays(src)), [src])
  if (src === undefined || notDrawn !== null) {
    return (
      <p className="explain__missing" dir="auto">
        {alt !== '' && <strong>{alt}</strong>}
        <span>{notDrawn}</span>
      </p>
    )
  }
  const picture = <img src={src} alt={alt === '' ? pictureNumbered(number) : alt} decoding="async" style={roomOf(src)} />
  if (!live) return picture
  return (
    <Tooltip content={SHOW_LARGER} shortcut="Space">
      <button type="button" className="explain__picture" aria-label={showLarger(alt)} onClick={() => showLarge(src)}>
        {picture}
      </button>
    </Tooltip>
  )
}

/** A line of runs: the words of one address are ONE link, however each of them is marked. */
function Runs({ runs, live }: { runs: readonly ExplanationRun[]; live: boolean }) {
  return neighbours(runs, 'link').map((linked, i) => <Linked key={i} runs={linked} live={live} />)
}

function Linked({ runs, live }: { runs: readonly ExplanationRun[]; live: boolean }) {
  const link = runs[0].link === undefined ? null : linkOf(runs[0].link)
  const marked = runs.map((run, i) => <Marked key={i} run={run} />)
  if (!link) return marked
  // No rule of the sheet marks it: what is drawn as a link in front of a room gets pressed, and here nothing can be.
  if (!live) return <span className="explain__link">{marked}</span>
  // Where a link can be pressed it says, once, where it goes: after its words, or in their place where they read as an address.
  const said = wordsOfRuns(runs)
  const shown = linkWords(said, link)
  return (
    <>
      <a href={link.href} target="_blank" rel="noopener noreferrer">
        {shown.words === said ? marked : shown.words}
      </a>
      {shown.host && <span className="explain__host"> ({shown.host})</span>}
    </>
  )
}

function Marked({ run }: { run: ExplanationRun }) {
  let words: ReactNode = run.text
  if (run.code) words = <code>{words}</code>
  if (run.strong) words = <strong>{words}</strong>
  if (run.em) words = <em>{words}</em>
  return words
}

import { Plus, Workflow } from 'lucide-react'
import type { CSSProperties, MouseEvent, Ref } from 'react'
import { inkFor } from '../../model/colors'
import { blankDiagramBackground } from '../../persistence'
import { useUI } from '../../store/uiStore'
import { BLANK } from './catalog'
import type { ExampleCard } from './catalog'

export interface ExampleCardViewProps {
  card: ExampleCard
  /** Inline SVG markup picturing the diagram; null or undefined while there is none. */
  thumbnail: string | null | undefined
  /** Whether Tab stops on this card. One card at a time does; the arrow keys move between them. */
  tabStop: boolean
  /** The card that has the focus when the dialog opens (the kit's dialog looks for the mark this sets). */
  initialFocus: boolean
  /** Handed the click, so that whoever opens can read the keys held with it. */
  onOpen: (event: MouseEvent<HTMLButtonElement>) => void
  onFocus: () => void
  ref?: Ref<HTMLButtonElement>
}

/** One card of the examples browser: a picture of the diagram, its name, a sentence about it and, when there is something to count, its size. */
export function ExampleCardView({ card, thumbnail, tabStop, initialFocus, onOpen, onFocus, ref }: ExampleCardViewProps) {
  const theme = useUI((s) => s.theme)
  // The picture sits on the diagram's own background, whatever the theme of the app. A blank diagram has none
  // yet: it will start on the one that goes with the interface (Paper in the light theme, Blueprint in the
  // dark one), so its card asks persistence for that one, now: the cards themselves are worked out only once.
  const background = card.id === BLANK ? blankDiagramBackground(theme) : card.background
  const thumbStyle = {
    '--ex-thumb-bg': background,
    '--ex-thumb-ink': inkFor(background),
  } as CSSProperties

  return (
    <button
      ref={ref}
      type="button"
      className="ex-card"
      // A hand-made control: this makes it follow the kit's focus and key rules (docs/ui-kit.md, section 2).
      data-k-control=""
      data-example={card.id}
      data-autofocus={initialFocus ? '' : undefined}
      tabIndex={tabStop ? 0 : -1}
      onClick={onOpen}
      onFocus={onFocus}
    >
      {card.id === BLANK ? (
        <span className="ex-card__thumb" style={thumbStyle} aria-hidden="true">
          <span className="ex-card__sheet" />
          <span className="ex-card__blank">
            <span className="ex-card__plus">
              <Plus />
            </span>
          </span>
        </span>
      ) : thumbnail ? (
        // The markup comes from the app's own SVG exporter drawing a built-in example (see thumbnail.ts).
        <span className="ex-card__thumb" style={thumbStyle} aria-hidden="true" dangerouslySetInnerHTML={{ __html: thumbnail }} />
      ) : (
        <span className="ex-card__thumb" style={thumbStyle} aria-hidden="true">
          <span className="ex-card__blank">
            <Workflow />
          </span>
        </span>
      )}
      <span className="ex-card__text">
        <span className="ex-card__name">{card.name}</span>
        <span className="ex-card__desc">{card.description}</span>
        {card.meta !== '' && <span className="ex-card__meta">{card.meta}</span>}
      </span>
    </button>
  )
}

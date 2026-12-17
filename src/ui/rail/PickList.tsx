import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CSSProperties, HTMLAttributes, Ref } from 'react'
import { packArtwork } from '../../art'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { TypedPart } from '../find/TypedPart'
import { cx, Kbd, Tooltip } from '../kit'
import { ArtIcon } from './ArtIcon'
import { followPress, releaseCapture } from './carry'
import { pickRowId } from './pick'
import type { PickEntry, PickLayout, PickSection } from './pick'
import { ShapeIcon } from './ShapeIcon'
import { useTileLetters } from './useTileLetters'

export interface PickListProps extends Omit<HTMLAttributes<HTMLDivElement>, 'id'> {
  /** DOM id of the list. Row ids derive from it: see `pickRowId`. */
  id: string
  sections: PickSection[]
  /**
   * 'list' (the default): one entry to a line, with what it is for beside it.
   * 'grid': tiles, a picture with the name under it; what it is for is in the tile's tooltip.
   */
  layout?: PickLayout
  /** How many tiles the grid has to a row. Whoever moves the highlight with the arrow keys must count the same. */
  columns?: number
  /** Flat index of the highlighted row; −1 for none. */
  active: number
  /** True while the keyboard drives the highlight: that row then carries the accent marker and is kept in view. */
  keyboard: boolean
  /** Id of the entry the place tool is armed with right now, if it is in this list. */
  armedId?: string | null
  /** The pointer moved over a row. */
  onHover: (index: number) => void
  /**
   * A mouse or pen went down on a row: arm it at once, so it can be dragged straight onto the stage.
   * `keep`: Shift was held, so it stays armed drop after drop.
   */
  onPress: (entry: PickEntry, keep: boolean) => void
  /**
   * A finger took a row off sideways, on its way to the stage: arm it and get out of the way. (A finger that
   * only goes down may be about to scroll the list, so it arms nothing; a tap picks.)
   */
  onCarry: (entry: PickEntry) => void
  /** A row was chosen with a click; `keep` as for a press. */
  onPick: (entry: PickEntry, keep: boolean) => void
  /**
   * The title of a section that says what it is was pressed, to ask for more of it: of the section `section`, by
   * its key, or by its title where it has no key; `byKey`: no pointer made the press. Leave out for a list whose
   * titles are only read.
   */
  onTitle?: (section: string, byKey: boolean) => void
  ref?: Ref<HTMLDivElement>
}

/** Side of the picture box, in px. Artwork fills it; a basic shape's line icon is drawn at the size it was made for. */
const PICTURE: Record<PickLayout, { art: number; shape: number }> = {
  list: { art: 24, shape: 24 },
  grid: { art: 48, shape: 36 },
}

/**
 * The list inside the rail's flyouts: a picture, a name and what it is for, as lines or as a grid of tiles.
 * Focus never sits on a row; whoever owns the keyboard (the search field, or the list itself) points at the
 * highlighted row with `aria-activedescendant`, so pointer and keyboard drive one highlight. (FlyoutSurface,
 * around it, keeps a press on a row from moving that focus.)
 */
export function PickList({
  id,
  sections,
  layout = 'list',
  columns = 4,
  active,
  keyboard,
  armedId,
  onHover,
  onPress,
  onCarry,
  onPick,
  onTitle,
  className,
  style,
  ...rest
}: PickListProps) {
  // Also when the layout changes: the highlighted entry is somewhere else in a grid than it was in a list.
  useEffect(() => {
    if (keyboard && active >= 0) document.getElementById(pickRowId(id, active))?.scrollIntoView({ block: 'nearest' })
  }, [id, active, keyboard, layout])

  const grid = layout === 'grid'
  useTileLetters(id, grid)
  return (
    <div
      id={id}
      role="listbox"
      className={cx('picks', grid && 'picks--grid', className)}
      data-keyboard={keyboard || undefined}
      style={grid ? ({ ...style, '--picks-columns': Math.max(1, Math.floor(columns)) } as CSSProperties) : style}
      {...rest}
    >
      {sections.map((section) => (
        <div
          key={section.key ?? section.title ?? ''}
          role="group"
          aria-label={section.title}
          aria-description={[section.about, section.more].filter(Boolean).join(' ') || undefined}
          className="picks__group"
          data-section={section.key ?? section.title}
        >
          {section.title && <SectionTitle title={section.title} section={section.key ?? section.title} about={section.about} buttonName={section.buttonName} onTitle={onTitle} />}
          <div className="picks__rows">
            {section.rows.map(({ entry, index }) => (
              <Pick
                key={entry.id}
                id={pickRowId(id, index)}
                entry={entry}
                layout={layout}
                active={index === active}
                armed={entry.id === armedId}
                onHover={() => {
                  if (index !== active || keyboard) onHover(index)
                }}
                onPress={onPress}
                onCarry={onCarry}
                onPick={onPick}
              />
            ))}
          </div>
          {section.more && (
            <p className="picks__more" aria-hidden="true">
              {section.more}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

interface SectionTitleProps extends Pick<PickListProps, 'onTitle'>, Pick<PickSection, 'about' | 'buttonName'> {
  title: string
  /** What `onTitle` is told the section by. */
  section: string
}

/**
 * The heading over a section's rows. The group says it to a screen reader, so the words are hidden from one.
 * A section that says what it is tells it to a pointer at rest on the heading's words; where the list hands
 * `onTitle` too, those words are a button that asks for more, with a chevron after them.
 */
function SectionTitle({ title, section, about, buttonName, onTitle }: SectionTitleProps) {
  if (!about) {
    return (
      <div className="picks__title" aria-hidden="true">
        {title}
      </div>
    )
  }
  return (
    <div className="picks__title" aria-hidden={onTitle ? undefined : 'true'}>
      {/* Beside the heading's words: over them it would hide the search field, under them the first rows. */}
      <Tooltip content={about} side="right">
        {onTitle ? (
          // No stop of the Tab key: whoever owns the keyboard drives the list, and gives the button's way by keys.
          <button type="button" tabIndex={-1} className="picks__about" aria-label={buttonName ?? `About ${title}`} onClick={(e) => onTitle(section, e.detail === 0)}>
            <span>{title}</span>
            <ChevronRight aria-hidden="true" />
          </button>
        ) : (
          <span>{title}</span>
        )}
      </Tooltip>
    </div>
  )
}

interface PickProps {
  id: string
  entry: PickEntry
  layout: PickLayout
  active: boolean
  armed: boolean
  onHover: () => void
  onPress: (entry: PickEntry, keep: boolean) => void
  onCarry: (entry: PickEntry) => void
  onPick: (entry: PickEntry, keep: boolean) => void
}

/** One entry: a line of the list, or a tile of the grid. */
function Pick({ id, entry, layout, active, armed, onHover, onPress, onCarry, onPick }: PickProps) {
  /** True when a tile's name does not fit under its picture: the tooltip then says it in full. Checked as the pointer arrives. */
  const [clipped, setClipped] = useState(false)
  useOfficialArt() // an official picture that comes after its square is drawn the moment it is there
  const artwork = packArtwork(entry.art)
  const size = PICTURE[layout]

  const row = (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-disabled={entry.disabled || undefined}
      className={cx('pick', armed && 'is-armed')}
      data-active={active || undefined}
      data-pick={entry.id}
      onPointerEnter={(e) => {
        const name = layout === 'grid' ? e.currentTarget.querySelector('.pick__name') : null
        if (name) setClipped(name.scrollHeight > name.clientHeight + 1)
      }}
      onPointerMove={onHover}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // A finger or a pen captures the pointer for what it pressed; let go so a drag can leave the flyout.
        releaseCapture(e)
        if (e.pointerType !== 'touch') {
          onPress(entry, e.shiftKey)
          return
        }
        // A finger going down on a row may be the start of a scroll, or a tap (the click picks). It is only
        // once the finger is taken off the row sideways that the row goes along with it, to the stage.
        followPress(e, () => {
          onCarry(entry)
          return true
        })
      }}
      onClick={(e) => onPick(entry, e.shiftKey)}
    >
      <span className="pick__icon">
        {artwork ? (
          <ArtIcon artwork={artwork} size={size.art} />
        ) : (
          <ShapeIcon kind={entry.kind} fill={entry.fill} size={size.shape} />
        )}
      </span>
      <span className="pick__name">{entry.typed ? <TypedPart text={entry.name} runs={entry.typed} /> : entry.name}</span>
      <span className="pick__hint">{entry.hint}</span>
      {entry.chord && <Kbd chord={entry.chord} className="pick__kbd" />}
    </div>
  )

  if (layout === 'list') return row
  // A tile has no room for what the entry is for (it is still there to be read out): the tooltip says it.
  return <Tooltip content={clipped ? `${entry.name}. ${entry.hint}` : entry.hint}>{row}</Tooltip>
}

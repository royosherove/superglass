import { Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { keyHint } from '../../commands/context'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { getCommand } from '../../commands/registry'
import { CFN_TYPES_GROUP } from '../../model/cfnFind'
import { Button, cx, IconButton, isImeKey, Popover, TextField, Toolbar } from '../kit'
import {
  awsAbout,
  awsCategory,
  awsEntries,
  awsIndex,
  awsPick,
  awsSearched,
  awsStartCategory,
  awsTypesFound,
  isAwsOnly,
  moreTypesLine,
  saysMore,
  searchAws,
  withTypes,
} from './aws'
import type { AwsEntry } from './aws'
import { armAws, askForAwsPictures } from './awsArm'
import { setAwsDoorOpen, useAwsDoorOpen } from './awsDoorOpen'
import { FlyoutSurface } from './FlyoutSurface'
import { gridColumn, gridRowStep, hasArtwork, sectionAt, sections, sectionStart, stepIndex } from './library'
import { BREAK, pickRowId } from './pick'
import { PickList } from './PickList'
import { chordOf, runOr } from './run'
import { useShapeTheme } from './themes'
import { useFlyoutPick } from './useFlyoutPick'

export interface AwsDoorProps {
  /** Id of the concept the place tool is armed with, or null. */
  armed: string | null
  /** Id of the AWS concept that was used last, if any: the door opens at its category. */
  lastUsedId?: string | null
}

/**
 * The door "AWS" of the rail and its flyout: AWS's services and their parts, each a shape with AWS's own icon.
 * It is built as the library is: a search field, AWS's categories as an index at the left, and one category at
 * a time as tiles (a list where the shape theme has no pictures). Type to search every category, arrows to
 * move, Enter to pick; a press on a tile arms it, so it can be dragged straight onto the stage.
 */
export function AwsDoor({ armed, lastUsedId }: AwsDoorProps) {
  const open = useAwsDoorOpen()
  return (
    <Popover
      side="right"
      align="start"
      label="AWS services"
      className="rail-flyout rail-flyout--library"
      open={open}
      onOpenChange={setAwsDoorOpen}
      trigger={
        <IconButton
          size="lg"
          // The letters, in the rail's ink: AWS's logo is no service icon and is not used.
          icon={
            <span className="rail-aws" aria-hidden="true">
              AWS
            </span>
          }
          label="AWS services. Shapes with AWS's own icons"
          shortcut={chordOf('insert.aws')}
          // An armed AWS concept lights this door; one of the catalogue's own lights its family's button.
          active={open || isAwsOnly(armed)}
          tooltipSide="right"
          data-rail="aws"
          onClick={(e) => {
            if (open) return
            // The button runs the command, which opens the door: one way in for the pointer, the palette and a key.
            e.preventDefault()
            runOr('insert.aws', () => setAwsDoorOpen(true))
          }}
        />
      }
    >
      {({ close }) => <AwsPanel armed={armed} lastUsedId={lastUsedId ?? null} close={close} />}
    </Popover>
  )
}

/**
 * Where the door sends a person for what it does not hold: the parts of a service (a bucket, a crawler) are
 * shapes too, and the list of commands finds them by name.
 */
function partsAreInTheList(): string {
  const list = getCommand(FIND_A_COMMAND)
  return list ? ` A part of a service, like an S3 bucket, is found in “${list.title}”${keyHint(FIND_A_COMMAND)}.` : ''
}

/**
 * What a typing finds behind the door: AWS's services under their categories, "AWS context" beside them, and after
 * them, in one last section that no category counts, the resource types of AWS CloudFormation.
 */
function searchDoor(themeId: string, query: string) {
  return withTypes(searchAws(awsSearched(themeId), query), awsTypesFound(query, themeId, CFN_TYPES_GROUP))
}

/** How far Page Up / Page Down move the highlight: lines of the list, or rows of the grid. */
const PAGE = 8
const PAGE_ROWS = 3

/** Tiles to a row when the door is a grid, as in the library. */
const COLUMNS = 4

export function AwsPanel({ armed, lastUsedId, close }: { armed: string | null; lastUsedId: string | null; close: () => void }) {
  const listId = useId()
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const themeId = useShapeTheme()
  const all = useMemo(() => awsEntries(themeId), [themeId])
  /** Pictures as tiles where the theme has them, one concept to a line where it has none (Classic). */
  const grid = useMemo(() => hasArtwork(all), [all])
  // The door opens at the category of what is armed, else of what was used last here, else Artificial Intelligence.
  const [category, setCategory] = useState(() => awsStartCategory(isAwsOnly(armed) ? armed : lastUsedId))

  const [query, setQuery] = useState('')
  // "Amazon" and "AWS" alone find no service: until more is typed the door shows the category it showed.
  const searching = saysMore(query)
  /** One category at a time; a search looks through all of them. */
  const found = useMemo(() => (searching ? searchDoor(themeId, query) : null), [query, searching, themeId])
  const entries = useMemo(() => (found ? found.entries : awsCategory(all, category)), [all, category, found])
  const shown = useMemo(() => sections(entries), [entries])
  const picks = useMemo(
    () =>
      shown.map((section) => ({
        title: section.group,
        rows: section.rows.map(({ entry, index }) => ({ entry: awsPick(entry as AwsEntry), index })),
        // The types that were found and are not drawn are told under those that are.
        ...(found && found.moreTypes > 0 && section.group === CFN_TYPES_GROUP ? { more: moreTypesLine(found.moreTypes) } : {}),
      })),
    [shown, found],
  )
  const index = useMemo(() => awsIndex(found ? found.entries : all), [all, found])

  const [active, setActive] = useState(() => Math.max(0, entries.findIndex((entry) => entry.id === (armed ?? lastUsedId))))
  /** True while the keyboard drives the highlight, false once the pointer does. */
  const [keyboard, setKeyboard] = useState(true)
  /** The column a walk up or down the grid keeps to, past rows too short to have it. */
  const column = useRef<number | null>(null)
  const { onPress, pick, carry, surface } = useFlyoutPick((entry, keep) => armAws(entry.id, keep), close)

  // The pictures that are not in the first download: asked for the moment the door opens.
  useEffect(askForAwsPictures, [])

  /** The category the index marks: the one shown, and while searching the one the highlighted row is in. */
  const current = searching ? sectionAt(shown, active) : category

  const highlight = (next: number, keepColumn: number | null = null) => {
    column.current = keepColumn
    setActive(next)
    setKeyboard(true)
  }

  const search = (text: string) => {
    setQuery(text)
    highlight(saysMore(text) ? searchDoor(themeId, text).best : 0)
  }

  /** Shows a category; while searching, brings its matches to the top of the list instead. */
  const jump = (group: string) => {
    if (!searching) {
      setCategory(group)
      highlight(0)
      if (list.current) list.current.scrollTop = 0
      return
    }
    const start = sectionStart(shown, group)
    const el = list.current
    if (start < 0 || !el) return
    const top = el.getBoundingClientRect().top
    for (const section of el.querySelectorAll<HTMLElement>('[data-section]')) {
      if (section.dataset.section === group) el.scrollTop += section.getBoundingClientRect().top - top
    }
    highlight(start)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent)) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const count = entries.length
    const vertical = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const paging = e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0
    const sideways = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (grid && count > 0 && (vertical !== 0 || paging !== 0)) {
      // Among tiles, up and down keep to their column; a page is a few rows and stops at the ends.
      const keep = column.current ?? gridColumn(shown, COLUMNS, active)
      const next =
        vertical !== 0
          ? gridRowStep(shown, COLUMNS, active, vertical, { column: keep })
          : gridRowStep(shown, COLUMNS, active, paging * PAGE_ROWS, { column: keep, wrap: false })
      highlight(next, keep)
    } else if (grid && count > 0 && sideways !== 0) {
      // Left and right are the tiles on either side, on into the next row.
      highlight(stepIndex(count, active, sideways))
    } else if (vertical !== 0) {
      highlight(stepIndex(count, active, vertical))
    } else if (paging !== 0 && count > 0) {
      highlight(Math.max(0, Math.min(count - 1, Math.max(0, active) + paging * PAGE)))
    } else if (sideways !== 0 && query === '') {
      // In an empty field the caret has nowhere to go: left and right step from category to category instead.
      const stops = index.map((entry) => entry.group)
      const next = stops[stepIndex(stops.length, stops.indexOf(category), sideways)]
      if (next !== undefined) jump(next)
    } else if (e.key === 'Enter') {
      const entry = entries[active]
      // With Shift, what Enter arms stays armed: a key is not a press, so the stage cannot tell by itself.
      if (entry) pick(awsPick(entry), e.shiftKey)
    } else if (e.key === 'Escape' && query !== '') {
      // The first Esc clears what was typed; the next one closes the door.
      search('')
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  const detail = entries[active]

  return (
    <FlyoutSurface anchored {...surface}>
      <div className="rail-flyout__head">
        <TextField
          ref={field}
          icon={<Search />}
          value={query}
          onChange={search}
          onKeyDown={onKeyDown}
          placeholder="Search AWS services"
          role="combobox"
          aria-label="Search AWS services"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && entries.length > 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
        />
      </div>
      <div className={cx('rail-library', 'rail-library--aws', grid && 'rail-library--grid')} data-aws-category={searching ? undefined : category}>
        <Toolbar orientation="vertical" flat className="rail-library__index" aria-label="AWS categories">
          {index.map((entry) => (
            <Button
              key={entry.group}
              variant="ghost"
              size="sm"
              className={cx('rail-library__section', entry.group === current && 'is-current')}
              aria-current={entry.group === current ? 'true' : undefined}
              // A category the search left empty has nothing to show.
              disabled={entry.count === 0}
              data-section-jump={entry.group}
              onClick={(e) => {
                jump(entry.group)
                // Chosen with the keyboard: carry on in the list, from the search field that drives it.
                if (e.detail === 0) field.current?.focus()
              }}
            >
              <span className="rail-library__name">{entry.group}</span>
              {entry.count > 0 && <span className="rail-library__count">{entry.count}</span>}
            </Button>
          ))}
        </Toolbar>
        {entries.length > 0 ? (
          <PickList
            ref={list}
            id={listId}
            aria-label="AWS services"
            className="rail-flyout__list"
            sections={picks}
            layout={grid ? 'grid' : 'list'}
            columns={COLUMNS}
            active={active}
            keyboard={keyboard}
            armedId={armed}
            onHover={(at) => {
              column.current = null
              setActive(at)
              setKeyboard(false)
            }}
            onPress={onPress}
            onCarry={carry}
            onPick={pick}
          />
        ) : (
          <div className="rail-flyout__none" role="status">
            <p>
              No AWS service matches “{query.trim()}”. Try “bedrock”, “s3” or “lambda”.{partsAreInTheList()}
            </p>
          </div>
        )}
        {/* A tile says what it is for in its tooltip, which the keyboard never raises: say it here instead. */}
        {grid && keyboard && detail && (
          <div className="rail-library__detail" aria-hidden="true" data-library-detail="">
            <p className="rail-about">
              <span className="rail-library__detail-name">{detail.full}</span>
              {BREAK}
              <span className="rail-library__detail-hint">{awsAbout(detail)}</span>
            </p>
          </div>
        )}
      </div>
    </FlyoutSurface>
  )
}

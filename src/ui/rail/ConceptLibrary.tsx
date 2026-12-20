import { History, Library, Search } from 'lucide-react'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { shapeThemes } from '../../art'
import { conceptById, CONCEPT_GROUPS, CONCEPTS } from '../../model/defaults'
import { packFacts } from '../../model/packFacts'
import { isCopiedShapeId } from '../../packs/id'
import { chooseShapeGrouping, useShapeGrouping } from '../../store/shapeGrouping'
import type { ShapeGrouping } from '../../store/shapeGrouping'
import { Button, cx, IconButton, isImeKey, Popover, Segmented, TextField, Toolbar, Tooltip } from '../kit'
import { YOUR_PACKS } from '../settings/packsWords'
import { armConcept } from './arm'
import { BarChooser } from './BarChooser'
import { AWS_SECTION, awsAbout, awsForLibrary, awsListed, awsPick, awsTypesFound, isAwsEntry, isAwsOnly, moreTypesLine, searchWithAws, withTypes } from './aws'
import { openAwsDoor } from './awsDoorOpen'
import { familyOfConcept } from './families'
import { FlyoutSurface } from './FlyoutSurface'
import { aboutInstalledPack, installedPackSays, installedPackSaysWithCount } from './installedPackSays'
import {
  gridColumn,
  gridRowStep,
  groupedEntries,
  groupsOf,
  hasArtwork,
  laidLast,
  libraryEntries,
  RECENT_SECTION,
  recentEntries,
  searchLibrary,
  sectionAt,
  sectionIndex,
  sectionInView,
  sections,
  sectionStart,
  stepIndex,
  withInstalled,
  withLast,
} from './library'
import type { LibraryEntry } from './library'
import { CLOUD_AREA, cloudMakerPacks, installedPackGroups, installedSection, makerAlone, packGroups } from './packGroups'
import { PackPage } from './PackPage'
import { packSentenceWithCount } from './packSays'
import { OwnShapesDoor } from './OwnShapesDoor'
import { BREAK, pickRowId } from './pick'
import type { PickEntry } from './pick'
import { PickList } from './PickList'
import { recentConcepts } from './recent'
import { useShapeTheme } from './themes'
import { ThemeSwitcher } from './ThemeSwitcher'
import { useCutEdges } from './useCutEdges'
import { useFlyoutPick } from './useFlyoutPick'
import { libraryOpensAt, setLibraryOpen, useLibraryOpen } from './libraryOpen'

export interface ConceptLibraryProps {
  /** Id of the concept the place tool is armed with, or null. */
  armed: string | null
  /** Whether a concept stands on an icon of the bar, which then answers for it. By default: a concept of a factory family. */
  onBar?: (conceptId: string) => boolean
}

const onFamilyIcon = (conceptId: string): boolean => familyOfConcept(conceptId) !== null

/** The two words beside the search field: how the Library and the left bar group their shapes, each said to a pointer at rest on it. */
const GROUPINGS: Array<{ value: ShapeGrouping; label: string; title: string }> = [
  { value: 'pack', label: 'By pack', title: 'Groups the shapes by pack, in the Library and on the left bar.' },
  { value: 'category', label: 'By category', title: 'Groups the shapes by category, in the Library and on the left bar. The bar then shows the categories, not the packs you ticked.' },
]

/**
 * The library button and its flyout: ready-made concepts, each a shape with a colour, a label and a
 * data-flow role, shown the way the diagram's shape theme draws them. One list holds them all, section
 * after section, with what was picked lately repeated at the top; the index beside it jumps to a section
 * and shows which one is in view. A section is a pack or, by the choice beside the search field, a category; by pack the packs that
 * a person installed follow those of the app, under the words “Your packs”. In a theme with artwork the list is a grid of pictures, and the theme
 * itself is chosen at the top. Type to search every section, arrows to move, Enter to pick. By pack a press on a
 * section's title puts the pack's page in place of the list: what the pack is and what each of its shapes means.
 */
export function ConceptLibrary({ armed, onBar = onFamilyIcon }: ConceptLibraryProps) {
  const byPack = useShapeGrouping() === 'pack'
  /** The open state lives outside (./libraryOpen.ts): the card of a new pack opens the Library too, on that pack. */
  const stands = useLibraryOpen()
  // The bar leaves (the simple UI, presenting): a Library that stood open is not open when the bar comes back.
  useEffect(() => () => setLibraryOpen(false), [])
  return (
    <Popover
      open={stands}
      onOpenChange={setLibraryOpen}
      side="right"
      align="start"
      label="Concept library"
      className="rail-flyout rail-flyout--library"
      trigger={({ open }) => (
        <IconButton
          size="lg"
          icon={<Library />}
          // By pack a person chooses what the bar leaves to the Library; by category it is always those two sets.
          label={byPack ? 'Library. Search every shape' : 'Library. Search every shape, with the flow and architecture sets'}
          // A factory concept that is armed lights its family's button and a service of AWS the door "AWS";
          // the library answers for the rest.
          active={open || (armed !== null && !onBar(armed) && !isAwsOnly(armed))}
          tooltipSide="right"
          data-rail="library"
        />
      )}
    >
      {({ close }) => <LibraryPanel armed={armed} close={close} />}
    </Popover>
  )
}

/** How far Page Up / Page Down move the highlight: lines of the list, or rows of the grid. */
const PAGE = 8
const PAGE_ROWS = 3

/** Tiles to a row when the library is a grid. The flyout is as wide as it takes to show them (rail.css). */
const COLUMNS = 4

function toPick(entry: LibraryEntry): PickEntry {
  // A service of AWS shows its short word, as in the door "AWS"; its whole name is in the tooltip.
  if (isAwsEntry(entry)) return awsPick(entry)
  return { id: entry.id, name: entry.name, hint: entry.hint, kind: entry.kind, fill: entry.fill, art: entry.art }
}

/**
 * What a typing finds in the Library: the catalogue's matches, then in one section "AWS" the services of AWS
 * and their parts with the resource types of AWS CloudFormation after them, then the matches under each of `makers`,
 * and after all that is the app's the matches among `theirs`, the shapes of installed packs.
 */
function searchEverything(app: readonly LibraryEntry[], theirs: readonly LibraryEntry[], themeId: string, query: string, makers: readonly string[]) {
  const found = withLast(withTypes(searchWithAws(app, awsForLibrary(themeId), query), awsTypesFound(query, themeId, AWS_SECTION)), makers)
  return withInstalled(found, searchLibrary(theirs, query))
}

/** Whether a row can still be taken in hand: a shape of an installed pack only while it is laid, so that no shape is armed under the id of a pack that went since the Library opened. */
const canBeTaken = (conceptId: string): boolean => !isCopiedShapeId(conceptId) || conceptById(conceptId) !== undefined

function LibraryPanel({ armed, close }: { armed: string | null; close: () => void }) {
  const listId = useId()
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // The library shows the diagram's shape theme, and follows it when it changes (from here, a hotkey, undo).
  const themeId = useShapeTheme()
  const grouping = useShapeGrouping()
  /** The packs of cloud makers' services, which stand last either way: their sections end the list and their names the index, after AWS. */
  const makerPacks = useMemo(() => cloudMakerPacks(), [])
  const makers = useMemo(() => makerPacks.map((pack) => pack.group), [makerPacks])
  /** The shapes of the app. */
  const app = useMemo(
    () => laidLast(grouping === 'pack' ? groupedEntries(packGroups(), themeId) : libraryEntries(CONCEPTS, CONCEPT_GROUPS, themeId), makerPacks),
    [grouping, themeId, makerPacks],
  )
  /**
   * The packs that a person installed, as they were laid when the Library opened: by pack each is a section after
   * every section of the app. One that comes or goes while the Library stands open is read at the next opening.
   */
  const [laidAtOpening] = useState(installedPackGroups)
  const installed = useMemo(() => (grouping === 'pack' ? laidAtOpening : []), [grouping, laidAtOpening])
  const theirs = useMemo(() => groupedEntries(installed, themeId), [installed, themeId])
  const theirSections = useMemo(() => installed.map((pack) => pack.section), [installed])
  /** What the section of each installed pack is called, by its key. */
  const theirNames = useMemo(() => new Map(installed.map((pack) => [pack.section, pack.group])), [installed])
  const all = useMemo(() => [...app, ...theirs], [app, theirs])
  /** Pictures deserve room: a theme with artwork is laid out as a grid of tiles, the basic shapes as a list. */
  const grid = useMemo(() => hasArtwork(all), [all])
  /** The sections of the catalogue, without those that the area lists. */
  const groups = useMemo(() => groupsOf(app).filter((group) => !makers.includes(group)), [app, makers])
  /**
   * What was picked lately, as it stood when the library opened. A pick is remembered the moment a row is
   * pressed; taking it in right away would shuffle the rows under the pointer that is still pressing.
   */
  const [recentIds] = useState(() => [...recentConcepts()])
  const recent = useMemo(() => recentEntries(all, recentIds), [all, recentIds])

  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  /**
   * A search looks through AWS's services too: their matches stand in one section, "AWS", before those of the cloud
   * makers' packs. Until something is typed the library is the catalogue alone, and nothing of AWS's is made or drawn.
   */
  const found = useMemo(
    () => (searching ? searchEverything(app, theirs, themeId, query, makers) : { ...searchLibrary(all, query), moreTypes: 0 }),
    [app, theirs, all, query, searching, themeId, makers],
  )
  /** The list as shown. A search does not repeat the recent picks: they are in the catalogue anyway. */
  const shown = useMemo(() => sections(found.entries, searching ? [] : recent), [found, recent, searching])
  const rows = useMemo(() => shown.flatMap((section) => section.rows.map((row) => row.entry)), [shown])
  /**
   * What a pack says of itself to a pointer at rest on its name or on its title, by the key of its section: a pack
   * of the app by its name, an installed pack by its folder, whatever it is called. A category says nothing.
   */
  const says = useMemo(
    () =>
      new Map<string, string | undefined>(
        grouping === 'pack' ? [...packGroups().map((pack) => [pack.group, packSentenceWithCount(pack)] as const), ...installed.map((pack) => [pack.section, installedPackSaysWithCount(pack)] as const)] : [],
      ),
    [grouping, installed],
  )
  const picks = useMemo(
    () =>
      shown.map((section) => {
        const theirName = theirNames.get(section.group)
        return {
          title: section.title ?? section.group,
          key: section.group,
          about: says.get(section.group),
          ...(theirName === undefined ? {} : { buttonName: aboutInstalledPack(theirName) }),
          rows: section.rows.map(({ entry, index }) => ({ entry: toPick(entry), index })),
          // The types that were found and are not drawn are told under the section they stand in.
          ...(found.moreTypes > 0 && section.group === AWS_SECTION ? { more: moreTypesLine(found.moreTypes) } : {}),
        }
      }),
    [shown, found, says, theirNames],
  )
  /**
   * The index ends with one area: "AWS", with the door's count until something is typed (the row opens the door) and
   * then AWS's matches, and under it each cloud maker's pack. Where packs are installed a second area follows: their names.
   */
  const index = useMemo(
    () =>
      searching
        ? sectionIndex([...groups, AWS_SECTION, ...makers, ...theirSections], shown, recent.length > 0)
        : [...sectionIndex(groups, shown, recent.length > 0), { group: AWS_SECTION, count: awsListed().length }, ...sectionIndex([...makers, ...theirSections], shown, false)],
    [groups, makers, theirSections, shown, recent, searching],
  )

  // Open on the armed concept when there is one (as a rule the latest pick, so the first row), else at the top.
  const [active, setActive] = useState(() => Math.max(0, rows.findIndex((entry) => entry.id === armed)))
  /** True while the keyboard (or a jump from the index) drives the highlight, false once the pointer does. */
  const [keyboard, setKeyboard] = useState(true)
  /** Mirrors `keyboard` for the scroll handler, which can run before the next render. */
  const byKeyboard = useRef(true)
  /**
   * The column a walk up or down the grid keeps to, so that passing a row too short to have it does not
   * pull the walk to the left. Null whenever the highlight last moved some other way.
   */
  const column = useRef<number | null>(null)
  /** The section at the top of the list, kept up to date while the pointer scrolls it. */
  const [inView, setInView] = useState<string | null>(null)
  const { onPress, pick, carry, surface } = useFlyoutPick((entry, keep) => {
    if (canBeTaken(entry.id)) armConcept(entry.id, keep)
  }, close)
  /**
   * What stands in place of the shapes, by pack alone: the page of the pack whose section has the key `page` (a
   * press on its title, the Right arrow on its name in the index) or, with no pack named, the packs for the left bar ("Show on left
   * bar…"). Only one stands, the one asked for last. After a key the keys go on in it, after the pointer they
   * stay in the search field. `rolled`: how far the list of shapes was rolled when a page took its place.
   */
  const [instead, setInstead] = useState<{ byKeys: boolean; page?: string; rolled?: number } | null>(null)
  /** How far the list rolls as it stands again: where it stood when a pack's page took its place. */
  const rollTo = useRef<number | undefined>(undefined)
  const backToShapes = () => {
    rollTo.current = instead?.rolled
    setInstead(null)
    field.current?.focus()
  }
  const openPage = (pack: string, byKeys: boolean) => setInstead({ byKeys, page: pack, rolled: list.current?.scrollTop ?? instead?.rolled })
  // By category there is neither: it gives way to the shapes in the same drawing.
  if (instead && grouping !== 'pack') setInstead(null)
  /**
   * The pack whose page stands, with its shapes as the Library draws them: a pack of the app as its own files say
   * it; an installed pack, found by its folder, by what was laid of it as the Library opened.
   */
  const pageOf = instead?.page
  const page = useMemo(() => {
    const theirs = installed.find((pack) => pack.section === pageOf)
    const facts = theirs ? { id: theirs.section, name: theirs.group, about: installedPackSays(theirs) } : packFacts().find((pack) => pack.name === pageOf)
    return facts && { facts, shapes: (sections(all).find((section) => section.group === pageOf)?.rows ?? []).map(({ entry }) => toPick(entry)) }
  }, [pageOf, all, installed])
  /** The section of the installed pack that this opening was asked to show, if it was asked from outside. */
  const [opensAt] = useState(() => {
    const folder = libraryOpensAt()
    return folder === null ? null : installedSection(folder)
  })
  /** A section that was asked for while the shapes were not drawn: jumped to once they are. At first the one that the opening shows. */
  const jumpNext = useRef<string | null>(opensAt)

  /**
   * The section the index marks: the one the highlighted row is in while the keyboard drives, the one at
   * the top of the list once the pointer scrolls. (After a jump it is the section jumped to, even when the
   * list is too near its end to bring that section all the way up.) While a pack's page stands, that pack; none
   * while the packs for the left bar do.
   */
  const current = instead ? (instead.page ?? null) : keyboard ? sectionAt(shown, active) : inView

  const highlight = (next: number, keepColumn: number | null = null) => {
    column.current = keepColumn
    setActive(next)
    setKeyboard(true)
    byKeyboard.current = true
  }

  /** The pointer takes over from the keyboard. Until it scrolls the list, the index stays where it was. */
  const handOver = () => {
    column.current = null
    if (!byKeyboard.current) return
    byKeyboard.current = false
    setKeyboard(false)
    setInView(current)
  }

  const search = (text: string) => {
    setInstead(null)
    setQuery(text)
    // The closest match while searching; back at the top once the field is empty again.
    highlight(text.trim() === '' ? (all.length > 0 ? 0 : -1) : searchEverything(app, theirs, themeId, text, makers).best)
  }

  /** Brings a section to the top of the list and highlights its first row, ready for Enter. */
  const jump = (group: string) => {
    if (instead) {
      jumpNext.current = group
      setInstead(null)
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

  // The shapes stand again: the section that was asked for meanwhile is jumped to.
  useLayoutEffect(() => {
    const group = jumpNext.current
    if (group === null || instead) return
    jumpNext.current = null
    jump(group)
  })

  // The shapes stand again after a pack's page: rolled as they were.
  useLayoutEffect(() => {
    const rolled = rollTo.current
    rollTo.current = undefined
    if (rolled !== undefined && list.current) list.current.scrollTop = rolled
  })

  /** The index has more names than room: it rolls so that the lit one stays in sight. */
  const indexBar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    indexBar.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, grouping])
  /** The index also says where it goes on: a soft edge where names follow under its fold or stand above its head. */
  const indexGoesOn = useCutEdges(indexBar, true, index.length)

  /** The shape that was lit when the two words changed, and the first row it may be found at again. */
  const litBefore = useRef<{ id: string; from: number } | null>(null)
  const regroup = (next: ShapeGrouping) => {
    const lit = rows[active]
    const recentRows = searching ? 0 : recent.length
    // A row of "Recently used" is found there again, any other in the sections under it.
    litBefore.current = lit ? { id: lit.id, from: active < recentRows ? 0 : recentRows } : null
    chooseShapeGrouping(next)
    field.current?.focus()
  }
  // The list stands in its new order: the shape that was lit is lit again, or the closest match where it is gone.
  useLayoutEffect(() => {
    const lit = litBefore.current
    if (lit === null) return
    litBefore.current = null
    const at = rows.findIndex((entry, i) => i >= lit.from && entry.id === lit.id)
    highlight(at >= 0 ? at : found.best)
  })

  const onScroll = () => {
    const el = list.current
    if (!el || byKeyboard.current) return
    const top = el.getBoundingClientRect().top
    const tops = [...el.querySelectorAll<HTMLElement>('[data-section]')].map((s) => s.getBoundingClientRect().top - top)
    const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
    setInView(shown[sectionInView(tops, atEnd)]?.group ?? null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent)) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (instead) {
      // The shapes are not in sight: Esc brings them back, and no other key moves among them or takes one.
      if (e.key !== 'Escape') return
      backToShapes()
      e.preventDefault()
      e.stopPropagation()
      return
    }
    const count = rows.length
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
      // Left and right are the tiles on either side, on into the next row. (The caret in what was typed
      // gives way: it is a word or two, mended with Backspace.)
      highlight(stepIndex(count, active, sideways))
    } else if (vertical !== 0) {
      highlight(stepIndex(count, active, vertical))
    } else if (paging !== 0 && count > 0) {
      highlight(Math.max(0, Math.min(count - 1, Math.max(0, active) + paging * PAGE)))
    } else if (sideways !== 0 && query === '') {
      // In an empty field the caret has nowhere to go: left and right step from section to section instead.
      const stops = shown.map((section) => section.group)
      const at = current === null ? -1 : stops.indexOf(current)
      const next = stops[stepIndex(stops.length, at, sideways)]
      if (next !== undefined) jump(next)
    } else if (e.key === 'Enter') {
      const entry = rows[active]
      // With Shift, what Enter arms stays armed: a key is not a press, so the stage cannot tell by itself.
      if (entry) pick(toPick(entry), e.shiftKey)
    } else if (e.key === 'Escape' && query !== '') {
      // The first Esc clears what was typed; the next one closes the flyout.
      search('')
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  /** Whether the packs for the left bar are what stands in place of the shapes. */
  const barPacks = instead !== null && instead.page === undefined
  /** A character typed on what stands in place of the shapes is a word begun: the search field has it. */
  const typedInPlace = (character: string) => {
    field.current?.focus()
    search(query + character)
  }

  return (
    <FlyoutSurface anchored {...surface}>
      <div className="rail-flyout__head">
        <TextField
          ref={field}
          icon={<Search />}
          value={query}
          onChange={search}
          onKeyDown={onKeyDown}
          placeholder="Search concepts"
          role="combobox"
          aria-label="Search concepts"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && rows.length > 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
        />
        <Segmented size="sm" aria-label="Group shapes" value={grouping} options={GROUPINGS} onChange={regroup} />
      </div>
      {/* Nothing to choose between while the basic shapes are the only theme there is. */}
      {shapeThemes().length > 1 && <ThemeSwitcher themeId={themeId} onDone={() => field.current?.focus()} />}
      <div className={cx('rail-library', grid && 'rail-library--grid')}>
        <Toolbar
          ref={indexBar}
          orientation="vertical"
          flat
          className="rail-library__index"
          aria-label="Sections"
          data-more-above={indexGoesOn.above || undefined}
          data-more-below={indexGoesOn.below || undefined}
          onScroll={indexGoesOn.measure}
        >
          {index.map((entry) => (
            <Fragment key={entry.group}>
              {entry.group === AWS_SECTION && <div className="rail-library__area">{CLOUD_AREA}</div>}
              {entry.group === theirSections[0] && <div className="rail-library__area">{YOUR_PACKS}</div>}
              <Tooltip content={says.get(entry.group)} side="right">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cx('rail-library__section', entry.group === current && 'is-current')}
                  icon={entry.group === RECENT_SECTION ? <History /> : undefined}
                  aria-current={entry.group === current ? 'true' : undefined}
                  // A section the search left empty has nowhere to jump to.
                  disabled={entry.count === 0}
                  data-section-jump={entry.group}
                  // A cloud maker's row draws its maker alone: a screen reader hears the pack's whole name, with the count where the row shows one.
                  aria-label={makers.includes(entry.group) ? [entry.group, ...(entry.count > 0 ? [entry.count] : [])].join(' ') : undefined}
                  onKeyDown={(e) => {
                    // The Right arrow on a pack's name asks for the pack's page. (Up and Down are the index's own.)
                    if (e.key !== 'ArrowRight' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || !says.has(entry.group)) return
                    e.preventDefault()
                    e.stopPropagation()
                    openPage(entry.group, true)
                  }}
                  onClick={(e) => {
                    if (entry.group === AWS_SECTION && !searching) {
                      // AWS's services have a door of their own on the rail: the row opens it.
                      close()
                      openAwsDoor()
                      return
                    }
                    jump(entry.group)
                    // Chosen with the keyboard: carry on in the list, from the search field that drives it.
                    if (e.detail === 0) field.current?.focus()
                  }}
                >
                  <span className="rail-library__name">{theirNames.get(entry.group) ?? (makers.includes(entry.group) ? makerAlone(entry.group) : entry.group)}</span>
                  {(searching || entry.group === AWS_SECTION || makers.includes(entry.group)) && entry.count > 0 && <span className="rail-library__count">{entry.count}</span>}
                </Button>
              </Tooltip>
            </Fragment>
          ))}
          {grouping === 'pack' && (
            <div className="rail-library__foot">
              <Button
                variant="ghost"
                size="sm"
                className={cx('rail-library__section', barPacks && 'is-current')}
                aria-expanded={barPacks}
                data-bar-row=""
                // A click that no pointer made is a key's.
                onClick={(e) => setInstead({ byKeys: e.detail === 0 })}
              >
                Show on left bar…
              </Button>
            </div>
          )}
        </Toolbar>
        {barPacks ? (
          <BarChooser takesKeys={instead.byKeys} onBack={backToShapes} onType={typedInPlace} />
        ) : page ? (
          <PackPage
            // A page that takes another's place begins anew: its roll and its lit row are its own.
            key={page.facts.id}
            facts={page.facts}
            shapes={page.shapes}
            armed={armed}
            takesKeys={instead?.byKeys ?? false}
            onPress={onPress}
            onCarry={carry}
            onPick={pick}
            onBack={backToShapes}
            onType={typedInPlace}
          />
        ) : rows.length > 0 ? (
          <PickList
            ref={list}
            id={listId}
            aria-label="Concepts"
            className="rail-flyout__list"
            sections={picks}
            layout={grid ? 'grid' : 'list'}
            columns={COLUMNS}
            active={active}
            keyboard={keyboard}
            armedId={armed}
            onHover={(at) => {
              handOver()
              setActive(at)
            }}
            onPress={onPress}
            onCarry={carry}
            onPick={pick}
            onTitle={openPage}
            onScroll={onScroll}
            onWheel={handOver}
            onTouchMove={handOver}
            onPointerDown={(e) => {
              // A press on the list itself, not on a row, is a press on its scroll bar.
              if (e.target === e.currentTarget) handOver()
            }}
          />
        ) : (
          <div className="rail-flyout__none" role="status">
            <p>No concept matches “{query.trim()}”. Try “database”, “queue” or “agent”.</p>
            <OwnShapesDoor leave={close} />
          </div>
        )}
        {/* A tile says what it is for in its tooltip, which the keyboard never raises: say it here instead. */}
        {grid && keyboard && rows[active] && !instead && (
          <div className="rail-library__detail" aria-hidden="true" data-library-detail="">
            <p className="rail-about">
              <span className="rail-library__detail-name">{isAwsEntry(rows[active]) ? rows[active].full : rows[active].name}</span>
              {BREAK}
              <span className="rail-library__detail-hint">{isAwsEntry(rows[active]) ? awsAbout(rows[active]) : rows[active].hint}</span>
            </p>
          </div>
        )}
      </div>
    </FlyoutSurface>
  )
}

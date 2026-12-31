import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { nameInMarksWhole } from '../../api/labelSaid'
import { artworkFromText } from '../../art'
import { drawnApart, tellNobody } from '../../art/drawn'
import { MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { brokenBeforeHanded } from '../../art/imageText'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { shortcutLabel } from '../../commands/registry'
import { askPacks } from '../../extend/packs/client'
import { packsAreMarked } from '../../extend/packs/marked'
import type { Pack, PackList } from '../../extend/packs/client'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FigurePicture } from '../inspector/FigurePicture'
import { Button, Dialog, Spinner } from '../kit'
import { ArtIcon } from '../rail/ArtIcon'
import { modelOf, ownShapesIn } from './bodies'
import { layCopiedShapes } from './copiedShapes'
import type { OwnShape } from './bodies'
import { isKept, KEEP_SHAPE, TAKE_OUT } from './kept'
import { ModelFront } from './ModelFrontTile'
import './myShapes.css'
import { NO_TILES, noPackYet, packBrings, PACKS_NOT_ANSWERED, packSays, packsAreReadFrom, packTitle, tilesSay, withMoreIcons } from './packs'
import type { PackTiles } from './packs'
import { armOwnShape, placeOwnShape } from './place'
import { packToShow, packWasShown } from './shownPack'
import { keepShape, removeKept, useKept } from './store'
import type { Said } from './store'
import { walkTiles } from './tileKeys'

/** The line that says where an installed pack is from: loaded when a pack first carries what the server said of it. Where it does not load, nothing is laid. */
const PackFromLine = lazy(() => import('./PackFromLine').catch(() => ({ default: () => null })))

/** The side of a tile's picture, in pixels. */
const PICTURE = 72
/** The box that a tile names for a picture that a room drew: twice its side, sharp on a dense screen. */
const TILE_BOX = { width: PICTURE * 2, height: PICTURE * 2 }
/** The colour of a figure's parts that have none, where its shape had no fill either. */
const PLAIN = '#8e97a8'

const close = (): void => useUI.getState().openDialog(null)

/**
 * A kept shape's picture as the place answers it (src/art/drawn.ts): the room is asked first, and where one stands
 * apart the tile shows the room's pixels, drawn down to the tile. The tile stands empty until the answer, with the
 * sign of work under way once the wait is felt (./myShapes.css), and stays empty for a picture that is handed to
 * no browser: the tile says nothing of it, and its ask tells nobody. Closing the window lets the ask go.
 */
function DrawnPicture({ address }: { address: string }) {
  const [answer, setAnswer] = useState<{ to: string; shown: string | undefined } | null>(null)
  useEffect(() => {
    const leave = new AbortController()
    void drawnApart(address, TILE_BOX, leave.signal, tellNobody).then((shown) => {
      if (!leave.signal.aborted) setAnswer({ to: address, shown })
    })
    return () => leave.abort()
  }, [address])
  if (answer?.to !== address) {
    return (
      <span className="my-shapes__wait">
        <Spinner size="sm" label="Drawing the picture" />
      </span>
    )
  }
  return answer.shown ? <img src={answer.shown} alt="" /> : null
}

function Picture({ shape }: { shape: OwnShape }) {
  const { body } = shape
  // A stored file's small picture, where its card has one: a picture's own, a file's page. Its first bytes are asked
  // for the pixels that a shape draws before the tile is handed it: one that breaks the bound leaves the tile empty.
  // A 3D model whose card bears no small picture shows its front as the stage holds it, where the stage has it.
  if ('file' in body) {
    const { preview } = body.file
    if (!preview) return <ModelFront shape={shape} />
    return brokenBeforeHanded(preview, MOST_PIXELS_OF_A_SHAPE) === null ? <img src={preview} alt="" /> : null
  }
  if ('imageSrc' in body) return <DrawnPicture address={body.imageSrc} />
  if ('parts' in body) return <FigurePicture parts={body.parts} fill={shape.fill ?? PLAIN} size={PICTURE} />
  const artwork = artworkFromText(body.artSvg)
  return artwork && <ArtIcon artwork={artwork} size={PICTURE} />
}

/** What the button of a tile says where the pointer rests on it: what a press adds, and how. */
function tileSays(name: string, shape: OwnShape): string {
  if (modelOf(shape.body)) return `Adds the 3D model ${nameInMarksWhole(name)} to the drawing`
  if ('file' in shape.body) return `Adds ${nameInMarksWhole(name)} to the drawing, with the file it names`
  return `Press, then press the drawing where ${nameInMarksWhole(name)} should stand. Enter adds it in the middle`
}

interface TileProps {
  shape: OwnShape
  /** The second thing a tile does, under it: keep the shape, or take it out of the kept ones. */
  also?: { label: string; run: () => void }
}

function Tile({ shape, also }: TileProps) {
  const name = shape.name || 'Unnamed'
  // A press of the pointer arms the shape for a press on the stage, as a tile of the rail does. Enter and Space
  // (a click that no pointer made) add it in the middle, so that the keys need no pointer. A shape that names a
  // stored file is added at once by either (`armOwnShape`).
  const add = (event: MouseEvent): void => {
    close()
    if (event.detail === 0) placeOwnShape(shape)
    else armOwnShape(shape)
  }
  return (
    <li className="my-shapes__tile">
      <button type="button" className="my-shapes__add" onClick={add} title={tileSays(name, shape)}>
        <span className="my-shapes__picture">
          <Picture shape={shape} />
        </span>
        <span className="my-shapes__name">{name}</span>
      </button>
      {also && (
        <Button size="sm" variant="ghost" onClick={also.run} aria-label={`${also.label}: ${name}`}>
          {also.label}
        </Button>
      )}
    </li>
  )
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="my-shapes__group" aria-label={title} onKeyDown={walkTiles}>
      <h3 className="my-shapes__title">{title}</h3>
      {children.length > 0 ? <ul className="my-shapes__tiles">{children}</ul> : <p className="my-shapes__empty">{empty}</p>}
    </section>
  )
}

/**
 * A pack of the workspace: a row with its count that opens on a press, and on a press alone, the only pack too:
 * reading a picture holds the page, so none of a pack's is read before a person asks for them. Open, it shows its
 * icons as tiles, as many as one request reads and one reading has time for, and "Show more" reads on. A group
 * that `opens` was asked for by the press that opened the list: it stands open as it comes, at the head of the
 * list, with the keyboard on its row.
 */
function PackGroup({ pack, title, opens }: { pack: Pack; title: string; opens: boolean }) {
  const [open, setOpen] = useState(opens)
  const group = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!opens) return
    group.current?.scrollIntoView({ block: 'start' })
    group.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [opens])
  const [tiles, setTiles] = useState(NO_TILES)
  const [busy, setBusy] = useState(false)
  // One reading at a time: a second press waits for the first, and so does an effect that development runs twice.
  const reading = useRef(false)
  const readOn = useCallback(
    (from: PackTiles): void => {
      if (reading.current) return
      reading.current = true
      setBusy(true)
      // A reading that throws ends as one that failed: the group says so and "Try again" reads on.
      void withMoreIcons(pack, from)
        .catch((): PackTiles => ({ ...from, failed: true }))
        .then((next) => {
          reading.current = false
          setTiles(next)
          setBusy(false)
        })
    },
    [pack],
  )
  const icons = pack.icons.length
  // The first tiles are read when a press opens the group.
  useEffect(() => {
    if (open && icons > 0 && tiles.asked === 0 && !tiles.failed) readOn(tiles)
  }, [open, icons, tiles, readOn])
  const says = tilesSay(tiles, busy)
  return (
    <section className="my-shapes__group" aria-label={title} onKeyDown={walkTiles} ref={group}>
      <h3 className="my-shapes__title">
        <button type="button" className="my-shapes__pack" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="my-shapes__mark" aria-hidden="true" />
          <span>{title}</span>{' '}
          <span className="my-shapes__count">{packBrings(pack)}</span>
        </button>
      </h3>
      {open && icons > 0 && (
        <>
          <ul className="my-shapes__tiles">
            {tiles.shapes.map((shape, index) => (
              <Tile key={index} shape={shape} />
            ))}
          </ul>
          {says && (
            <p className="my-shapes__empty" role="status">
              {says}
            </p>
          )}
          {tiles.asked < icons && (
            <Button size="sm" className="my-shapes__more" onClick={() => readOn(tiles)}>
              {tiles.failed ? 'Try again' : 'Show more'}
            </Button>
          )}
        </>
      )}
      {open && 'fromSaid' in pack && (
        <Suspense fallback={null}>
          <PackFromLine said={pack.fromSaid} className="my-shapes__from" />
        </Suspense>
      )}
      {open &&
        packSays(pack).map((sentence, index) => (
          <p key={index} className="my-shapes__empty">
            {sentence}
          </p>
        ))}
    </section>
  )
}

/**
 * The workspace's packs, under the shapes of one's own. Asked for at every opening of the list, so a pack copied
 * in since stands here with no restart, and its shapes are laid in the list of commands then; nothing on a page
 * whose server reads no packs. Under the packs, always:
 * the folder a pack is copied into, by its whole path, or in its place why no pack is read; and what the server
 * says of that folder itself.
 */
function Packs() {
  // Not asked yet (undefined), or asked and no list came (null).
  const [list, setList] = useState<PackList | null | undefined>(undefined)
  // The pack that this opening was asked to show; none where the menu or the command opened the list.
  const [shown] = useState(packToShow)
  useEffect(packWasShown, [])
  // Asked once an opening, also where development runs an effect twice.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void askPacks()
      .then((answered) => {
        setList(answered)
        return answered ? layCopiedShapes(answered) : undefined
      })
      // A list that could not be laid leaves the shapes as they were.
      .catch(() => undefined)
  }, [])
  if (list === undefined) return null
  // No list came from a server that reads packs: said, so that an empty place is not taken for "no pack".
  if (list === null) return packsAreMarked() ? <p className="my-shapes__empty">{PACKS_NOT_ANSWERED}</p> : null
  const { folder, packs, left, unread } = list
  return (
    <>
      {packs.map((pack) => (
        <PackGroup key={pack.id} pack={pack} title={packTitle(pack, packs)} opens={pack.id === shown} />
      ))}
      <p className="my-shapes__empty">{unread ?? (packs.length === 0 ? noPackYet(folder) : packsAreReadFrom(folder))}</p>
      {left.map((sentence, index) => (
        <p key={index} className="my-shapes__empty">
          {sentence}
        </p>
      ))}
    </>
  )
}

function MyShapes() {
  const doc = useDoc((s) => s.doc)
  const kept = useKept((s) => s.kept)
  const here = useMemo(() => ownShapesIn(doc), [doc])
  // Said here and not as a toast, which would lie over the title of this list.
  const [said, setSaid] = useState<Said | null>(null)
  return (
    <Dialog
      open
      onClose={close}
      title="My shapes"
      description="Drawings, figures, pictures, 3D models and files of your own. With the keys: the arrow keys and Tab move between them, Enter adds one in the middle, Esc closes."
      width={640}
      className="my-shapes"
    >
      <Group title="In this diagram" empty="No shape of your own here yet. Drag an SVG, a picture, a 3D model, a file or a shape written as parts onto the drawing.">
        {here.map((shape, index) => (
          <Tile key={index} shape={shape} also={isKept(kept, shape) ? undefined : { label: 'Keep', run: () => setSaid(keepShape(shape)) }} />
        ))}
      </Group>
      <Group title="Kept in this browser" empty={`Nothing is kept yet. Press Keep under a shape above, or select a shape of your own and choose “${KEEP_SHAPE}” in the list of commands (${shortcutLabel(FIND_A_COMMAND)}).`}>
        {kept.map((shape) => (
          <Tile key={shape.id} shape={shape} also={{ label: TAKE_OUT.short, run: () => setSaid(removeKept(shape)) }} />
        ))}
      </Group>
      <Packs />
      <p className="my-shapes__said" role="status" data-tone={said?.tone}>
        {said?.words}
      </p>
    </Dialog>
  )
}

/**
 * "My shapes…": the shapes of one's own in the open diagram, the ones kept in this browser and the icons of the
 * workspace's packs, each a tile that arms it for a press on the stage, or adds it at once by the keys. Mounted
 * only while it is open, so every opening reads the diagram and the packs as they are.
 */
export function MyShapesDialog() {
  const open = useUI((s) => s.dialog === 'myShapes')
  return open ? <MyShapes /> : null
}

import { lazy, Suspense, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { shownPath } from '../../api/connect'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { runCommand } from '../../commands/registry'
import { iconsKind } from '../../extend/icons/kind'
import { known, onKnownChanged } from '../../extend/known'
import { askPacks } from '../../extend/packs/client'
import type { Pack, PackList } from '../../extend/packs/client'
import { packsAreMarked } from '../../extend/packs/marked'
import { workspaceLabel } from '../../extend/workspace'
import { EVERY_SHIPPED_PACK } from '../../model/defaults'
import { Boundary } from '../Boundary'
import { EXTEND_GUIDE, EXTEND_GUIDE_TITLE } from '../extendGuide/guideCommand'
import { useConnect } from '../connect/store'
import { Button } from '../kit'
import { CopyLine } from '../kit/CopyLine'
import { layCopiedShapes } from '../myShapes/copiedShapes'
import { MY_SHAPES } from '../myShapes/kept'
import { packBrings, packNameOf } from '../myShapes/packs'
import { openInstall, openInstallWith, useInstallOpen } from '../packs/installOpen'
import { Fold } from './Fold'
import { ADD_A_PACK, ADD_A_SET, ADD_FROM_FILE, ADD_MORE, COMES_WITH, COPY_FOLDER, folderSays, ICON_SETS, INSTALL_FROM, INSTALL_FROM_ADDRESS, LOOK_AGAIN, LOOKING, MAKE_YOUR_OWN, NO_SERVER, NONE_YET, NOT_ANSWERED, PLACE_FROM, serverSays, shapesInPacks, shapesSay, SWITCHED_OFF, UPDATE, YOUR_PACKS, YOUR_SETS } from './packsWords'
import { PACKS_TAB } from './tabs'
import { TAB_PACKS } from './words'

/** The dialog that installs packs from an address: loaded when it is first opened. */
const InstallDialog = lazy(() => import('../packs/InstallDialog'))

/** The line that says where an installed pack is from: loaded when a pack first carries what the server said of it. Where it does not load, nothing is laid. */
const PackFromLine = lazy(() => import('../myShapes/PackFromLine').catch(() => ({ default: () => null })))

/** The packs that come with the app and hold a shape: a pack that brings an icon set alone holds none. */
const PACKS_OF_SHAPES = EVERY_SHIPPED_PACK.filter((pack) => pack.shapes.length > 0)

interface BlockProps {
  title: string
  /** The heading's id, where a list under it is named by it. */
  id?: string
  children: ReactNode
}

/** One of the tab's groups under its heading. */
function Block({ title, id, children }: BlockProps) {
  return (
    <div className="settings-packs__block">
      <h3 id={id} className="settings-packs__head">
        {title}
      </h3>
      {children}
    </div>
  )
}

interface RowProps {
  name: string
  /** What is said beside the name, in a list whose rows differ in it: what a pack holds; that an added icon set is switched off. */
  note?: string
  /** Where it lies: its folder's name; for an added icon set, what its file's name begins with. */
  where: string
  /** The id of the name, only where a button of the row is named by it. */
  nameId?: string
  /** What is said of it under the row. */
  children?: ReactNode
}

/** A row of words, not a control: what a thing is called, what is said of it, and where it lies. */
function Row({ name, note, where, nameId, children }: RowProps) {
  return (
    <li className="settings-packs__row">
      <span className="settings-packs__name" id={nameId}>
        {name}
      </span>
      {note && <span className="settings-packs__holds">{note}</span>}
      <code className="settings-packs__folder">{where}</code>
      {children}
    </li>
  )
}

/** A sentence of the tab that is no row's: a state, or the server's own words. */
function Says({ children }: { children: string }) {
  return <p className="settings-packs__says">{children}</p>
}

/** A line that ends in the button that does its last step. */
function Step({ says, children }: { says: string; children: ReactNode }) {
  return (
    <p className="settings-packs__step">
      <span>{says}</span>
      {children}
    </p>
  )
}

/** A group's folder as a line to copy: drawn from the home folder's sign, copied whole. */
function FolderLine({ folder }: { folder: string }) {
  const home = useConnect((s) => s.facts?.home ?? '')
  return <CopyLine text={folder} shown={shownPath(folder, home)} label={COPY_FOLDER} />
}

/**
 * What comes with the app, read from the lists that are compiled into the page: the icon sets in the order the
 * chooser of icon sets offers them, and behind a fold the packs of shapes, each with how many it holds. Over
 * them stands the folder that they lie in, where a server says it: `folder`.
 */
function ComesWith({ folder }: { folder?: string }) {
  const sets = useId()
  const shapes = PACKS_OF_SHAPES.reduce((sum, pack) => sum + pack.shapes.length, 0)
  return (
    <Block title={COMES_WITH}>
      {folder && <FolderLine folder={folder} />}
      <h4 id={sets} className="settings-packs__group">
        {ICON_SETS}
      </h4>
      <ul className="settings-packs__rows" aria-labelledby={sets}>
        {SHIPPED_SETS.map((set) => (
          <Row key={set.id} name={set.name} where={folderSays(set.id)} />
        ))}
      </ul>
      <Fold says={shapesInPacks(shapes, PACKS_OF_SHAPES.length)}>
        <ul className="settings-packs__rows">
          {PACKS_OF_SHAPES.map((pack) => (
            <Row key={pack.id} name={pack.name} note={shapesSay(pack.shapes.length)} where={folderSays(pack.id)} />
          ))}
        </ul>
      </Fold>
    </Block>
  )
}

/** What the server answered for the workspace's packs, and which asking it answers. */
interface Answer {
  to: number
  /** Its list; null where no list came. */
  list: PackList | null
}

/** The workspace's packs as the tab knows them, and the asking for them. */
interface Looked {
  /** The last list that came; null where none came; undefined before the first answer. */
  list: PackList | null | undefined
  /** The server is being asked. */
  looking: boolean
  /** Asks it again. */
  look: () => void
}

/**
 * The workspace's packs as the server says them. They are asked for each time the tab comes to show, at each
 * `look`, and once more while the tab shows when an install through the dialog wrote a pack, so that the row of
 * that pack says its new commit. Never as Settings opens: the dialog is opened for the mouse or the text size too. Each list that comes
 * is handed to the laying of the copied shapes, so that a pack copied in since stands in the list of commands, as
 * after "My shapes…". While an answer is on its way, what came before stays in sight.
 */
function usePacks(shown: boolean): Looked {
  /** How many times they were asked for. */
  const [asks, setAsks] = useState(0)
  const [wasShown, setWasShown] = useState(false)
  const wrote = useInstallOpen((s) => s.wrote)
  const [wroteThen, setWroteThen] = useState(wrote)
  const comesToShow = shown && !wasShown
  const aPackWasWritten = wrote !== wroteThen
  if (shown !== wasShown) setWasShown(shown)
  if (aPackWasWritten) setWroteThen(wrote)
  if (comesToShow || (shown && aPackWasWritten)) setAsks(asks + 1)
  const [answer, setAnswer] = useState<Answer>()
  // The server is asked once for each count, also where development runs an effect twice.
  const made = useRef(0)
  useEffect(() => {
    if (made.current === asks) return
    made.current = asks
    void askPacks()
      .then((list) => {
        setAnswer((was) => (was !== undefined && was.to > asks ? was : { to: asks, list }))
        return list ? layCopiedShapes(list) : undefined
      })
      // A list that could not be laid leaves the shapes as they were.
      .catch(() => undefined)
  }, [asks])
  return { list: answer?.list, looking: asks > 0 && answer?.to !== asks, look: () => setAsks((count) => count + 1) }
}

interface UpdateProps {
  /** The address that the pack came from, as the line that says so hands it on. */
  address: string
  /** The id that the name of the row bears while the button stands. */
  names: string
  /** Told whether the button stands. */
  stands: (does: boolean) => void
}

/**
 * The button after the line that says where a pack is from: it opens the dialog that installs, with the address
 * that the pack came from in its field. The server is asked nothing until a person looks there. A listener hears
 * its word and then the name of its row, by ids: no text of a pack is an attribute.
 */
function UpdateButton({ address, names, stands }: UpdateProps) {
  const own = useId()
  useEffect(() => {
    stands(true)
    return () => stands(false)
  }, [stands])
  return (
    <Button id={own} size="sm" className="settings-packs__update" aria-labelledby={`${own} ${names}`} onClick={() => openInstallWith(address)}>
      {UPDATE}
    </Button>
  )
}

/**
 * A pack of the workspace as a row; under it where it is from, for a pack of which the server said so, then
 * "Update…" where that address can be written again, and what the server says of it, whole. The button comes
 * with the chunk of the line, and the name of the row bears an id only while the button stands.
 */
function PackRow({ pack }: { pack: Pack }) {
  const name = useId()
  const [updates, setUpdates] = useState(false)
  return (
    <Row name={packNameOf(pack)} note={packBrings(pack)} where={folderSays(pack.id)} nameId={updates ? name : undefined}>
      {'fromSaid' in pack && (
        <Suspense fallback={null}>
          <PackFromLine said={pack.fromSaid} className="settings-packs__from" afterLine={(address) => <UpdateButton address={address} names={name} stands={setUpdates} />} />
        </Suspense>
      )}
      {serverSays(pack).map((sentence, index) => (
        <span key={index} className="settings-packs__why">
          {sentence}
        </span>
      ))}
    </Row>
  )
}

/**
 * The packs of the workspace: their folder as a line to copy, then a row a pack, or in the
 * rows' place why the server reads none; under them what the server says lies loose in the folder. "My shapes…",
 * where their icons are placed from, is offered only while a pack is listed.
 */
function YourPacks({ list }: Pick<Looked, 'list'>) {
  const head = useId()
  const packs = list && list.unread === null ? list.packs : []
  return (
    <Block title={YOUR_PACKS} id={head}>
      {list === null && <Says>{NOT_ANSWERED}</Says>}
      {list && (
        <>
          <FolderLine folder={list.folder} />
          {packs.length > 0 ? (
            <ul className="settings-packs__rows" aria-labelledby={head}>
              {packs.map((pack) => (
                <PackRow key={pack.id} pack={pack} />
              ))}
            </ul>
          ) : (
            <Says>{list.unread ?? NONE_YET}</Says>
          )}
          {list.left.map((sentence, index) => (
            <Says key={index}>{sentence}</Says>
          ))}
          {packs.length > 0 && (
            <Step says={PLACE_FROM}>
              <Button size="sm" onClick={() => runCommand('insert.myShapes')}>
                {MY_SHAPES}
              </Button>
            </Step>
          )}
        </>
      )}
    </Block>
  )
}

/**
 * The icon sets that a person added (File, Extensions): a group that is in the page only while there is one. A
 * row a set: its name, that it is switched off where it is, and its id, which its file's name begins with. Over
 * the rows stands the folder that the workspace keeps them in, where a server says it (`folder`) and what was
 * added is kept there: a page that keeps it itself has no folder to name.
 *
 * The sets are read from the app's own list of extensions, which is loaded as the app starts. What follows that
 * list for File, Extensions (../extend/follow.ts) is loaded with a person's first extension, and would be
 * loaded at every start if this tab named it.
 */
function YourSets({ folder }: { folder?: string }) {
  const head = useId()
  const sets = useSyncExternalStore(onKnownChanged, known).flatMap(({ extension }) => (extension?.kind === iconsKind.id && extension.accepted ? extension : []))
  if (sets.length === 0) return null
  return (
    <Block title={YOUR_SETS} id={head}>
      {folder && workspaceLabel() !== null && <FolderLine folder={folder} />}
      <ul className="settings-packs__rows" aria-labelledby={head}>
        {sets.map((set) => (
          <Row key={set.id} name={set.name} note={set.on ? undefined : SWITCHED_OFF} where={set.id} />
        ))}
      </ul>
    </Block>
  )
}

/**
 * How to add more, each way a line that ends in the button that does its last step. The ways of a pack end at
 * the server, so they are left out on a page that has none: `packs` is given only where one is. The first of
 * them opens a dialog over Settings, which takes the address of a folder of packs. The last line leads to the
 * dialog that says how a pack or an icon set is made: it needs no server, and opens in place of Settings.
 */
function AddMore({ packs }: { packs?: Pick<Looked, 'looking' | 'look'> }) {
  const installs = useInstallOpen((s) => s.open)
  return (
    <Block title={ADD_MORE}>
      {packs && (
        <Step says={INSTALL_FROM}>
          <Button size="sm" onClick={openInstall}>
            {INSTALL_FROM_ADDRESS}
          </Button>
        </Step>
      )}
      {packs && installs && (
        <Boundary name="Install packs">
          <Suspense fallback={null}>
            <InstallDialog />
          </Suspense>
        </Boundary>
      )}
      {packs && (
        <Step says={ADD_A_PACK}>
          {/* Greyed and not switched off while the server is asked: a button switched off under the hand drops the keyboard to the page. */}
          <Button size="sm" aria-disabled={packs.looking || undefined} onClick={() => !packs.looking && packs.look()}>
            {packs.looking ? LOOKING : LOOK_AGAIN}
          </Button>
        </Step>
      )}
      <Step says={ADD_A_SET}>
        <Button size="sm" onClick={() => runCommand('extend.addFile')}>
          {ADD_FROM_FILE}
        </Button>
      </Step>
      <Step says={MAKE_YOUR_OWN}>
        <Button size="sm" onClick={() => runCommand(EXTEND_GUIDE)}>
          {EXTEND_GUIDE_TITLE}
        </Button>
      </Step>
    </Block>
  )
}

/** The tab on a page that a server which reads packs handed out: what comes with the app under the folder that server says, the workspace's packs, the added icon sets, and both ways to add. */
function OfWorkspace({ shown }: { shown: boolean }) {
  const { list, looking, look } = usePacks(shown)
  return (
    <>
      <ComesWith folder={list?.shipped} />
      <YourPacks list={list} />
      <YourSets folder={list?.extensions} />
      <AddMore packs={{ looking, look }} />
    </>
  )
}

/**
 * The tab "Packs" of Settings: which icon sets and packs of shapes the app has, which packs and icon sets a
 * person added, each by name and where it lies, and how to add more. It holds no setting, so it is no part of
 * the list (./parts.ts) and the dialog's foot has nothing of it to reset. `shown` says whether the tab is the
 * one that shows.
 */
export function PacksTab({ shown }: { shown: boolean }) {
  return (
    <section className="settings-packs" aria-label={TAB_PACKS} data-settings-part={PACKS_TAB}>
      {packsAreMarked() ? (
        <OfWorkspace shown={shown} />
      ) : (
        <>
          <ComesWith />
          <Block title={YOUR_PACKS}>
            <Says>{NO_SERVER}</Says>
          </Block>
          <YourSets />
          <AddMore />
        </>
      )}
    </section>
  )
}

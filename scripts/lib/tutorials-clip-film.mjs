// The film of a tutorial's task as the recorder makes it (./tutorials-clip.mjs, ../record-tutorial-clips.mjs): its
// form (its size in the file and on the card, how many pictures a second, its pace) and the rule of which part of
// the window it shows. Nothing is imported here and no page is touched, so that a unit test holds the rule and the
// sizes the card's sheet shows the film at (src/tutorials/clipFilm.test.ts).

/**
 * The film, the same for every task: its size in the file and on the card, how many pictures a second, and its
 * pace in milliseconds (a rest, each act, what the app does in answer, a rest; then the card plays it again).
 * A change here changes every picture: raise CLIP_FORM of src/tutorials/clips.ts with it.
 */
export const FILM = {
  width: 384,
  height: 216,
  /** How wide the card shows it, one pixel a point: what a cap's letters and the pointer are sized for. */
  shown: 192,
  fps: 10,
  /** Before the first act, and after the app has answered the last. */
  rest: 600,
  end: 1200,
  /** Between two acts. */
  between: 600,
  /** The longest the app's answer is waited for: a run is not waited out. */
  answer: 2500,
  /** A typed text goes down within this, whatever its length. */
  typed: 2000,
  /** The pointer's glide to what it presses, and how long it holds the press. */
  glide: 700,
  press: 150,
}

/** The part of the window a film shows: never narrower than this (nothing is magnified), and no wider than that (one to one in the file). */
const LEAST = FILM.shown
const MOST = FILM.width
/** Room round what a film is about, in the window's px. */
const MARGIN = 16

const unionOf = (boxes) => ({ left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) })

/** The least width, in steps of 16 px so that 16 to 9 is whole pixels, that holds a box with its margin. */
function widthFor(box) {
  const wide = Math.max(box.right - box.left + 2 * MARGIN, ((box.bottom - box.top + 2 * MARGIN) * FILM.width) / FILM.height)
  return Math.ceil(wide / 16) * 16
}

/** A part of the window, 16 to 9 and `width` wide, round the middle of a box, moved inside the window where it would leave it. */
function partRound(box, width, win) {
  const wide = Math.min(width, Math.floor(win.width / 16) * 16, Math.floor(((win.height * FILM.width) / FILM.height) / 16) * 16)
  const height = (wide * FILM.height) / FILM.width
  const x = Math.round(Math.min(Math.max((box.left + box.right) / 2 - wide / 2, 0), win.width - wide))
  const y = Math.round(Math.min(Math.max((box.top + box.bottom) / 2 - height / 2, 0), win.height - height))
  return { x, y, width: wide, height }
}

/** The head of a box, as much of it as the file shows one to one with its margin: the box itself where that is all of it. */
const headOf = (box) => ({ ...box, right: Math.min(box.right, box.left + MOST - 2 * MARGIN), bottom: Math.min(box.bottom, box.top + (MOST * FILM.height) / FILM.width - 2 * MARGIN) })

/** The part round a box with its margin, within the bound: never narrower than the card shows it, never wider than the file. */
const partWithin = (box, win) => partRound(box, Math.min(MOST, Math.max(LEAST, widthFor(box))), win)

/** Whether two boxes are one place of the window, to the pixel. */
const samePlace = (one, other) => ['left', 'top', 'right', 'bottom'].every((side) => Math.abs(one[side] - other[side]) < 1)

/** Whether two boxes lie over each other. */
const meet = (one, other) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom

/** The part that holds these boxes whole with their margin, however wide: the bound of the file gives way. */
const partOfAll = (boxes, win) => partRound(unionOf(boxes), Math.max(LEAST, widthFor(unionOf(boxes))), win)

/** The box of a part of the window. */
const boxOf = (part) => ({ left: part.x, top: part.y, right: part.x + part.width, bottom: part.y + part.height })

/** The least part of the film's shape that holds two parts whole: wider than the file where the file cannot show both one to one. */
function partOfBoth(one, other, win) {
  const both = unionOf([boxOf(one), boxOf(other)])
  const wide = Math.ceil(Math.max(both.right - both.left, ((both.bottom - both.top) * FILM.width) / FILM.height) / 16) * 16
  return partRound(both, wide, win)
}

/** What is kept of the stage with the field an act typed into, where a shape is in the film and both fit in the file one to one; else what is kept. */
function withField(kept, shapes, typed) {
  const both = typed && shapes.length > 0 ? unionOf([kept, typed]) : null
  return both && widthFor(both) <= MOST ? both : kept
}

/**
 * The part of the window a task's film shows, from what its rehearsal saw (`rehearse`); pure, and no list by
 * task. Always 16 to 9; never narrower than the card shows it and never wider than the file, with two cases
 * where that bound gives way.
 *
 * Before all others, a task whose acts run one command by its key over and over, the mark on another shape after
 * each (`seen.walked`): every shape the mark stood on, with a margin, however small that makes them: the walk
 * of the mark is the task.
 * A task that changed the view and nothing else (it zoomed, or went flat or to 3D: no shape changed, no run):
 * the whole drawing with a margin, however small that makes it: that gesture is the whole drawing's.
 * Else, on the stage: the shapes the task changed with the shape the ring stood round; where those are wider
 * than the bound, what the task is about: the shape that was in hand as it began, where it stood then (a task done
 * from a menu has its ring on the menu, and a view that slides for a new shape puts another shape where the first
 * changed one ends); with none in hand the ringed shape, else the first of them. Where the shape in hand still
 * stands on the place it stood on as the task ends (`seen.inHandAfter` lies over `seen.inHand`: the view slid
 * less than a shape, or not at all), that place shows nothing of the answer: the other changed shapes. With
 * the field an act typed a text into (`seen.typed`: the name under a shape that came), where what is kept and
 * that field fit in the file one to one. For a run that the task began or
 * stepped with its ring round no shape: the two shapes the work goes between first, and where both do not fit, the
 * way between them.
 * A task that made, marked or turned a connector and named, moved or made no shape (`seen.joined`: the shapes at
 * the ends of those connectors), with its ring round no shape: those shapes whole, however wide, so that the
 * connector between them is in the picture; the shapes that lost the mark as their connectors took it stand at
 * those ends. A changed shape that stands at no such end keeps the film with the shapes.
 * A task whose shapes are others in their layer alone, on a flat stage, where nothing of them looks any other
 * (`seen.turned`: the words that turned in a part of the window round the stage, far from the ring, with the
 * words on their lines), its ring round no shape: those words, from their head: the rows of a list say it.
 * A task that took layers off the stage for a while (`seen.away`: between two of its acts the stage was cut at
 * another layer than as the task began, and the cut is as it began as the task ends), its ring round no shape:
 * every shape with a margin, however small that makes them, so that what stayed is seen beside what went.
 * A task that changed no shape and opened a window over the app that is gone as the task ends (`seen.opened`):
 * that window from its head, one to one, so that its words read; the window is what the task shows, wherever
 * the ring stands.
 * A task that changed none of these: what the ring stood round, with the words that came to the part of the
 * window its ring stood in (`seen.beside`), from their head: where its ring is on a button that does the same as
 * its key or its row of the list of commands, what the command answers is written beside that button.
 * A task that changed no shape and turned the words inside what its ring stood round (a part of the window that
 * names what is in hand): what the ring stood round, though the task stepped a run or moved the view.
 * A run that the task began or stepped with its ring round a shape: that shape is what the task is done to. The
 * part holds it whole, with the shapes the task changed where all fit in the file one to one, else it alone,
 * whatever shape was in hand.
 * Before all of these, a task that changed no shape, whose ring stood round none, and that turned what the open
 * view's card says (the card came, or says another thing): those words, from their head where they are taller
 * than the file. The card is where such a task is answered, whatever its ring stood round and whether a run began.
 * And before that, a task that changed no shape, whose ring stood round none, and of which an act typed a text
 * into a field (`seen.typed`; the field of the list of commands is none): the field that held the keyboard, from
 * its head where it is larger than the file, so that the typed words are seen to come.
 */
export function partFilmed(seen) {
  if ((seen.walked ?? []).length > 1) return partOfAll(seen.walked, seen.window)
  const ringedShape = seen.ringed.shape && seen.ringed.box ? seen.ringed.box : null
  const offShapes = !ringedShape && seen.changed.length === 0
  if (offShapes && seen.typed) return partWithin(headOf(seen.typed), seen.window)
  if (offShapes && seen.said.length > 0) return partWithin(headOf(unionOf(seen.said)), seen.window)
  if (!ringedShape && (seen.turned ?? []).length > 0) return partWithin(headOf(unionOf(seen.turned)), seen.window)
  if (!ringedShape && seen.away && seen.all.length > 0) return partOfAll(seen.all, seen.window)
  const atRing = seen.ringTurned && offShapes
  const betweenFirst = seen.run && !atRing && !ringedShape
  const shapes = betweenFirst ? seen.first : [...seen.changed, ...(ringedShape ? [ringedShape] : [])]
  if (!atRing && shapes.length === 0 && seen.view && seen.all.length > 0) return partOfAll(seen.all, seen.window)
  const ends = !atRing && !ringedShape && !betweenFirst ? (seen.joined ?? []) : []
  if (ends.length > 0 && seen.changed.every((one) => ends.some((end) => samePlace(end, one)))) return partOfAll(ends, seen.window)
  if (seen.opened && !atRing && shapes.length === 0) return partWithin(headOf(seen.opened), seen.window)
  const beside = !atRing && shapes.length === 0 && seen.ringed.box ? (seen.beside ?? []) : []
  if (beside.length > 0) return partWithin(headOf(unionOf([seen.ringed.box, ...beside])), seen.window)
  const about = shapes.length > 0 ? shapes : seen.ringed.box ? [seen.ringed.box] : seen.all
  const whole = unionOf(about)
  if (widthFor(whole) <= MOST || betweenFirst) return partWithin(withField(whole, shapes, seen.typed), seen.window)
  const inHand = seen.run ? null : seen.inHand
  const stayed = inHand && seen.inHandAfter && meet(inHand, seen.inHandAfter)
  const others = stayed ? about.filter((box) => !samePlace(box, seen.inHandAfter)) : []
  return partWithin(withField(others.length > 0 ? unionOf(others) : (inHand ?? ringedShape ?? about[0]), shapes, seen.typed), seen.window)
}

/** Whether a rehearsal saw nothing that a picture of the window could show once the list of commands had closed. */
const stillAfter = (seen) =>
  seen.changed.length === 0 && seen.said.length === 0 && [seen.beside, seen.joined, seen.walked, seen.turned].every((some) => (some ?? []).length === 0) && !seen.view && !seen.run && !seen.ringTurned && !seen.typed && !seen.opened && !seen.away

/**
 * What a task's film shows, in turn: the parts of the window, from what its rehearsal saw. Pure, and no list by
 * task: the rehearsal says what happened.
 *
 * A task of which no act went through the list of commands: the one part of `partFilmed`.
 * A task that went through the list (`seen.list`: the list's field and its rows as they stood open with the
 * command's title typed, or with the word that an act of the lesson typed into it): from the first picture until the list has closed, the place of the list's head, from its
 * top left corner, where its field and the words of its rows begin, one to one; so the cap of the list's key is
 * seen where the list then comes. From the moment the list has closed: the part of `partFilmed`, where the app
 * answers. The film cuts from the one to the other, with no glide and nothing magnified. Where the file shows both
 * one to one, the film is that one part and has no cut. Where the rehearsal saw nothing change once the list had
 * closed (the command is answered where no picture of the window shows it), the film is the list alone: the word
 * typed and the row that it finds.
 */
export function filmShows(seen) {
  const answer = partFilmed(seen)
  if (!seen.list) return [answer]
  const list = partWithin(headOf(seen.list), seen.window)
  if (stillAfter(seen)) return [list]
  const both = partOfBoth(list, answer, seen.window)
  return both.width <= MOST ? [both] : [list, answer]
}

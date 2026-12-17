import { TriangleAlert } from 'lucide-react'
import { NAME } from '../../name.mjs'
import type { ExportFormat } from '../index'
import { formatEntry } from './formats'
import { MoviePanel } from './moviePanel'
import { DrawingOptions, ModelOptions, PagesOptions, PictureOptions, ResultsClipOptions, StoryClipOptions, VideoOptions } from './panels'
import { Preview } from './Preview'
import { entryTitle, formatOf, hiddenHereNote, leadSentence, outputSummary, previewPlan, whatOf } from './settings'
import type { ExportContext, ExportSettings } from './settings'
import { TextPreview } from './TextPreview'

/** What you get, in a sentence or two: the part a one-line description in the list has no room for. Empty where the row says it all. */
const LEAD: Record<ExportFormat, string> = {
  png: 'A picture of exactly what the stage shows, without the grid, handles and other editing marks.',
  jpeg: '',
  webp: 'The same picture as PNG in a smaller file, for web pages.',
  svg: 'The diagram drawn flat, seen from above, as vector artwork: it stays sharp at any size and opens in Figma, Illustrator or a browser.',
  pptx: 'Editable slides: names, connectors and basic shapes are real PowerPoint shapes you can keep working on. Picture shapes arrive as pictures.',
  pdf: '',
  mp4: 'It plays in PowerPoint, Keynote and chat apps, and on any phone.',
  webm: '',
  gif: 'A short animation that loops by itself wherever a picture can go: chat, wikis, README files.',
  glb: 'The diagram as a 3D model. Put it on a slide in PowerPoint or Keynote and turn it there, or open it in Blender.',
  json: `The whole diagram with nothing left out, including the diagrams inside its shapes. Open it again in ${NAME.display}, keep it under version control or read it with a script.`,
  // Not a format of the diagram: what is exported as text says what it is itself (`leadSentence`).
  md: '',
}

export interface OptionsPanelProps {
  settings: ExportSettings
  context: ExportContext
  /** What went wrong with the last attempt, shown until something changes. */
  error: string | null
  /** Why Export rests, if it does. */
  rests: string | undefined
  /** Why the format in hand cannot be made here, if it cannot: said quietly while nothing else is to be said in red. */
  unavailable: string | undefined
  /** An export is running: no new previews. */
  busy: boolean
}

/**
 * The right-hand side of the dialog: what the chosen format is, how it will look, and its options.
 *
 * For an entry other than the diagram (AI factory, "What to export") it is headed by what the export is of, the
 * scenario in hand or the whole factory, and by what will be made, said before it is made: "12 steps, about
 * 1 min 20 s, 1920 × 1080", "14 slides". Text has no options: its first lines are shown as they will be written.
 */
export function OptionsPanel({ settings, context, error, rests, unavailable, busy }: OptionsPanelProps) {
  const what = whatOf(settings, context)
  const format = formatOf(settings, context)
  const entry = formatEntry(format, what)
  const { kind } = entry
  // Red is for what stops Export: the last attempt that failed, or why the button rests. The reason of a format
  // in hand that is not ticked stops nothing, and is said in the grey of the sentence under it.
  const problem = error ?? rests
  const title = entryTitle(settings, context)
  const summary = what === 'diagram' ? '' : outputSummary(settings, context)
  const lead = what === 'diagram' ? LEAD[format] : leadSentence(settings, context)
  const hiddenHere = what === 'diagram' ? hiddenHereNote(context, kind) : undefined
  return (
    <div className="xd__options" role="group" aria-label={`${entry.name} options`}>
      {problem && (
        <p className="xd__error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden />
          <span>{problem}</span>
        </p>
      )}
      {!problem && unavailable && (
        <p className="xd__lead" data-unavailable>
          {unavailable}
        </p>
      )}
      {what !== 'diagram' && (title || summary) && (
        <div className="xd__about">
          {title && <span className="xd__about-title">{title}</span>}
          {summary && (
            <span className="xd__about-summary" data-summary>
              {summary}
            </span>
          )}
        </div>
      )}
      {lead && <p className="xd__lead">{lead}</p>}
      {hiddenHere && (
        <p className="xd__lead" data-hidden-here={context.hiddenHere}>
          {hiddenHere}
        </p>
      )}
      {what !== 'diagram' && kind === 'text' ? <TextPreview what={what} paused={busy} /> : <Preview plan={previewPlan(settings, context)} paused={busy} />}
      {what === 'diagram' && kind === 'picture' && <PictureOptions format={format} context={context} />}
      {what === 'diagram' && kind === 'drawing' && <DrawingOptions format={format} context={context} />}
      {what === 'diagram' && kind === 'pages' && <PagesOptions format={format} context={context} />}
      {what === 'diagram' && kind === 'video' && <VideoOptions format={format} context={context} />}
      {what === 'diagram' && kind === 'model' && <ModelOptions />}
      {what === 'story' && kind === 'video' && <StoryClipOptions format={format} context={context} />}
      {what === 'movie' && kind === 'video' && <MoviePanel format={format} />}
      {what === 'results' && kind === 'picture' && <PictureOptions format={format} context={context} run={false} />}
      {what === 'results' && kind === 'video' && <ResultsClipOptions format={format} context={context} />}
    </div>
  )
}

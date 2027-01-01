import { nameInMarksWhole } from '../../api/labelSaid'
import { NAME } from '../../name.mjs'
import { useDoc } from '../../store/docStore'
import { Field, NumberField, Segmented, Select, Slider, Switch } from '../../ui/kit'
import { isSlowFormat } from '../index'
import type { ExportFormat } from '../index'
import { VIDEO_DEFAULTS } from '../video'
import { BackgroundField } from './BackgroundField'
import {
  CAMERA_TURNS,
  cameraMove,
  cameraMoveChoice,
  canUnfold,
  DIVE_LABEL,
  DIVE_MOVE,
  diveHint,
  divesLayers,
  DURATION_STEP,
  GIF_RATES,
  GIF_SIZES,
  includesView,
  MAX_CUSTOM_SIDE,
  MAX_DURATION,
  MAX_QUALITY,
  MIN_CUSTOM_SIDE,
  MIN_DURATION,
  MIN_QUALITY,
  nameChoice,
  namesFile,
  outOfSightNote,
  PAGE_SIZES,
  PICTURE_SCALES,
  PICTURE_SHAPES,
  pictureSize,
  QUALITY_STEP,
  rangeWords,
  rateNote,
  RECORD_SPEEDS,
  recordedSpeed,
  recordingWords,
  recordKind,
  showsFlow,
  speedFits,
  stepRanges,
  storySteps,
  unfoldsLayers,
  useExportSettings,
  VIDEO_RATES,
  VIDEO_SIZES,
  videoRate,
  videoSizePreset,
} from './settings'
import type { ExportContext, RecordChoice } from './settings'

/** The options of each kind of format. Every control writes straight to the remembered settings. */

export interface PanelProps {
  format: ExportFormat
  context: ExportContext
}

/**
 * AI factory: the two choices about the run that every format drawn from the stage has. Leaving the run out
 * shows the diagram alone; the scenario's name can go into the file's name. Nothing in Basic.
 * `drawn`: false when the file has no picture of the stage in it at all, so there is no run to leave out.
 */
function RunFields({ context, drawn = true, what = 'picture' }: { context: ExportContext; drawn?: boolean; what?: 'picture' | 'clip' }) {
  const format = useExportSettings((s) => s.format)
  const run = useExportSettings((s) => s.run)
  const patch = useExportSettings((s) => s.patchRun)
  if (!context.factory) return null
  const bare = run.hidden || !drawn
  return (
    <>
      <Field
        label="Without the run"
        hint={
          !drawn
            ? 'Only the picture of the view shows the run. The pages after it are the diagram alone.'
            : run.hidden
              ? 'The diagram alone: no work, nothing on the shapes, no callouts and no caption.'
              : what === 'clip'
                ? 'The run is in the clip: the work, what the shapes show, the callouts and the caption.'
                : 'The run is in the picture as it stands: the work, what the shapes show, the callouts and the caption.'
        }
      >
        <Switch checked={bare} disabled={!drawn} onChange={(hidden) => patch({ hidden })} />
      </Field>
      <Field
        label="Scenario in the file name"
        hint={bare ? 'Nothing of the scenario is in the file.' : `The scenario in hand is ${nameInMarksWhole(context.factory.scenario)}.`}
      >
        <Switch
          checked={!bare && namesFile({ format, run }, context)}
          disabled={bare}
          onChange={(on) => patch(nameChoice(format, on, { run }, context))}
        />
      </Field>
    </>
  )
}

/**
 * AI factory: what a clip records of the run, said in a sentence under the choice, and how. The scenario step
 * by step (the steps and their words, resting on each as Play does), the run in time (all of it, or from the
 * playhead), or the run standing as it is.
 */
function RecordFields({ context }: { context: ExportContext }) {
  const run = useExportSettings((s) => s.run)
  const patch = useExportSettings((s) => s.patchRun)
  if (!context.factory) return null
  const kind = recordKind({ run }, context)
  // What Play shows in the view that is open: the way back to it stays on the list once another was chosen.
  const asPlayed = context.factory.motion === 'beats' ? 'As the view plays: step by step' : 'As the view plays: in time'
  const ways: Array<{ value: RecordChoice; label: string }> = [
    { value: 'auto', label: asPlayed },
    { value: 'steps', label: 'The scenario, step by step' },
    { value: 'time', label: 'The run in time' },
    { value: 'still', label: 'The run as it stands' },
  ]
  return (
    <>
      <Field label="Record" hint={recordingWords({ run }, context)}>
        {run.hidden ? (
          // The run is left out: the list names that, not a way of recording that is not in the clip.
          <Select disabled value="none" onChange={() => undefined} options={[{ value: 'none', label: 'Nothing of the run' }]} />
        ) : (
          <Select value={run.record} onChange={(record) => patch({ record })} options={ways} />
        )}
      </Field>
      {kind === 'time' && (
        <Field label="From">
          <Segmented
            fill
            value={run.stretch}
            onChange={(stretch) => patch({ stretch })}
            options={[
              { value: 'whole', label: 'The start' },
              { value: 'playhead', label: 'The playhead' },
            ]}
          />
        </Field>
      )}
      {(kind === 'steps' || kind === 'time') && (
        <Field label="Speed">
          <Segmented
            fill
            // The speed the clip is played at; one at which it would be longer than two minutes cannot be chosen.
            value={String(recordedSpeed({ run }, context))}
            onChange={(speed) => patch({ speed: Number(speed) })}
            options={RECORD_SPEEDS.map((speed) => ({ value: String(speed), label: `${speed}×`, disabled: !speedFits(speed, { run }, context) }))}
          />
        </Field>
      )}
    </>
  )
}

/** `run: false` leaves the two choices about the run out: a picture of the results is the run. */
export function PictureOptions({ format, context, run = true }: PanelProps & { run?: boolean }) {
  const picture = useExportSettings((s) => s.picture)
  const patch = useExportSettings((s) => s.patchPicture)
  const size = pictureSize(picture, context)
  const readout = `${size.width} × ${size.height} pixels${size.limited ? `, the largest picture ${NAME.display} can render here` : ''}`
  const framingHint = [
    picture.framing === 'fit' ? 'The same angle, zoomed so the whole diagram fills the picture.' : undefined,
    outOfSightNote(context, 'picture'),
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className="xd__fields">
      <Field label="Proportions">
        <Select
          value={picture.shape}
          onChange={(shape) => patch({ shape })}
          options={PICTURE_SHAPES.map((shape) => ({ value: shape.id, label: shape.label }))}
        />
      </Field>
      {picture.shape === 'custom' ? (
        <Field label="Size" hint={size.limited ? readout : undefined}>
          <NumberField
            label="W"
            value={picture.width}
            min={MIN_CUSTOM_SIDE}
            max={MAX_CUSTOM_SIDE}
            step={10}
            precision={0}
            suffix="px"
            onChange={(width) => patch({ width })}
          />
          <NumberField
            label="H"
            value={picture.height}
            min={MIN_CUSTOM_SIDE}
            max={MAX_CUSTOM_SIDE}
            step={10}
            precision={0}
            suffix="px"
            onChange={(height) => patch({ height })}
          />
        </Field>
      ) : (
        <Field label="Size" hint={readout}>
          <Segmented
            fill
            value={String(picture.scale)}
            onChange={(scale) => patch({ scale: Number(scale) })}
            options={PICTURE_SCALES.map((scale) => ({ value: String(scale), label: `${scale}×` }))}
          />
        </Field>
      )}
      <Field label="Framing" hint={framingHint || undefined}>
        <Select
          value={picture.framing}
          onChange={(framing) => patch({ framing })}
          options={[
            { value: 'view', label: 'As the view' },
            { value: 'fit', label: 'Fit the diagram' },
          ]}
        />
      </Field>
      {run && <RunFields context={context} />}
      <BackgroundField format={format} />
      {format === 'jpeg' && (
        <Field label="Quality">
          <Slider
            value={picture.quality}
            min={MIN_QUALITY}
            max={MAX_QUALITY}
            step={QUALITY_STEP}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(quality) => patch({ quality })}
          />
        </Field>
      )}
    </div>
  )
}

export function DrawingOptions({ format }: PanelProps) {
  const embedFont = useExportSettings((s) => s.drawing.embedFont)
  const patch = useExportSettings((s) => s.patchDrawing)
  return (
    <div className="xd__fields">
      <BackgroundField format={format} />
      <Field label="Include the font" hint="Keeps the text looking the same on computers that do not have the label font.">
        <Switch checked={embedFont} onChange={(on) => patch({ embedFont: on })} />
      </Field>
    </div>
  )
}

export function PagesOptions({ format, context }: PanelProps) {
  const pages = useExportSettings((s) => s.pages)
  const patch = useExportSettings((s) => s.patchPages)
  const slide = format === 'pptx'
  const oneLayer = context.visibleLayers < 2
  const inside = context.diagramsInside
  const insideHint =
    inside === 0
      ? 'No shape in this diagram opens into a diagram of its own.'
      : inside === 1
        ? `Adds the diagram that opens from a shape in this one, on its own ${slide ? 'slides' : 'pages'}.`
        : `Adds the ${inside} diagrams that open from shapes in this one, each on its own ${slide ? 'slides' : 'pages'}.`
  return (
    <div className="xd__fields">
      <Field
        label="Picture of the view"
        hint={[
          context.viewMode === '3d'
            ? `The first ${slide ? 'slide' : 'page'} shows the view as it looks right now.`
            : `The 2D view is the same picture as the ${slide ? 'slide' : 'page'} that follows. Switch to the 3D view to open with a picture of the stack.`,
          outOfSightNote(context, 'picture'),
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Switch checked={includesView(pages, context)} onChange={(includeView) => patch({ includeView })} />
      </Field>
      <Field
        label={slide ? 'A slide for each layer' : 'A page for each layer'}
        hint={oneLayer ? 'This diagram shows one layer, so there is nothing to split.' : undefined}
      >
        <Switch checked={pages.perLayer && !oneLayer} disabled={oneLayer} onChange={(perLayer) => patch({ perLayer })} />
      </Field>
      <Field label="Include the diagrams inside shapes" hint={insideHint}>
        <Switch
          checked={pages.includeSubDiagrams && inside > 0}
          disabled={inside === 0}
          onChange={(includeSubDiagrams) => patch({ includeSubDiagrams })}
        />
      </Field>
      {!slide && (
        <Field label="Page size">
          <Select
            value={pages.pageSize}
            onChange={(pageSize) => patch({ pageSize })}
            options={PAGE_SIZES.map((size) => ({ value: size.id, label: size.label }))}
          />
        </Field>
      )}
      <RunFields context={context} drawn={includesView(pages, context)} />
      <BackgroundField format={format} />
    </div>
  )
}

export function VideoOptions({ format, context }: PanelProps) {
  const video = useExportSettings((s) => s.video)
  const run = useExportSettings((s) => s.run)
  const patch = useExportSettings((s) => s.patchVideo)
  // AI factory: a clip records the playback and is as long as that takes; the data flow is Basic's.
  const kind = recordKind({ run }, context)
  const records = kind === 'steps' || kind === 'time'
  const gif = format === 'gif'
  const sizes = gif ? GIF_SIZES : VIDEO_SIZES
  const rates = gif ? GIF_RATES : VIDEO_RATES
  const flat = context.viewMode !== '3d'
  const dives = divesLayers(video, context)
  const cameraHint = flat
    ? 'The 2D view looks straight down. Switch to the 3D view to turn around the diagram or dive through its layers.'
    : dives
      ? diveHint(context)
      : context.canDive
        ? outOfSightNote(context, 'clip')
        : 'A dive needs at least two visible layers with space between them.'
  const unfoldHint =
    context.visibleLayers < 2
      ? 'Needs at least two visible layers.'
      : flat
        ? 'Seen from straight above the layers do not move. Switch to the 3D view to unfold them.'
        : dives
          ? 'The stack stays open while the camera dives through it.'
          : context.outOfSight > 0
            ? 'The stack opens up from flat as the clip begins, and the layers below go out of sight as it opens, as they are on the stage now.'
            : 'The stack opens up from flat as the clip begins.'
  return (
    <div className="xd__fields">
      <Field label="Size">
        <Select
          value={videoSizePreset(format, video).id}
          onChange={(id) => patch(gif ? { gifSize: id } : { size: id })}
          options={sizes.map((size) => ({ value: size.id, label: size.label }))}
        />
      </Field>
      <RecordFields context={context} />
      {!records && (
        <Field label="Length">
          <Slider
            value={video.duration}
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={DURATION_STEP}
            format={(value) => `${value} s`}
            onChange={(duration) => patch({ duration })}
          />
        </Field>
      )}
      <Field label="Frames a second" hint={rateNote({ format, video, run }, context)}>
        <Segmented
          fill
          value={String(videoRate(format, video))}
          onChange={(rate) => patch(gif ? { gifFps: Number(rate) } : { fps: Number(rate) })}
          options={rates.map((rate) => ({ value: String(rate), label: String(rate) }))}
        />
      </Field>
      <Field label="Camera" hint={cameraHint}>
        <Select
          disabled={flat}
          value={cameraMove(video, context, records)}
          onChange={(move) => patch(cameraMoveChoice(move))}
          options={[
            ...CAMERA_TURNS.map((turn) => ({ value: String(turn.degrees), label: turn.label })),
            { value: DIVE_MOVE, label: DIVE_LABEL, disabled: !context.canDive },
          ]}
        />
      </Field>
      {!context.factory && (
        <Field
          label="Show data flow"
          hint={context.hasFlow ? undefined : 'Nothing in this diagram sends data yet, so there is no flow to show.'}
        >
          <Switch checked={showsFlow(video, context)} disabled={!context.hasFlow} onChange={(flow) => patch({ flow })} />
        </Field>
      )}
      <Field label="Unfold the layers" hint={unfoldHint}>
        <Switch
          checked={unfoldsLayers(video, context)}
          disabled={!canUnfold(context) || dives}
          onChange={(spread) => patch({ spread })}
        />
      </Field>
      <RunFields context={context} what="clip" />
      <BackgroundField format={format} />
    </div>
  )
}

/**
 * The story as a clip (9.9): which stops it records and how large it is. All of them, unless the story is too
 * long for one clip (ten minutes, one for a GIF): then it is recorded a range of stops at a time, because a story
 * is neither played faster nor cut silently. What the first wave offers a clip of the diagram (what it records,
 * the speed, the turn, the dive, "Without the run") is not offered here: the story is told as Story tells it.
 */
export function StoryClipOptions({ format, context }: PanelProps) {
  const video = useExportSettings((s) => s.video)
  const steps = useExportSettings((s) => s.steps)
  const setSteps = useExportSettings((s) => s.setSteps)
  const patch = useExportSettings((s) => s.patchVideo)
  if (!isSlowFormat(format)) return null
  const gif = format === 'gif'
  const sizes = gif ? GIF_SIZES : VIDEO_SIZES
  const story = context.factory?.story ?? null
  const ranges = stepRanges(format, story)
  const chosen = storySteps({ steps }, format, story)
  const key = (range: readonly [number, number]) => `${range[0]}-${range[1]}`
  return (
    <div className="xd__fields">
      <Field
        label="Steps"
        hint={
          ranges.length > 0
            ? `The whole story is longer than one clip can be (${gif ? 'a minute for a GIF' : 'ten minutes'}), so it is recorded a range of steps at a time. No step is played faster or left out.`
            : undefined
        }
      >
        {ranges.length > 0 && chosen ? (
          <Select
            value={key(chosen)}
            onChange={(value) => setSteps(ranges.find((range) => key(range) === value) ?? null)}
            options={ranges.map((range) => ({ value: key(range), label: rangeWords(range) }))}
          />
        ) : (
          <Select value="all" onChange={() => setSteps(null)} options={[{ value: 'all', label: 'All' }]} />
        )}
      </Field>
      <Field label="Size" hint={`${gif ? VIDEO_DEFAULTS.gif.fps : VIDEO_DEFAULTS.video.fps} frames a second`}>
        <Select
          value={videoSizePreset(format, video).id}
          onChange={(id) => patch(gif ? { gifSize: id } : { size: id })}
          options={sizes.map((size) => ({ value: size.id, label: size.label }))}
        />
      </Field>
    </div>
  )
}

/** The results as a clip (10.9): the run of the load played in time. Its size, its rate and what is behind it. */
export function ResultsClipOptions({ format }: PanelProps) {
  const video = useExportSettings((s) => s.video)
  const patch = useExportSettings((s) => s.patchVideo)
  return (
    <div className="xd__fields">
      <Field label="Size">
        <Select
          value={videoSizePreset(format, video).id}
          onChange={(size) => patch({ size })}
          options={VIDEO_SIZES.map((size) => ({ value: size.id, label: size.label }))}
        />
      </Field>
      <Field label="Frames a second">
        <Segmented
          fill
          value={String(videoRate(format, video))}
          onChange={(rate) => patch({ fps: Number(rate) })}
          options={VIDEO_RATES.map((rate) => ({ value: String(rate), label: String(rate) }))}
        />
      </Field>
      <BackgroundField format={format} />
    </div>
  )
}

export function ModelOptions() {
  const model = useExportSettings((s) => s.model)
  const patch = useExportSettings((s) => s.patchModel)
  const sheetsShown = useDoc((s) => s.doc.settings.showLayerPlanes)
  return (
    <div className="xd__fields">
      <Field label="Layer sheets">
        <Switch checked={model.sheets ?? sheetsShown} onChange={(sheets) => patch({ sheets })} />
      </Field>
      <Field label="Text labels">
        <Switch checked={model.labels} onChange={(labels) => patch({ labels })} />
      </Field>
      <Field
        label="Base plate"
        hint="A plate in the diagram's background colour under the lowest layer. Seen from above, it keeps light lines readable on a white slide."
      >
        <Switch checked={model.base} onChange={(base) => patch({ base })} />
      </Field>
    </div>
  )
}

import { Bookmark, Box, Flag, Pencil, Plus, Square, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { nameInMarksWhole } from '../../api/labelSaid'
import { isInsideSubDiagram } from '../../model/diagrams'
import { startViewOf } from '../../model/startView'
import type { ID, SavedView } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, EmptyState, IconButton, isImeKey, TextField, Tooltip } from '../kit'
import { useNameDraft } from '../nameDraft'
import { chordOf } from './bind'
import { runOr } from './quickActions'
import { goToView, poseViewMode, saveCurrentView } from './views'

/**
 * The list of saved camera views: go to one, rename it, delete it, save the current view as a new one, and say
 * which one the drawing opens with (its start view: model/startView.ts).
 */

function sceneNotReady(): void {
  useUI.getState().toast('The view is still starting up. Try again in a moment.')
}

export function SavedViews() {
  const views = useDoc((s) => s.doc.views)
  const start = startViewOf(views)
  const inside = useDoc((s) => isInsideSubDiagram(s.doc))
  const [renaming, setRenaming] = useState<ID | null>(null)
  // A view that is gone takes its open name with it: the field does not come back with the view.
  if (renaming !== null && !views.some((view) => view.id === renaming)) setRenaming(null)

  const save = () => {
    const before = new Set(views.map((v) => v.id))
    runOr('view.saveView', saveCurrentView)
    const added = useDoc.getState().doc.views.find((v) => !before.has(v.id))
    // Straight into naming it: a saved view is only useful if you can tell it from the next one.
    if (added) setRenaming(added.id)
    else if (!bridge.camera) sceneNotReady()
  }
  const saveButton = (
    <Button icon={<Plus />} shortcut={chordOf('view.saveView')} onClick={save}>
      Save current view
    </Button>
  )

  if (views.length === 0) {
    return (
      <EmptyState
        icon={<Bookmark />}
        title="No saved views yet"
        hint="Frame the diagram the way you want to show it."
        action={saveButton}
      />
    )
  }

  return (
    <>
      <ul className="insp-views">
        {views.map((view, index) => (
          <li key={view.id} className="insp-view">
            {renaming === view.id ? (
              <RenameField view={view} onDone={() => setRenaming((id) => (id === view.id ? null : id))} />
            ) : (
              <ViewRow view={view} index={index} onRename={() => setRenaming(view.id)} />
            )}
          </li>
        ))}
      </ul>
      {/* In words, not by the pressed button alone. Under the list: a row has no room for them beside a name. */}
      {start && (
        <p className="insp-note">
          {nameInMarksWhole(start.name)} is the start view: {inside ? 'this diagram' : 'the drawing'} opens with it.
        </p>
      )}
      {saveButton}
    </>
  )
}

function ViewRow({ view, index, onRename }: { view: SavedView; index: number; onRename: () => void }) {
  const flat = poseViewMode(view.pose) === '2d'
  const go = () => {
    void goToView(view).then((moved) => {
      if (!moved) sceneNotReady()
    })
  }
  return (
    <>
      <Tooltip content={`Go to this view (saved in ${flat ? '2D' : '3D'})`}>
        <Button
          variant="ghost"
          className="insp-view__go"
          icon={flat ? <Square /> : <Box />}
          // The first nine views have a key (Alt+1 … Alt+9) when the saved-view commands are registered.
          shortcut={chordOf(`view.saved.${index + 1}`)}
          onClick={go}
          onDoubleClick={onRename}
        >
          {view.name}
        </Button>
      </Tooltip>
      <StartViewButton view={view} />
      <IconButton size="sm" icon={<Pencil />} label="Rename view" onClick={onRename} />
      <IconButton size="sm" icon={<Trash2 />} label="Delete view" onClick={() => useDoc.getState().removeView(view.id)} />
    </>
  )
}

/**
 * Whether the diagram on the stage opens with this view: pressed on the start view, where a press takes the mark
 * off again. At the top it is the drawing that opens with it; inside a shape, that shape's diagram.
 */
function StartViewButton({ view }: { view: SavedView }) {
  const inside = useDoc((s) => isInsideSubDiagram(s.doc))
  return (
    <IconButton
      size="sm"
      icon={<Flag />}
      label={inside ? 'Open this diagram with this view' : 'Open the drawing with this view'}
      active={view.start === true}
      onClick={() => useDoc.getState().setStartView(view.start ? null : view.id)}
    />
  )
}

function RenameField({ view, onDone }: { view: SavedView; onDone: () => void }) {
  const { input, value, onChange, typed } = useNameDraft(view.name)
  // Esc backs out: whatever the field does while it goes away must not save the half-typed name.
  const cancelled = useRef(false)
  const commit = (text: string | null) => {
    if (typed !== null && text !== null && !cancelled.current) useDoc.getState().renameView(view.id, text)
  }
  return (
    <TextField
      ref={input}
      value={value}
      aria-label="View name"
      spellCheck={false}
      onChange={onChange}
      onCommit={commit}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={onDone}
      onKeyDown={(e) => {
        // An input method that is putting a word together: its Enter accepts a candidate and its Esc takes one
        // back. Neither ends the rename.
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Enter') {
          e.preventDefault()
          commit(typed)
          onDone()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          cancelled.current = true
          onDone()
        }
      }}
    />
  )
}

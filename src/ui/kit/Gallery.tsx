import {
  Bold,
  Bot,
  BringToFront,
  Bookmark,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Cylinder,
  Diamond,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  FlaskConical,
  Hand,
  Image,
  Italic,
  Keyboard,
  Lock,
  LockOpen,
  Maximize,
  Moon,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  SendToBack,
  SlidersHorizontal,
  Spline,
  Square,
  SquareRoundCorner,
  StickyNote,
  Sun,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash,
  Type,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { NAME } from '../../name.mjs'
import {
  Button,
  Checkbox,
  ColorField,
  ContextMenu,
  cx,
  Dialog,
  Divider,
  EmptyState,
  Field,
  FloatWindow,
  Flyout,
  IconButton,
  Kbd,
  MenuBar,
  MenuButton,
  MessageList,
  NumberField,
  Popover,
  Progress,
  Row,
  Section,
  Segmented,
  Select,
  Slider,
  Spinner,
  StatusLine,
  Swatch,
  Switch,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
  TileGrid,
  Toolbar,
  ToolbarGroup,
  Tooltip,
} from './index'
import type { ColorSwatch, FloatWindowProps, MenuItem, SelectOption, Tile } from './index'
// After the kit, so the few width overrides below win over kit.css whatever else has been loaded.
import './gallery.css'

/**
 * The UI kit gallery (`?kit=1`, plus `&theme=light|dark`). The top half arranges the components the way the app
 * will (menu bar, tool rail, stage with floating bars, side panel, status bar); the bottom half shows every
 * component in each of its states. Everything is live, so it doubles as the test bed for keyboard behaviour.
 */

const PALETTE: ColorSwatch[] = [
  { id: 'white', name: 'White', color: '#ffffff' },
  { id: 'smoke', name: 'Smoke', color: '#dfe5ee' },
  { id: 'slate', name: 'Slate', color: '#8a94a6' },
  { id: 'ink', name: 'Ink', color: '#1d1f24' },
  { id: 'red', name: 'Red', color: '#ff6b63' },
  { id: 'orange', name: 'Orange', color: '#ff9a3d' },
  { id: 'yellow', name: 'Yellow', color: '#ffd23f' },
  { id: 'green', name: 'Green', color: '#2fc55e' },
  { id: 'teal', name: 'Teal', color: '#1fc8b8' },
  { id: 'sky', name: 'Sky', color: '#45b6ff' },
  { id: 'blue', name: 'Blue', color: '#3d6dff' },
  { id: 'violet', name: 'Violet', color: '#8f7df2' },
  { id: 'pink', name: 'Pink', color: '#ff7eb6' },
]

const KINDS: Array<SelectOption<string>> = [
  { value: 'roundedBox', label: 'Rounded box', icon: <SquareRoundCorner /> },
  { value: 'box', label: 'Box', icon: <Square /> },
  { value: 'diamond', label: 'Diamond', icon: <Diamond /> },
  { value: 'cylinder', label: 'Cylinder', icon: <Cylinder /> },
  { value: 'person', label: 'Person', icon: <User /> },
  { value: 'note', label: 'Note', icon: <StickyNote /> },
  { value: 'text', label: 'Text', icon: <Type /> },
]

const ROLES: Array<SelectOption<string>> = [
  { value: 'auto', label: 'Auto' },
  { value: 'source', label: 'Source' },
  { value: 'processor', label: 'Processor' },
  { value: 'sink', label: 'Sink' },
]

/** The colour the example of a first choice gives. */
const STOCK_FILL = '#ffffff'

const LAYERS = [
  { id: 'clients', name: 'Clients', color: '#f6a23c' },
  { id: 'services', name: 'Services', color: '#5b8cff' },
  { id: 'data', name: 'Data', color: '#2fc5a0' },
]

type Theme = 'dark' | 'light'

export default function Gallery() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  )
  const [lastCommand, setLastCommand] = useState('none yet')
  const [mode, setMode] = useState('3d')
  const [exportOpen, setExportOpen] = useState(false)
  /** The style of the selected shape: shared by the floating toolbar and the side panel, as in the app. */
  const [fill, setFill] = useState('#ffd23f')
  const [outline, setOutline] = useState('auto')
  const [bold, setBold] = useState(true)
  const [italic, setItalic] = useState(false)
  const [fontSize, setFontSize] = useState<number | null>(15)

  const run = (name: string) => () => setLastCommand(name)
  const applyTheme = (next: Theme) => {
    document.documentElement.dataset.theme = next
    setTheme(next)
  }

  return (
    <div data-kit-gallery className="g-root">
      <div className="g-app">
        <header className="g-top">
          <span className="g-logo" aria-hidden="true" />
          <MenuBar aria-label="Application menu">
            <MenuButton label="File" items={fileMenu(run, () => setExportOpen(true))} />
            <MenuButton label="Edit" items={editMenu(run)} />
            <MenuButton label="View" items={() => viewMenu(run, mode, setMode, theme, applyTheme)} />
            <MenuButton label="Arrange" items={arrangeMenu(run)} />
            <MenuButton label="Flow" items={flowMenu(run)} />
            <MenuButton label="Help" items={helpMenu(run)} />
          </MenuBar>
          <span className="g-doc-title">Payments platform</span>
          <Segmented
            aria-label="View mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: '2d', label: '2D', title: 'Flat view', shortcut: '2' },
              { value: '3d', label: '3D', title: 'Walk around in 3D', shortcut: '3' },
            ]}
          />
          <Button id="demo-export" variant="primary" icon={<Download />} shortcut="Mod+E" onClick={() => setExportOpen(true)}>
            Export
          </Button>
          <IconButton
            id="demo-theme"
            icon={theme === 'dark' ? <Sun /> : <Moon />}
            label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            tooltipSide="bottom"
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
          />
          <IconButton icon={<Keyboard />} label="Keyboard shortcuts" shortcut="Shift+/" tooltipSide="bottom" onClick={run('Keyboard shortcuts')} />
        </header>

        <ToolRail />

        <Stage
          mode={mode}
          fill={fill}
          setFill={setFill}
          outline={outline}
          setOutline={setOutline}
          bold={bold}
          setBold={setBold}
          italic={italic}
          setItalic={setItalic}
          fontSize={fontSize}
          setFontSize={setFontSize}
          run={run}
        />

        <SidePanel
          fill={fill}
          setFill={setFill}
          outline={outline}
          setOutline={setOutline}
          bold={bold}
          setBold={setBold}
          italic={italic}
          setItalic={setItalic}
          fontSize={fontSize}
          setFontSize={setFontSize}
          run={run}
        />

        <footer className="g-status">
          <span>Select tool</span>
          <span className="g-status__hint">
            <Kbd chord="H" /> for the Hand tool
          </span>
          <span className="g-status__hint">
            <Kbd chord="Mod+K" /> for every command
          </span>
          <span className="g-status__last" data-testid="last-command">
            Last command: {lastCommand}
          </span>
          <span className="g-status__saving">
            <Spinner size="sm" label="Saving" />
            Saving
          </span>
        </footer>
      </div>

      <StatesBoard />
      <PanelPieces />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} onDone={run('Export')} />
    </div>
  )
}

/* ------------------------------------------------------------------ menus */

type Run = (name: string) => () => void

function fileMenu(run: Run, openExport: () => void): MenuItem[] {
  return [
    { id: 'new', label: 'New diagram', shortcut: 'Alt+Mod+N', onSelect: run('New diagram') },
    { id: 'open', label: 'Open…', shortcut: 'Mod+O', onSelect: run('Open') },
    { id: 'examples', label: 'Open an example…', shortcut: 'Alt+Mod+O', onSelect: run('Open an example') },
    { type: 'separator' },
    { id: 'save', label: 'Save', shortcut: 'Mod+S', onSelect: run('Save') },
    { id: 'rename', label: 'Rename…', onSelect: run('Rename') },
    { type: 'separator' },
    { id: 'export', label: 'Export…', shortcut: 'Mod+E', onSelect: openExport },
    {
      id: 'export-as',
      label: 'Export as',
      submenu: [
        { id: 'png', label: 'PNG image', shortcut: 'Shift+Mod+E', onSelect: run('Export as PNG image') },
        { id: 'pdf', label: 'PDF document', onSelect: run('Export as PDF document') },
        { id: 'pptx', label: 'PowerPoint slides', onSelect: run('Export as PowerPoint slides') },
        { type: 'separator' },
        { id: 'mp4', label: 'MP4 video', onSelect: run('Export as MP4 video') },
        { id: 'gif', label: 'Animated GIF', onSelect: run('Export as animated GIF') },
        { id: 'glb', label: '3D model (GLB)', onSelect: run('Export as 3D model') },
      ],
    },
    { id: 'copy-image', label: 'Copy as image', shortcut: 'Alt+Shift+C', onSelect: run('Copy as image') },
  ]
}

function editMenu(run: Run): MenuItem[] {
  return [
    { id: 'undo', label: 'Undo', shortcut: 'Mod+Z', onSelect: run('Undo') },
    { id: 'redo', label: 'Redo', shortcut: 'Shift+Mod+Z', disabled: true, onSelect: run('Redo') },
    { type: 'separator' },
    { id: 'cut', label: 'Cut', shortcut: 'Mod+X', onSelect: run('Cut') },
    { id: 'copy', label: 'Copy', shortcut: 'Mod+C', onSelect: run('Copy') },
    { id: 'paste', label: 'Paste', shortcut: 'Mod+V', onSelect: run('Paste') },
    { id: 'duplicate', label: 'Duplicate', shortcut: 'Mod+D', onSelect: run('Duplicate') },
    { type: 'separator' },
    { id: 'select-all', label: 'Select all', shortcut: 'Mod+A', onSelect: run('Select all') },
    { id: 'select-layer', label: 'Select everything on this layer', onSelect: run('Select everything on this layer') },
    { type: 'separator' },
    { id: 'delete', label: 'Delete', shortcut: 'Backspace', danger: true, onSelect: run('Delete') },
  ]
}

function viewMenu(
  run: Run,
  mode: string,
  setMode: (mode: string) => void,
  theme: Theme,
  setTheme: (theme: Theme) => void,
): MenuItem[] {
  return [
    { id: '2d', label: 'Flat view', shortcut: '2', checked: mode === '2d', onSelect: () => setMode('2d') },
    { id: '3d', label: '3D view', shortcut: '3', checked: mode === '3d', onSelect: () => setMode('3d') },
    { type: 'separator' },
    { type: 'label', label: 'Camera' },
    { id: 'top', label: 'Top', shortcut: '4', onSelect: run('Top view') },
    { id: 'front', label: 'Front', shortcut: '5', onSelect: run('Front view') },
    { id: 'side', label: 'Side', shortcut: '6', onSelect: run('Side view') },
    { id: 'iso', label: 'Isometric', shortcut: '7', onSelect: run('Isometric view') },
    { type: 'separator' },
    { id: 'grid', label: 'Grid', shortcut: 'G', checked: true, onSelect: run('Grid') },
    { id: 'snap', label: 'Snap to grid', shortcut: 'Shift+G', checked: true, onSelect: run('Snap to grid') },
    { id: 'sheets', label: 'Layer sheets', checked: false, onSelect: run('Layer sheets') },
    { type: 'separator' },
    {
      id: 'theme',
      label: 'Theme',
      submenu: [
        { id: 'dark', label: 'Dark', checked: theme === 'dark', onSelect: () => setTheme('dark') },
        { id: 'light', label: 'Light', checked: theme === 'light', onSelect: () => setTheme('light') },
      ],
    },
    { id: 'hide-ui', label: 'Hide the interface', shortcut: 'Mod+\\', onSelect: run('Hide the interface') },
  ]
}

function arrangeMenu(run: Run): MenuItem[] {
  return [
    { id: 'front', label: 'Bring to front', icon: <BringToFront />, onSelect: run('Bring to front') },
    { id: 'back', label: 'Send to back', icon: <SendToBack />, onSelect: run('Send to back') },
    { type: 'separator' },
    { id: 'left', label: 'Align left', shortcut: 'Shift+Mod+ArrowLeft', onSelect: run('Align left') },
    { id: 'right', label: 'Align right', shortcut: 'Shift+Mod+ArrowRight', onSelect: run('Align right') },
    { id: 'top', label: 'Align top', shortcut: 'Shift+Mod+ArrowUp', onSelect: run('Align top') },
    { id: 'bottom', label: 'Align bottom', shortcut: 'Shift+Mod+ArrowDown', onSelect: run('Align bottom') },
    { type: 'separator' },
    { id: 'rotate', label: 'Rotate clockwise', shortcut: 'Shift+R', onSelect: run('Rotate clockwise') },
    { id: 'lock', label: 'Lock', icon: <Lock />, shortcut: 'Shift+Mod+L', onSelect: run('Lock') },
  ]
}

function flowMenu(run: Run): MenuItem[] {
  return [
    { id: 'play', label: 'Play data flow', icon: <Play />, shortcut: 'Space', onSelect: run('Play data flow') },
    { id: 'stop', label: 'Stop', shortcut: 'Shift+P', onSelect: run('Stop data flow') },
    { id: 'burst', label: 'Send a burst', shortcut: 'E', onSelect: run('Send a burst') },
    { type: 'separator' },
    { id: 'faster', label: 'Faster', shortcut: '.', onSelect: run('Faster') },
    { id: 'slower', label: 'Slower', shortcut: ',', onSelect: run('Slower') },
    { type: 'separator' },
    { id: 'counters', label: 'Show counters', checked: true, onSelect: run('Show counters') },
  ]
}

function helpMenu(run: Run): MenuItem[] {
  return [
    { id: 'palette', label: 'Find a command…', shortcut: 'Mod+K', onSelect: run('Find a command') },
    { id: 'shortcuts', label: 'Keyboard shortcuts', shortcut: 'Shift+/', onSelect: run('Keyboard shortcuts') },
  ]
}

function shapeMenu(run: Run): MenuItem[] {
  return [
    { id: 'edit', label: 'Rename', shortcut: 'Shift+Enter', onSelect: run('Rename') },
    { id: 'duplicate', label: 'Duplicate', icon: <Copy />, shortcut: 'Mod+D', onSelect: run('Duplicate') },
    { type: 'separator' },
    { id: 'copy-style', label: 'Copy style', shortcut: 'Alt+Mod+C', onSelect: run('Copy style') },
    { id: 'paste-style', label: 'Paste style', shortcut: 'Alt+Mod+V', disabled: true, onSelect: run('Paste style') },
    { type: 'separator' },
    {
      id: 'move-to',
      label: 'Move to layer',
      submenu: LAYERS.map((layer) => ({
        id: layer.id,
        label: layer.name,
        checked: layer.id === 'services',
        onSelect: run(`Move to layer ${layer.name}`),
      })),
    },
    { id: 'lock', label: 'Lock', icon: <Lock />, shortcut: 'Shift+Mod+L', onSelect: run('Lock') },
    { type: 'separator' },
    { id: 'delete', label: 'Delete', icon: <Trash />, shortcut: 'Backspace', danger: true, onSelect: run('Delete') },
  ]
}

/* -------------------------------------------------------------- tool rail */

function ToolRail() {
  const [tool, setTool] = useState('select')
  const tools = [
    { id: 'select', label: 'Select', icon: <MousePointer2 />, shortcut: 'V' },
    { id: 'hand', label: 'Pan', icon: <Hand />, shortcut: 'H' },
    { id: 'connect', label: 'Connect', icon: <Spline />, shortcut: 'C' },
  ]
  const shapes = [
    { id: 'roundedBox', label: 'Rounded box', icon: <SquareRoundCorner />, shortcut: 'R' },
    { id: 'diamond', label: 'Diamond', icon: <Diamond />, shortcut: 'D' },
    { id: 'cylinder', label: 'Cylinder', icon: <Cylinder />, shortcut: 'S' },
    { id: 'person', label: 'Person', icon: <User />, shortcut: 'U' },
    { id: 'note', label: 'Note', icon: <StickyNote />, shortcut: 'N' },
    { id: 'text', label: 'Text', icon: <Type />, shortcut: 'T' },
    { id: 'image', label: 'Image', icon: <Image />, shortcut: 'Shift+I' },
  ]
  return (
    <nav className="g-rail" aria-label="Tools and shapes">
      <Toolbar orientation="vertical" flat aria-label="Tools and shapes">
        <ToolbarGroup aria-label="Tools">
          {tools.map((t) => (
            <IconButton
              key={t.id}
              size="lg"
              icon={t.icon}
              label={t.label}
              shortcut={t.shortcut}
              active={tool === t.id}
              tooltipSide="right"
              onClick={() => setTool(t.id)}
            />
          ))}
        </ToolbarGroup>
        <ToolbarGroup aria-label="Shapes">
          {shapes.map((s) => (
            <IconButton
              key={s.id}
              size="lg"
              icon={s.icon}
              label={s.label}
              shortcut={s.shortcut}
              active={tool === s.id}
              tooltipSide="right"
              onClick={() => setTool(s.id)}
            />
          ))}
        </ToolbarGroup>
      </Toolbar>
    </nav>
  )
}

/* ------------------------------------------------------------------ stage */

interface StyleState {
  fill: string
  setFill: (value: string) => void
  outline: string
  setOutline: (value: string) => void
  bold: boolean
  setBold: (value: boolean) => void
  italic: boolean
  setItalic: (value: boolean) => void
  fontSize: number | null
  setFontSize: (value: number) => void
  run: Run
}

function Stage({
  mode,
  fill,
  setFill,
  outline,
  setOutline,
  bold,
  setBold,
  italic,
  setItalic,
  fontSize,
  setFontSize,
  run,
}: StyleState & { mode: string }) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [view, setView] = useState('top')
  const [zoom, setZoom] = useState(100)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [counters, setCounters] = useState(true)
  const [rate, setRate] = useState<number | null>(12)
  const [packet, setPacket] = useState('#41e0ff')
  const [packetShape, setPacketShape] = useState('dot')

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    setMenuAt({ x: e.clientX, y: e.clientY })
  }

  return (
    <main className="g-stage" data-testid="stage" onContextMenu={onContextMenu}>
      <p className="g-stage__hint">Right-click the stage for the context menu</p>

      <svg className="g-wires" aria-hidden="true">
        <defs>
          <marker id="g-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 10 5 0 10z" />
          </marker>
        </defs>
        <path d="M232 318H336" markerEnd="url(#g-arrow)" />
        <path d="M496 318H600" markerEnd="url(#g-arrow)" />
        <path d="M416 354V436" markerEnd="url(#g-arrow)" className="is-dashed" />
      </svg>
      <div className="g-node" style={{ left: 72, top: 282, background: '#ffffff' }}>
        Web app
      </div>
      <div
        className="g-node is-selected"
        style={{
          left: 336,
          top: 282,
          background: fill,
          borderColor: outline === 'auto' ? undefined : outline,
          fontWeight: bold ? 700 : 500,
          fontStyle: italic ? 'italic' : undefined,
          fontSize: fontSize ?? 15,
        }}
      >
        API gateway
      </div>
      <div className="g-node" style={{ left: 600, top: 282, background: '#45b6ff' }}>
        Orders service
      </div>
      <div className="g-node" style={{ left: 336, top: 436, background: '#2fc55e' }}>
        Audit log
      </div>

      <div className="g-float g-float--selection">
        <Toolbar aria-label="Selection">
          <ToolbarGroup aria-label="Colours">
            <ColorField label="Fill" value={fill} onChange={setFill} swatches={PALETTE} />
            <ColorField
              label="Outline"
              value={outline}
              onChange={setOutline}
              swatches={PALETTE}
              allowAuto
              autoPreview="#7d6a1f"
            />
          </ToolbarGroup>
          <ToolbarGroup aria-label="Text">
            <IconButton icon={<Bold />} label="Bold" shortcut="Mod+B" active={bold} onClick={() => setBold(!bold)} />
            <IconButton icon={<Italic />} label="Italic" shortcut="Mod+I" active={italic} onClick={() => setItalic(!italic)} />
            <NumberField
              className="g-fontsize"
              aria-label="Font size"
              value={fontSize}
              onChange={setFontSize}
              min={6}
              max={96}
              precision={0}
            />
          </ToolbarGroup>
          <ToolbarGroup aria-label="Order">
            <IconButton icon={<BringToFront />} label="Bring to front" onClick={run('Bring to front')} />
            <IconButton icon={<SendToBack />} label="Send to back" onClick={run('Send to back')} />
          </ToolbarGroup>
          <ToolbarGroup aria-label="Shape">
            <IconButton icon={<LockOpen />} label="Lock" shortcut="Shift+Mod+L" onClick={run('Lock')} />
            <IconButton icon={<Copy />} label="Duplicate" shortcut="Mod+D" onClick={run('Duplicate')} />
            <IconButton icon={<Trash />} label="Delete" shortcut="Backspace" onClick={run('Delete')} />
            <MenuButton label="More actions" icon={<Ellipsis />} align="end" items={shapeMenu(run)} />
          </ToolbarGroup>
        </Toolbar>
      </div>

      <div className="g-float g-float--view">
        <Toolbar aria-label="View">
          <ToolbarGroup aria-label="Camera">
            <Segmented
              aria-label="Camera"
              value={view}
              onChange={setView}
              disabled={mode === '2d'}
              options={[
                { value: 'top', label: 'Top', shortcut: '4' },
                { value: 'front', label: 'Front', shortcut: '5' },
                { value: 'side', label: 'Side', shortcut: '6' },
                { value: 'iso', label: 'Iso', title: 'Isometric', shortcut: '7' },
              ]}
            />
          </ToolbarGroup>
          <ToolbarGroup aria-label="Zoom">
            <IconButton icon={<ZoomOut />} label="Zoom out" shortcut="-" onClick={() => setZoom(Math.max(25, zoom - 25))} />
            <MenuButton
              label={`${zoom}%`}
              className="g-zoom"
              items={[50, 100, 150, 200].map((z) => ({
                id: String(z),
                label: `${z}%`,
                checked: zoom === z,
                onSelect: () => setZoom(z),
              }))}
            />
            <IconButton icon={<ZoomIn />} label="Zoom in" shortcut="=" onClick={() => setZoom(Math.min(400, zoom + 25))} />
            <IconButton icon={<Maximize />} label="Fit everything" shortcut="1" onClick={run('Fit everything')} />
          </ToolbarGroup>
        </Toolbar>
      </div>

      <div className="g-float g-float--flow">
        <Toolbar aria-label="Data flow">
          <ToolbarGroup aria-label="Playback">
            <IconButton
              icon={playing ? <Pause /> : <Play />}
              label={playing ? 'Pause data flow' : 'Play data flow'}
              shortcut="Space"
              active={playing}
              onClick={() => setPlaying(!playing)}
            />
          </ToolbarGroup>
          <ToolbarGroup aria-label="Speed">
            <Slider
              className="g-speed"
              aria-label="Speed"
              value={speed}
              onChange={setSpeed}
              min={0.25}
              max={4}
              step={0.25}
              format={(v) => `${v}×`}
            />
          </ToolbarGroup>
          <ToolbarGroup>
            <Popover
              side="top"
              align="end"
              label="Flow settings"
              className="g-flow-settings"
              trigger={({ open }) => <IconButton id="demo-popover" icon={<SlidersHorizontal />} label="Flow settings" active={open} />}
            >
              <Field label="Counters">
                <Switch checked={counters} onChange={setCounters} />
              </Field>
              <Field label="Packets per second">
                <NumberField value={rate} onChange={setRate} min={1} max={120} precision={0} />
              </Field>
              <Field label="Packet colour">
                <ColorField label="Packet colour" value={packet} onChange={setPacket} swatches={PALETTE} showValue />
              </Field>
              <Field label="Packet shape">
                <Segmented
                  fill
                  value={packetShape}
                  onChange={setPacketShape}
                  options={[
                    { value: 'dot', label: 'Dot' },
                    { value: 'dash', label: 'Dash' },
                    { value: 'box', label: 'Box' },
                  ]}
                />
              </Field>
            </Popover>
          </ToolbarGroup>
        </Toolbar>
      </div>

      <ContextMenu items={shapeMenu(run)} position={menuAt} onClose={() => setMenuAt(null)} label="Shape" />
    </main>
  )
}

/* ------------------------------------------------------------- side panel */

function SidePanel({
  fill,
  setFill,
  outline,
  setOutline,
  bold,
  setBold,
  italic,
  setItalic,
  fontSize,
  setFontSize,
  run,
}: StyleState) {
  const [activeLayer, setActiveLayer] = useState('services')
  const [layerColors, setLayerColors] = useState<Record<string, string>>(() =>
    Object.fromEntries(LAYERS.map((layer) => [layer.id, layer.color])),
  )
  const [hidden, setHidden] = useState<string[]>(['data'])
  const [locked, setLocked] = useState<string[]>([])
  const [kind, setKind] = useState<string | null>('roundedBox')
  const [label, setLabel] = useState('API gateway')
  const [size, setSize] = useState({ w: 160, h: 80 })
  const [position, setPosition] = useState({ x: 336, y: 282 })
  const [rotation, setRotation] = useState(0)
  const [lift, setLift] = useState(24)
  const [outlineWidth, setOutlineWidth] = useState<number | null>(2)
  const [align, setAlign] = useState('center')
  const [opacity, setOpacity] = useState(1)
  const [role, setRole] = useState<string | null>('processor')
  const [delay, setDelay] = useState<number | null>(120)
  const [pulse, setPulse] = useState(true)
  const [counter, setCounter] = useState(false)
  const [gestures, setGestures] = useState(0)

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  /** Stands in for `useDoc.commit()`: counts the drags, key holds and picker sessions that end, one per gesture. */
  const endGesture = () => setGestures((n) => n + 1)

  return (
    <aside className="g-side" aria-label="Layers and properties">
      <Section
        title="Layers"
        actions={
          <>
            <IconButton size="sm" icon={<Plus />} label="Add layer above" shortcut="L" onClick={run('Add layer above')} />
            <MenuButton
              size="sm"
              label="Layer options"
              icon={<Ellipsis />}
              align="end"
              items={[
                { id: 'rename', label: 'Rename', onSelect: run('Rename layer') },
                { id: 'duplicate', label: 'Duplicate', onSelect: run('Duplicate layer') },
                { id: 'solo', label: 'Show only this layer', shortcut: 'Shift+S', onSelect: run('Show only this layer') },
                { type: 'separator' },
                { id: 'delete', label: 'Delete layer', danger: true, onSelect: run('Delete layer') },
              ]}
            />
          </>
        }
      >
        <div className="g-layers" role="list">
          {LAYERS.map((layer) => {
            const isHidden = hidden.includes(layer.id)
            const isLocked = locked.includes(layer.id)
            return (
              <div
                key={layer.id}
                role="listitem"
                className={cx('g-layer', activeLayer === layer.id && 'is-active', isHidden && 'is-hidden')}
                onClick={(e) => {
                  // A click on the row itself makes the layer active; its buttons do their own thing.
                  if (!(e.target as Element).closest('button')) setActiveLayer(layer.id)
                }}
              >
                <ColorField
                  size="sm"
                  label="Layer colour"
                  value={layerColors[layer.id]}
                  onChange={(color) => setLayerColors({ ...layerColors, [layer.id]: color })}
                  swatches={PALETTE}
                />
                <span className="g-layer__name">{layer.name}</span>
                <IconButton
                  size="sm"
                  icon={isHidden ? <EyeOff /> : <Eye />}
                  label={isHidden ? 'Show layer' : 'Hide layer'}
                  shortcut="Shift+H"
                  onClick={() => setHidden(toggle(hidden, layer.id))}
                />
                <IconButton
                  size="sm"
                  icon={isLocked ? <Lock /> : <LockOpen />}
                  label={isLocked ? 'Unlock layer' : 'Lock layer'}
                  shortcut="Shift+K"
                  active={isLocked}
                  onClick={() => setLocked(toggle(locked, layer.id))}
                />
              </div>
            )
          })}
        </div>
      </Section>

      <Section title="Shape" collapsible>
        <Field label="Kind">
          <Select value={kind} onChange={setKind} options={KINDS} />
        </Field>
        <Field label="Label">
          <TextField value={label} onChange={setLabel} onCommit={run('Rename shape')} />
        </Field>
        <Field label="Size">
          <NumberField label="W" value={size.w} onChange={(w) => setSize({ ...size, w })} onChangeEnd={endGesture} min={40} />
          <NumberField label="H" value={size.h} onChange={(h) => setSize({ ...size, h })} onChangeEnd={endGesture} min={30} />
        </Field>
        <Field label="Position">
          <NumberField label="X" value={position.x} onChange={(x) => setPosition({ ...position, x })} />
          <NumberField label="Y" value={position.y} onChange={(y) => setPosition({ ...position, y })} />
        </Field>
        <Field label="Rotation">
          <NumberField value={rotation} onChange={setRotation} min={-180} max={180} step={15} suffix="°" />
        </Field>
        <Field label="Lift" hint={`Gestures grouped for undo: ${gestures}`}>
          <Slider
            value={lift}
            onChange={setLift}
            onChangeEnd={endGesture}
            min={0}
            max={120}
            step={4}
            format={(v) => `${v} px`}
          />
        </Field>
      </Section>

      <Section title="Style" collapsible>
        <Field label="Fill">
          <ColorField label="Fill" value={fill} onChange={setFill} onChangeEnd={endGesture} swatches={PALETTE} showValue />
        </Field>
        <Field label="Outline">
          <ColorField
            label="Outline"
            value={outline}
            onChange={setOutline}
            swatches={PALETTE}
            allowAuto
            autoPreview="#7d6a1f"
            showValue
          />
          <NumberField
            className="g-narrow"
            aria-label="Outline width"
            value={outlineWidth}
            onChange={setOutlineWidth}
            min={0}
            max={12}
            suffix="px"
          />
        </Field>
        <Field label="Text">
          <IconButton icon={<Bold />} label="Bold" shortcut="Mod+B" active={bold} onClick={() => setBold(!bold)} />
          <IconButton icon={<Italic />} label="Italic" shortcut="Mod+I" active={italic} onClick={() => setItalic(!italic)} />
          <NumberField
            aria-label="Font size"
            value={fontSize}
            onChange={setFontSize}
            min={6}
            max={96}
            precision={0}
            suffix="pt"
          />
        </Field>
        <Field label="Alignment">
          <Segmented
            fill
            value={align}
            onChange={setAlign}
            options={[
              { value: 'start', icon: <TextAlignStart />, title: 'Align left' },
              { value: 'center', icon: <TextAlignCenter />, title: 'Centre' },
              { value: 'end', icon: <TextAlignEnd />, title: 'Align right' },
            ]}
          />
        </Field>
        <Field label="Opacity">
          <Slider value={opacity} onChange={setOpacity} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} />
        </Field>
      </Section>

      <Section title="Data flow" collapsible>
        <Field label="Role">
          <Select value={role} onChange={setRole} options={ROLES} />
        </Field>
        <Field label="Delay" hint="How long a packet waits inside this shape.">
          <NumberField value={delay} onChange={setDelay} min={0} step={10} suffix="ms" />
        </Field>
        <Field label="Pulse on arrival">
          <Switch checked={pulse} onChange={setPulse} />
        </Field>
        <Checkbox checked={counter} onChange={setCounter} label="Show a packet counter" />
      </Section>

      <Section title="Saved views">
        <EmptyState
          icon={<Bookmark />}
          title="No saved views yet"
          hint="Save a camera angle to come back to it with one key."
          action={
            <Button size="sm" shortcut="Alt+Shift+S" onClick={run('Save this view')}>
              Save this view
            </Button>
          }
        />
      </Section>
    </aside>
  )
}

/* ----------------------------------------------------------- export dialog */

function ExportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [format, setFormat] = useState('png')
  const [size, setSize] = useState({ w: 1920, h: 1080 })
  const [scale, setScale] = useState<string | null>('2')
  const [transparent, setTransparent] = useState(false)
  const [names, setNames] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const timer = useRef(0)

  useEffect(() => () => window.clearInterval(timer.current), [])

  const start = () => {
    setProgress(0)
    timer.current = window.setInterval(() => {
      setProgress((p) => {
        const next = (p ?? 0) + 0.12
        if (next < 1) return next
        window.clearInterval(timer.current)
        return 1
      })
    }, 120)
  }
  // Close once the bar has visibly reached the end.
  useEffect(() => {
    if (progress !== 1) return
    const done = window.setTimeout(() => {
      setProgress(null)
      onDone()
      onClose()
    }, 250)
    return () => window.clearTimeout(done)
  }, [progress, onDone, onClose])

  const close = () => {
    window.clearInterval(timer.current)
    setProgress(null)
    onClose()
  }
  const busy = progress !== null

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Export diagram"
      description="Exports what is on the stage right now, from the current camera angle."
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" icon={<Download />} disabled={busy} onClick={start}>
            Export
          </Button>
        </>
      }
    >
      <Field label="Format">
        <Segmented
          fill
          value={format}
          onChange={setFormat}
          options={[
            { value: 'png', label: 'PNG' },
            { value: 'pdf', label: 'PDF' },
            { value: 'pptx', label: 'PPTX' },
            { value: 'mp4', label: 'MP4' },
          ]}
        />
      </Field>
      <Field label="Size">
        <NumberField label="W" value={size.w} onChange={(w) => setSize({ ...size, w })} min={64} precision={0} />
        <NumberField label="H" value={size.h} onChange={(h) => setSize({ ...size, h })} min={64} precision={0} />
      </Field>
      <Field label="Sharpness" hint="Higher values make larger, crisper files.">
        <Select
          value={scale}
          onChange={setScale}
          options={[
            { value: '1', label: 'Standard (1×)' },
            { value: '2', label: 'High (2×)' },
            { value: '3', label: 'Print (3×)' },
          ]}
        />
      </Field>
      <Checkbox checked={transparent} onChange={setTransparent} label="Transparent background" />
      <Checkbox checked={names} onChange={setNames} label="Include layer names" />
      {busy && <Progress value={progress} label="Rendering" />}
    </Dialog>
  )
}

/* ------------------------------------------------------------ states board */

function StatesBoard() {
  const [seg, setSeg] = useState('grid')
  const [segIcon, setSegIcon] = useState('center')
  const [on, setOn] = useState(true)
  const [off, setOff] = useState(false)
  const [checked, setChecked] = useState(true)
  const [unchecked, setUnchecked] = useState(false)
  const [some, setSome] = useState(false)
  const [choice, setChoice] = useState<string | null>('diamond')
  const [none, setNone] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [email, setEmail] = useState('not an address')
  const [notes, setNotes] = useState('Handles sign-in and rate limits before a request reaches a service.')
  const [width, setWidth] = useState<number | null>(160)
  const [mixed, setMixed] = useState<number | null>(null)
  const [spacing, setSpacing] = useState(160)
  const [colour, setColour] = useState('#3d6dff')
  const [quick, setQuick] = useState('#ff6b63')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [done, setDone] = useState(0.42)

  return (
    <div className="g-board">
      <header className="g-board__head">
        <h2>Components and states</h2>
        <p>Everything above is assembled from these. Each one is live: tab through them, or use the pointer.</p>
      </header>

      <div className="g-col">
        <Group title="Button">
          <Spec label="Variants">
            <Button>Default</Button>
            <Button variant="primary">Primary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </Spec>
          <Spec label="With icon">
            <Button icon={<Plus />}>Add layer</Button>
            <Button variant="primary" icon={<Download />}>
              Export
            </Button>
          </Spec>
          <Spec label="With shortcut">
            <Button shortcut="Mod+D">Duplicate</Button>
            <Button variant="primary" shortcut="Mod+E">
              Export
            </Button>
          </Spec>
          <Spec label="Small">
            <Button size="sm">Default</Button>
            <Button size="sm" variant="primary">
              Primary
            </Button>
            <Button size="sm" variant="ghost">
              Ghost
            </Button>
            <Button size="sm" variant="danger">
              Danger
            </Button>
          </Spec>
          <Spec label="Disabled">
            <Button disabled>Default</Button>
            <Button variant="primary" disabled>
              Primary
            </Button>
            <Button variant="danger" disabled>
              Danger
            </Button>
          </Spec>
        </Group>
        <Group title="Icon button">
          <Spec label="States">
            <IconButton icon={<Copy />} label="Duplicate" shortcut="Mod+D" />
            <IconButton icon={<Bold />} label="Bold" shortcut="Mod+B" active />
            <IconButton icon={<Trash />} label="Delete" shortcut="Backspace" disabled />
          </Spec>
          <Spec label="Sizes">
            <IconButton size="sm" icon={<Eye />} label="Hide layer" />
            <IconButton icon={<Eye />} label="Hide layer" />
            <IconButton size="lg" icon={<MousePointer2 />} label="Select" shortcut="V" />
            <IconButton size="lg" icon={<Hand />} label="Pan" shortcut="H" active />
          </Spec>
        </Group>
        <Group title="Key caps">
          <Spec label="Chords">
            <Kbd chord="Mod+K" />
            <Kbd chord="Shift+Mod+Z" />
            <Kbd chord="Alt+ArrowUp" />
            <Kbd chord="Space" />
            <Kbd chord="Escape" />
          </Spec>
        </Group>
        <Group title="Progress">
          <Spec label="Known">
            <Progress value={done} label="Rendering video" />
          </Spec>
          <Spec label="Unknown">
            <Progress label="Preparing frames" />
          </Spec>
          <Spec label="Controls">
            <Button size="sm" onClick={() => setDone(Math.max(0, Math.round((done - 0.1) * 100) / 100))}>
              Less
            </Button>
            <Button size="sm" onClick={() => setDone(Math.min(1, Math.round((done + 0.1) * 100) / 100))}>
              More
            </Button>
            <Spinner />
            <Spinner size="sm" />
          </Spec>
        </Group>
      </div>

      <div className="g-col">
        <Group title="Segmented">
          <Spec label="Text">
            <Segmented
              aria-label="Background"
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'grid', label: 'Grid' },
                { value: 'dots', label: 'Dots' },
                { value: 'plain', label: 'Plain' },
              ]}
            />
          </Spec>
          <Spec label="Icons">
            <Segmented
              aria-label="Text alignment"
              value={segIcon}
              onChange={setSegIcon}
              options={[
                { value: 'start', icon: <TextAlignStart />, title: 'Align left' },
                { value: 'center', icon: <TextAlignCenter />, title: 'Centre' },
                { value: 'end', icon: <TextAlignEnd />, title: 'Align right' },
              ]}
            />
          </Spec>
          <Spec label="Small">
            <Segmented
              aria-label="Background, small"
              size="sm"
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'grid', label: 'Grid' },
                { value: 'dots', label: 'Dots' },
                { value: 'plain', label: 'Plain' },
              ]}
            />
          </Spec>
          <Spec label="Disabled">
            <Segmented
              aria-label="Background, disabled"
              disabled
              value="dots"
              onChange={setSeg}
              options={[
                { value: 'grid', label: 'Grid' },
                { value: 'dots', label: 'Dots' },
                { value: 'plain', label: 'Plain' },
              ]}
            />
          </Spec>
        </Group>
        <Group title="Switch and checkbox">
          <Spec label="Switch">
            <Switch checked={on} onChange={setOn} label="Snap to grid" />
            <Switch checked={off} onChange={setOff} label="Layer sheets" />
          </Spec>
          <Spec label="Disabled">
            <Switch checked onChange={setOn} label="On" disabled />
            <Switch checked={false} onChange={setOff} label="Off" disabled />
          </Spec>
          <Spec label="Checkbox">
            <Checkbox checked={checked} onChange={setChecked} label="Arrowheads" />
            <Checkbox checked={unchecked} onChange={setUnchecked} label="Dashed" />
            <Checkbox checked={some} onChange={setSome} indeterminate={!some} label="Some" />
          </Spec>
          <Spec label="Disabled">
            <Checkbox checked onChange={setChecked} label="On" disabled />
            <Checkbox checked={false} onChange={setChecked} label="Off" disabled />
          </Spec>
        </Group>
        <Group title="Select">
          <Spec label="With icons">
            <Select aria-label="Shape kind" value={choice} onChange={setChoice} options={KINDS} />
          </Spec>
          <Spec label="Nothing chosen">
            <Select aria-label="Role" value={none} onChange={setNone} options={ROLES} placeholder="Mixed" />
          </Spec>
          <Spec label="Small">
            <Select aria-label="Role, small" size="sm" value="auto" onChange={setNone} options={ROLES} />
          </Spec>
          <Spec label="Disabled">
            <Select aria-label="Role, disabled" value="sink" onChange={setNone} options={ROLES} disabled />
          </Spec>
        </Group>
        <Group title="Colour">
          <Spec label="Chip">
            <ColorField label="Line colour" value={colour} onChange={setColour} swatches={PALETTE} />
            <ColorField label="Text colour" value="auto" onChange={setColour} swatches={PALETTE} allowAuto autoPreview="#16181d" />
            <ColorField label="Disabled colour" value="#8a94a6" onChange={setColour} swatches={PALETTE} disabled />
          </Spec>
          <Spec label="With code">
            <ColorField label="Line colour" value={colour} onChange={setColour} swatches={PALETTE} showValue />
          </Spec>
          <Spec label="With a first choice">
            <ColorField
              label="Fill"
              value={colour}
              onChange={setColour}
              swatches={PALETTE}
              first={{ word: 'Default', title: 'The colour a new shape of this kind has', color: STOCK_FILL, checked: colour === STOCK_FILL, pick: () => setColour(STOCK_FILL) }}
            />
          </Spec>
          <Spec label="Swatches">
            <Row gap={1}>
              {PALETTE.slice(4, 11).map((s) => (
                <Swatch key={s.id} color={s.color} label={s.name} selected={quick === s.color} onClick={() => setQuick(s.color)} />
              ))}
            </Row>
          </Spec>
        </Group>
      </div>

      <div className="g-col">
        <Group title="Text field">
          <Spec label="With icon">
            <TextField aria-label="Search shapes" icon={<Search />} value={search} onChange={setSearch} placeholder="Search shapes" />
          </Spec>
          <Spec label="Invalid">
            <TextField aria-label="Email" value={email} onChange={setEmail} invalid={!email.includes('@')} />
          </Spec>
          <Spec label="Disabled">
            <TextField aria-label="Disabled" value="Locked layer" onChange={setSearch} disabled />
          </Spec>
          <Spec label="Text area">
            <TextArea aria-label="Notes" value={notes} onChange={setNotes} rows={3} />
          </Spec>
        </Group>
        <Group title="Number field">
          <Spec label="Label and unit">
            <NumberField label="W" value={width} onChange={setWidth} min={0} suffix="px" />
            <NumberField aria-label="Angle" value={45} onChange={setWidth} suffix="°" />
          </Spec>
          <Spec label="Mixed">
            <NumberField label="H" value={mixed} onChange={setMixed} />
          </Spec>
          <Spec label="Small">
            <NumberField size="sm" label="X" value={width} onChange={setWidth} />
            <NumberField size="sm" label="Y" value={80} onChange={setWidth} />
          </Spec>
          <Spec label="Disabled">
            <NumberField label="W" value={160} onChange={setWidth} disabled />
          </Spec>
          <Spec label="With a tooltip">
            <Tooltip content="Width: left to right">
              <NumberField label="W" aria-label="Width" value={width} onChange={setWidth} min={0} />
            </Tooltip>
          </Spec>
        </Group>
        <Group title="Slider">
          <Spec label="With label">
            <Slider label="Layer spacing" value={spacing} onChange={setSpacing} min={40} max={400} step={10} format={(v) => `${v} px`} />
          </Spec>
          <Spec label="Disabled">
            <Slider aria-label="Disabled" value={30} onChange={setSpacing} disabled />
          </Spec>
          <Spec label="With a tooltip">
            <Tooltip content="How far apart the layers stand">
              <Slider aria-label="Spacing" value={spacing} onChange={setSpacing} min={40} max={400} step={10} format={(v) => `${v} px`} />
            </Tooltip>
          </Spec>
        </Group>
        <Group title="Tooltip, popover, dialog">
          <Spec label="Tooltip sides">
            <Tooltip content="Above" side="top">
              <Button size="sm">Top</Button>
            </Tooltip>
            <Tooltip content="To the right" side="right">
              <Button size="sm">Right</Button>
            </Tooltip>
            <Tooltip content="Below, with a shortcut" side="bottom" shortcut="Mod+K">
              <Button size="sm">Bottom</Button>
            </Tooltip>
            <Tooltip content="To the left" side="left">
              <Button size="sm">Left</Button>
            </Tooltip>
          </Spec>
          <Spec label="Popover">
            <Popover label="Grid" trigger={<Button id="demo-grid">Grid settings</Button>} className="g-grid-settings">
              {({ close }) => (
                <>
                  <Field label="Spacing">
                    <NumberField value={spacing} onChange={setSpacing} min={8} max={400} suffix="px" />
                  </Field>
                  <Field label="Snap">
                    <Switch checked={on} onChange={setOn} />
                  </Field>
                  <Divider />
                  <Row justify="end">
                    <Button size="sm" onClick={close}>
                      Done
                    </Button>
                  </Row>
                </>
              )}
            </Popover>
          </Spec>
          <Spec label="Dialog">
            <Button id="demo-confirm" variant="danger" onClick={() => setConfirmOpen(true)}>
              Delete layer…
            </Button>
          </Spec>
        </Group>

        <Group title="Window">
          <Spec label="A head that holds a name; moved by its head">
            <WindowStand>
              {(moved) => (
                <FloatWindow title="Phases" head={<strong>Pilot, 2 of 3</strong>} closeLabel="Hide the phases’ window" onClose={() => {}} moveTitle="Move the phases’ window" {...moved} style={{ width: 280 }}>
                  <Button size="sm">Roadmap</Button>
                </FloatWindow>
              )}
            </WindowStand>
          </Spec>
          <Spec label="A body that scrolls past its most; moved by its head">
            <WindowStand>
              {(moved) => (
                <FloatWindow title="Watch" closeLabel="Hide the watch window" onClose={() => {}} moveTitle="Move the watch window" {...moved} bodyMost={96} style={{ width: 280 }}>
                  {['Working: 1', 'In line: none', 'Inside: 1', 'Last: done, 09:40', 'Visits: 1', 'So far: 14 min', 'Cost: $1.14', 'Tokens: 96k'].map((value) => (
                    <div key={value}>{value}</div>
                  ))}
                </FloatWindow>
              )}
            </WindowStand>
          </Spec>
        </Group>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        width={380}
        title="Delete the layer “Data”?"
        description="Its 6 shapes and 4 connectors go with it. You can undo this."
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)}>Keep layer</Button>
            <Button variant="danger" data-autofocus onClick={() => setConfirmOpen(false)}>
              Delete layer
            </Button>
          </>
        }
      />
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="g-group">
      <h3 className="g-group__title">{title}</h3>
      {children}
    </section>
  )
}

type Moved = Required<Pick<FloatWindowProps, 'at' | 'onPlace' | 'within'>>

/** A stand for a stage: the window of a row moves inside its dashed frame, and the stand says where a person put it. It keeps its width in a row that is short of room: a stand as narrow as its window shows no move sideways. */
function WindowStand({ children }: { children: (moved: Moved) => ReactNode }) {
  const [stand, setStand] = useState<HTMLDivElement | null>(null)
  const [at, setAt] = useState<Moved['at']>(null)
  const within = useCallback(() => {
    const box = stand?.getBoundingClientRect()
    return box ? { corner: { x: box.left, y: box.top }, box: { x: 0, y: 0, width: box.width, height: box.height } } : null
  }, [stand])
  return (
    <div ref={setStand} style={{ position: 'relative', flexShrink: 0, width: 440, height: 240, border: '1px dashed var(--line-strong)' }}>
      {children({ at, onPlace: setAt, within })}
      <small style={{ position: 'absolute', right: 6, bottom: 4, color: 'var(--text-muted)' }}>{at ? `Kept at ${at.x}, ${at.y}` : 'At its first place'}</small>
    </div>
  )
}

function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="g-spec">
      <span className="g-spec__label">{label}</span>
      <div className="g-spec__body">{children}</div>
    </div>
  )
}


const HARNESSES: Array<SelectOption<string>> = [
  { value: 'claude', label: 'Claude Code', description: 'Installed' },
  { value: 'codex', label: 'Codex', description: 'Installed' },
  { value: 'kiro', label: 'Kiro', description: 'Not installed', disabled: true },
]

/** Simple line pictures for the tile grid: what a shape family's tiles look like, without the real artwork. */
function tilePicture(sides: number): ReactNode {
  const points = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2
    return `${(22 + 17 * Math.cos(a)).toFixed(1)},${(22 + 17 * Math.sin(a)).toFixed(1)}`
  }).join(' ')
  return (
    <svg viewBox="0 0 44 44" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.75">
      <polygon points={points} strokeLinejoin="round" />
    </svg>
  )
}

const FAMILY: Tile[] = [
  { id: 'planner', label: 'Planner', picture: tilePicture(3), description: 'Breaks a goal into steps' },
  { id: 'coder', label: 'Coder', picture: tilePicture(4) },
  { id: 'reviewer', label: 'Reviewer', picture: tilePicture(5) },
  { id: 'tester', label: 'Tester', picture: tilePicture(6) },
  { id: 'orchestrator', label: 'Orchestrator', picture: tilePicture(7), description: 'Hands work to the others' },
  { id: 'researcher', label: 'Researcher', picture: tilePicture(8) },
  { id: 'retired', label: 'Retired', picture: tilePicture(9), disabled: true },
  { id: 'watcher', label: 'Watcher of long-running jobs', picture: tilePicture(10) },
]

const REPLY =
  'I added a review agent between the pull request and the pipeline, and moved the pipeline down to make room. ' +
  'The reviewer reads every pull request and either sends it on or returns it with comments.'

/** What the menu a chord opens offers: the "What if" button of a playback bar. */
const WHAT_IFS = [
  { id: 'twice', label: 'Twice the work' },
  { id: 'slower', label: 'A slower model' },
  { id: 'unreviewed', label: 'No human review' },
]

/** A list longer than any window, for the menu that keeps its last group in view: thirty days of one factory. */
const DAYS = Array.from({ length: 30 }, (_, i) => ({ id: `day-${i + 1}`, label: `Working day ${i + 1}` }))

/**
 * Rows with three strings: a name, what the scenario holds (the note) and what it is about. The note of the last
 * one does not fit beside its name in a menu as wide as a menu gets, and takes a line of its own.
 */
const SCENARIOS = [
  { id: 'close', label: 'Month-end close', note: 'told in 12 steps', description: 'Acme closes its books for October.' },
  { id: 'mail', label: 'Every email, then in batches', note: 'work keeps arriving for 5 days', description: 'Mail is read as it comes and answered four times a day.' },
  { id: 'budget', label: 'A budget runs out', note: '40 at once' },
  {
    id: 'night',
    label: 'The alarm at night that nobody heard',
    note: 'told in 14 steps, then 40 at once',
    description: 'An alarm goes at three in the morning and waits for a person until nine.',
  },
]

/**
 * The pieces the agent panel and the tool rail are built from: tabs, a message list, a message box, a flyout.
 * And five that a view's side tab, its playback bar, its picker and its floating bar asked for: a menu that a
 * chord opens, a long menu whose actions stay in view, a section its owner folds, a row with a note, a menu that
 * opens above or beside its button.
 */
function PanelPieces() {
  const [tab, setTab] = useState('agent')
  const [harness, setHarness] = useState<string | null>('claude')
  const [draft, setDraft] = useState('')
  const [asked, setAsked] = useState<string[]>(['Add a review agent between the pull request and the pipeline'])
  /** How many characters of the reply have "arrived"; null when no answer is on its way. */
  const [arrived, setArrived] = useState<number | null>(REPLY.length)
  const [flyout, setFlyout] = useState(false)
  const [armed, setArmed] = useState('coder')
  const [whatIf, setWhatIf] = useState('twice')
  const [day, setDay] = useState('day-22')
  const [scenario, setScenario] = useState('close')
  /** The fold of "Load" lives here, not in the section: the switch beside it and the section's header both set it. */
  const [loadOpen, setLoadOpen] = useState(true)
  const [pieces, setPieces] = useState<number | null>(40)
  const [loadName, setLoadName] = useState('Month-end close')
  const [reviewers, setReviewers] = useState<number | null>(2)
  const railButton = useRef<HTMLButtonElement>(null)
  const familyButton = useRef<HTMLButtonElement>(null)
  const busy = arrived !== null && arrived < REPLY.length
  const whatIfs: MenuItem[] = WHAT_IFS.map((w) => ({ ...w, checked: w.id === whatIf, onSelect: () => setWhatIf(w.id) }))
  /** The days scroll; the line with `pin` and the four actions under it do not. */
  const days: MenuItem[] = [
    ...DAYS.map((d) => ({ ...d, checked: d.id === day, onSelect: () => setDay(d.id) })),
    { type: 'separator', pin: true },
    {
      id: 'new',
      label: 'New scenario',
      icon: <Plus />,
      submenu: [
        { id: 'new-empty', label: 'Empty' },
        { id: 'new-from-here', label: 'From the day in hand' },
      ],
    },
    { id: 'duplicate', label: 'Duplicate', icon: <Copy /> },
    { id: 'rename', label: 'Rename', icon: <Pencil /> },
    { id: 'delete', label: 'Delete', icon: <Trash />, danger: true },
  ]
  const scenarios: MenuItem[] = SCENARIOS.map((s) => ({ ...s, checked: s.id === scenario, onSelect: () => setScenario(s.id) }))

  useEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => setArrived((n) => (n === null ? n : Math.min(REPLY.length, n + 6))), 60)
    return () => window.clearTimeout(timer)
  }, [busy, arrived])

  const send = (text: string) => {
    if (!text.trim() || busy) return
    setAsked((list) => [...list, text.trim()])
    setDraft('')
    setArrived(0)
  }

  return (
    <div className="g-board" data-panel-pieces>
      <header className="g-board__head">
        <h2>Panels, chat and flyouts</h2>
        <p>What the agent panel and the tool rail are assembled from.</p>
      </header>

      <div className="g-col">
        <Group title="Tabs, message list, message box">
          <div className="g-chat">
            <Tabs
              id="demo-side"
              aria-label="Side panel"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'design', label: 'Design' },
                { value: 'agent', label: 'Agent', icon: <Bot />, shortcut: 'J', title: 'Build with an agent' },
              ]}
            />
            <TabPanel tabs="demo-side" value="design" hidden={tab !== 'design'} className="g-chat__panel">
              <EmptyState title="Nothing selected" hint="Select a shape to see its properties here." />
            </TabPanel>
            <TabPanel tabs="demo-side" value="agent" hidden={tab !== 'agent'} className="g-chat__panel">
              <MessageList aria-label="Conversation" pinKey={asked.length}>
                {asked.map((text, i) => (
                  <div key={i} className="g-chat__turn">
                    <p className="g-chat__asked">{text}</p>
                    {(i < asked.length - 1 || arrived !== null) && (
                      <>
                        <StatusLine icon={<Check />} tone="ok">
                          Added 1 shape and 2 connectors
                        </StatusLine>
                        <p className="g-chat__answer">
                          {i < asked.length - 1 ? REPLY : REPLY.slice(0, arrived ?? 0)}
                        </p>
                      </>
                    )}
                  </div>
                ))}
                {busy && <StatusLine busy>Writing the answer</StatusLine>}
              </MessageList>
              <div className="g-chat__box">
                <TextArea
                  aria-label="Message"
                  rows={1}
                  maxRows={6}
                  placeholder="Ask the agent to build or change something"
                  value={draft}
                  onChange={setDraft}
                  onSubmit={send}
                />
                <Row justify="between">
                  <Select
                    aria-label="Harness"
                    size="sm"
                    className="g-chat__harness"
                    value={harness}
                    onChange={setHarness}
                    options={HARNESSES}
                  />
                  <Button size="sm" variant="primary" shortcut="Enter" disabled={busy} onClick={() => send(draft)}>
                    Send
                  </Button>
                </Row>
              </div>
            </TabPanel>
          </div>
        </Group>
      </div>

      <div className="g-col">
        <Group title="Flyout and tile grid">
          <Spec label="Beside a button">
            <IconButton
              ref={railButton}
              id="demo-flyout"
              size="lg"
              icon={<Bot />}
              label="Agents: click to place a coder, press the right arrow for the whole family"
              tooltipSide="right"
              active={flyout}
              aria-haspopup="dialog"
              aria-expanded={flyout}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight') return
                e.preventDefault()
                e.stopPropagation()
                setFlyout(true)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                setFlyout(true)
              }}
            />
            <Button
              ref={familyButton}
              size="sm"
              icon={<ChevronRight />}
              aria-expanded={flyout}
              onClick={() => setFlyout((v) => !v)}
            >
              Open the family
            </Button>
            <Flyout
              open={flyout}
              onClose={() => setFlyout(false)}
              anchor={railButton}
              openers={[familyButton]}
              label="Agents"
              className="g-flyout"
            >
              {({ close }) => (
                <TileGrid
                  aria-label="Agents"
                  columns={3}
                  tiles={FAMILY}
                  value={armed}
                  onSelect={(id, e) => {
                    setArmed(id)
                    if (!e.shiftKey) close()
                  }}
                />
              )}
            </Flyout>
          </Spec>
          <Spec label="In a panel">
            <TileGrid
              aria-label="Agents, small"
              size="sm"
              columns={4}
              className="g-tiles"
              tiles={FAMILY}
              value={armed}
              onSelect={setArmed}
            />
          </Spec>
        </Group>
      </div>

      <div className="g-col">
        <Group title="Status line">
          <Spec label="Working">
            <StatusLine busy>Adding 3 shapes and 2 connectors</StatusLine>
          </Spec>
          <Spec label="Done">
            <StatusLine icon={<Check />} tone="ok" action={<Button size="sm" variant="ghost">Show details</Button>}>
              Changed 14 things
            </StatusLine>
          </Spec>
          <Spec label="Failed">
            <StatusLine icon={<CircleAlert />} tone="danger">
              {`The agent stopped: the local server is not running. Start it with ${NAME.npx} serve, in the folder where ${NAME.display} is installed.`}
            </StatusLine>
          </Spec>
          <Spec label="Plain">
            <StatusLine>Working on “Checkout flow”</StatusLine>
          </Spec>
        </Group>
        <Group title="Options with a second line">
          <Spec label="Select">
            <Select aria-label="Harness" value={harness} onChange={setHarness} options={HARNESSES} />
          </Spec>
          <Spec label="Menu">
            <MenuButton
              label="Harness"
              items={HARNESSES.map((h) => ({
                id: h.value,
                label: h.label,
                description: h.description,
                disabled: h.disabled,
                checked: h.value === harness,
                onSelect: () => setHarness(h.value),
              }))}
            />
          </Spec>
        </Group>
        <Group title="Menu button with a shortcut">
          <Spec label="Icon">
            <MenuButton label="What if" icon={<FlaskConical />} shortcut="Shift+6" items={whatIfs} />
            <MenuButton size="sm" label="What if" icon={<FlaskConical />} shortcut="Shift+6" items={whatIfs} />
          </Spec>
          <Spec label="With words">
            <MenuButton label="What if" shortcut="Shift+6" startAtChecked items={whatIfs} />
            <MenuButton size="sm" label="What if" shortcut="Shift+6" items={whatIfs} />
          </Spec>
        </Group>
        <Group title="Long menu with pinned actions">
          <Spec label="Picks a row">
            <MenuButton label={DAYS.find((d) => d.id === day)?.label ?? 'Scenario'} startAtChecked items={days} />
          </Spec>
        </Group>
        <Group title="Section folded from outside">
          <Spec label="Beside it">
            <Switch checked={loadOpen} onChange={setLoadOpen} label="Show the load" />
          </Spec>
          <div className="g-fold">
            <Section title="Load" collapsible open={loadOpen} onOpenChange={setLoadOpen}>
              <Field label="Pieces of work">
                <NumberField value={pieces} onChange={setPieces} min={1} precision={0} />
              </Field>
              <Field label="Named">
                <TextField value={loadName} onChange={setLoadName} />
              </Field>
            </Section>
            <Section title="Keeps its own state" collapsible>
              <Field label="Reviewers">
                <NumberField value={reviewers} onChange={setReviewers} min={1} precision={0} />
              </Field>
            </Section>
          </div>
        </Group>
        <Group title="Menu rows with a note">
          <Spec label="Three strings">
            <MenuButton label="Scenario" startAtChecked items={scenarios} />
          </Spec>
        </Group>
        <Group title="Menu button that opens another way">
          <Spec label="Above">
            <MenuButton label="Above" side="top" items={whatIfs} />
          </Spec>
          <Spec label="Beside">
            <MenuButton label="To the right" side="right" items={whatIfs} />
            <MenuButton label="To the left" icon={<FlaskConical />} side="left" items={whatIfs} />
          </Spec>
        </Group>
      </div>
    </div>
  )
}

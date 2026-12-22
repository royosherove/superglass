/**
 * The Superglass UI kit: every panel, toolbar, menu and dialog is built from these. Reference: docs/ui-kit.md.
 * Import from here only (`import { Button } from '../ui/kit'`); the other files in this folder are internal.
 */
import '../../styles/kit.css'

export { cx } from './cx'
export type { ClassValue } from './cx'

export { Button, IconButton } from './Button'
export type { ButtonProps, IconButtonProps } from './Button'
export { Tooltip } from './Tooltip'
export type { TooltipProps } from './Tooltip'
export { Kbd } from './Kbd'
export type { KbdProps } from './Kbd'

export { ContextMenu, MenuBar, MenuButton } from './Menu'
export type { ContextMenuProps, MenuActionItem, MenuBarProps, MenuButtonProps, MenuItem } from './Menu'
export { Popover, PopoverAt } from './Popover'
export type { PopoverAtProps, PopoverProps } from './Popover'
export { Dialog } from './Dialog'
export type { DialogProps } from './Dialog'
export { Flyout } from './Flyout'
export type { FlyoutProps } from './Flyout'
export { FloatWindow } from './FloatWindow'
export type { FloatWindowProps, WindowFrame } from './FloatWindow'
export { shrunk } from './headDrag'
export type { Point } from './headDrag'
export { KEYBOARD_ENTRY, keyboardEntry } from './keyboardEntry'
export { fetchedBody } from './fetchedBody'
export type { FetchedBody } from './fetchedBody'
export { TypingAhead } from './TypingAhead'
export type { TypedAhead, TypingAheadProps } from './TypingAhead'

export { Slider } from './Slider'
export type { SliderProps } from './Slider'
export { NumberField } from './NumberField'
export type { NumberFieldProps } from './NumberField'
export { TextArea, TextField } from './TextField'
export type { TextAreaProps, TextFieldProps } from './TextField'
export { Select } from './Select'
export type { SelectOption, SelectProps } from './Select'
export { Segmented } from './Segmented'
export type { SegmentedOption, SegmentedProps } from './Segmented'
export { Checkbox, Switch } from './Switch'
export type { CheckboxProps, SwitchProps } from './Switch'
export { Chip, ColorField, ColorPanel, Swatch } from './ColorField'
export type { ColorFieldProps, ColorPanelProps, ColorSwatch, FirstChoice, SwatchProps } from './ColorField'
export { sameColor } from './color'

export { Tabs, TabPanel } from './Tabs'
export type { TabOption, TabPanelProps, TabsProps } from './Tabs'
export { TileGrid } from './TileGrid'
export type { Tile, TileButtonProps, TileGridProps } from './TileGrid'
export { MessageList } from './MessageList'
export type { MessageListProps } from './MessageList'

export { Divider, EmptyState, Field, Progress, Row, Section, Spinner, StatusLine } from './Layout'
export type {
  DividerProps,
  EmptyStateProps,
  FieldProps,
  ProgressProps,
  RowProps,
  SectionProps,
  SpinnerProps,
  StatusLineProps,
} from './Layout'
export { Toolbar, ToolbarGroup } from './Toolbar'
export type { ToolbarGroupProps, ToolbarProps } from './Toolbar'

/** For a key handler of your own on a kit field: true for a key that belongs to an input method composing a word. */
export { isImeKey } from './chord'
/** For a dialog whose main button says Mod+Enter: the chord runs it from any control of the dialog. */
export { useModEnter } from './useModEnter'
/** For a control of your own whose key stands in its tooltip and not beside its word: the chord as `aria-keyshortcuts` says it. */
export { ariaKeyShortcut } from './chord'

export type { Align, Side } from './placement'

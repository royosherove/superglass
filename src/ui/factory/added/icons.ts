import { Activity, Bot, Brain, Clock, Coins, Cpu, Database, Eye, Flag, Gauge, Hourglass, Inbox, Layers, List, Puzzle, Receipt, Scale, Shield, Table, Target, Timer, Users, Wallet, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ViewIcon } from '../../../extend/view/vocabulary'

/**
 * The twenty-four icons a described view may wear (`VIEW_ICONS` of the pure vocabulary), each imported by its
 * name: never the whole library. A test holds this table to that list.
 */
export const ICONS: Readonly<Record<ViewIcon, LucideIcon>> = {
  puzzle: Puzzle,
  coins: Coins,
  clock: Clock,
  gauge: Gauge,
  users: Users,
  shield: Shield,
  layers: Layers,
  list: List,
  table: Table,
  flag: Flag,
  timer: Timer,
  hourglass: Hourglass,
  activity: Activity,
  bot: Bot,
  brain: Brain,
  cpu: Cpu,
  database: Database,
  inbox: Inbox,
  wallet: Wallet,
  receipt: Receipt,
  target: Target,
  zap: Zap,
  scale: Scale,
  eye: Eye,
}

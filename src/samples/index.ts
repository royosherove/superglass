import { applyShapeTheme } from '../model/themes'
import type { ArchDocument } from '../model/types'
import { PANEL_UNDER_DRAWING } from '../factory/words/shellNames'
import { NAME } from '../name.mjs'
import { abstractFactory } from './abstract/abstractFactory'
import { artTest } from './artTest'
import type { CategoryId } from './categories'
import { oneStation } from './abstract/oneStation'
import { agentcoreOnAws } from './aws/agentcoreOnAws'
import { attackTree } from './bikeShare/attackTree'
import { bookingSiteInLayers } from './bikeShare/bookingSiteInLayers'
import { c4Deployment } from './bikeShare/c4Deployment'
import { c4InLayers } from './bikeShare/c4InLayers'
import { c4Model } from './bikeShare/c4Model'
import { oneServerToTwoRegions } from './bikeShare/cloud'
import { dataFlows } from './bikeShare/dataFlows'
import { movingToTheCloud } from './bikeShare/move'
import { stationsOnTheNetwork } from './bikeShare/network'
import { officeInLayers } from './bikeShare/officeInLayers'
import { bikeShareAtNight } from './bikeShare/night'
import { releaseInSteps } from './bikeShare/release'
import { rideRequest } from './bikeShare/rideRequest'
import { threatsAndFixes, threatsInLayers } from './bikeShare/threats'
import { threatsByTrust } from './bikeShare/threatsByTrust'
import { watchedServiceInLayers } from './bikeShare/watchedServiceInLayers'
import { APPS_TO_WAREHOUSE_CARD_NAME, appsToWarehouse } from './businessApps/appsToWarehouse'
import { RECORDINGS_TO_TABLES_CARD_NAME, recordingsToTables } from './dataPlatforms/recordingsToTables'
import { eventPipeline, whenAnEventFails } from './eventPipeline'
import { agentPlatform } from './factory/agentPlatform'
import { alarmAtNight } from './factory/alarmAtNight'
import { emailsFiltered } from './factory/emailsFiltered'
import { builtTheFastLane, builtTheOldWay } from './factory/howArch3dIsBuilt'
import { lineToFinish } from './factory/lineToFinish'
import { reviewBottleneck } from './factory/reviewBottleneck'
import { ticketToPullRequest } from './factory/ticketToPullRequest'
import { ticketInThreePhases } from './factory/ticketInThreePhases'
import { factoryPack } from './factoryPack'
import { layeredSystem } from './layeredSystem'
import { failedRun } from './loops/failedRun'
import { fiveLoops } from './loops/fiveLoops'
import { fromProduction } from './loops/fromProduction'
import { innerLoop } from './loops/innerLoop'
import { reviewByRisk } from './loops/reviewByRisk'
import { FACTORY_FOLDER_EXAMPLES } from './openFactory/ticketLine'
import { dataLeavesThroughAStaffAccount } from './response/insider'
import { ransomware } from './response/ransomware'
import { sixThreatsAndResponses } from './response/sixThreats'
import { stolenAccessKey } from './response/stolenKey'
import { householdBudget } from './sankey/budget'
import { energyBalance } from './sankey/energy'
import { shopFunnel } from './sankey/funnel'
import { agentRunTokens } from './sankey/tokens'
import { aiSoftwareFactory } from './softwareFactory'
import { homeLoops, kitchen, loopsThroughShapes, nestedHomeLoops, playingHomeLoops, tiny, twoFlowsAndALoop } from './testing'
import { whiteboardWorkflow } from './whiteboard'
import { workflowFlat, workflowInLayers } from './workflow'

/**
 * Built-in example diagrams: what a first-time visitor sees, and what the examples browser offers.
 * Each one is built fresh on every load, so editing an example never changes the next copy of it.
 *
 * An example opens in the shape theme new diagrams start in (the first theme that has artwork, else the classic
 * basic shapes); switching the theme afterwards re-skins it like any other diagram (see builder.ts). The one
 * exception is the whiteboard drawing, which opens in the classic shapes and is not made of concepts at all,
 * so it stays the drawing it is in every theme (see whiteboard.ts).
 *
 * The first five are the AI factory examples (docs/design/ai-factory-spec.md, 7.4, A to E; src/samples/factory):
 * each is a factory with scenarios of its own, to tell, simulate and observe. They come first in the list, and
 * factory/factory.test.ts proves what each one claims. The first of them is
 * the reference, "Agent platform 2027": the first card of the browser, and what a browser that has never run
 * the app opens; it says how it opens (`opens`), and browser/open.ts shows it so. "AI software factory", the
 * example that was there first, has scenarios of its own as well (7.4, F) and keeps its place among the other
 * examples.
 *
 * The last example is made with gaps on purpose, to be finished ("A line to finish"): it is the last card of
 * its tab.
 *
 * Each example names its kind (`category`, one of categories.ts): the browser shows it under that kind's tab,
 * and the first example of each kind that says `startHere` on "Start here" as well (browser/catalog.ts).
 *
 * To add one: write a function that returns the document (builder.ts keeps that short) and list it below.
 * samples.test.ts then holds it to the same standard as the others, in the classic shapes and in artwork
 * themes: on the grid, nothing overlapping, connectors clear of shapes and of the captions under them, labels
 * that fit, a data flow with a start and an end. The diagrams its shapes explode into (insideAgent.ts and
 * friends) are held to that standard too.
 */

export interface SampleInfo {
  id: string
  name: string
  /** One sentence for the examples browser (two for an example to finish: what it is, and what to do with it). */
  description: string
  /**
   * The kind of example it is: the tab of the examples browser that holds its card. Every example with a card
   * names one; a diagram the browser leaves out names none.
   */
  category?: CategoryId
  /**
   * True for the AI factory examples that come first in the list: the five of 7.4, A to E, each a factory with
   * scenarios of its own. (Another example may have scenarios too.) Which tab shows a card is said by
   * `category`, not by this.
   */
  factory?: boolean
  /** True for diagrams that exist for tests and screenshots rather than for people; they come last in the list. */
  testing?: boolean
  /**
   * True for a diagram the examples browser leaves out: it is opened by its id (`?sample=<id>`). Every diagram
   * for testing is: the browser is for examples a person would open.
   */
  unlisted?: boolean
  /**
   * How the example opens: the view mode, and the saved view whose pose the camera takes (by its name). The
   * app's own start is the flat view, so an example that is meant to be seen in 3D says so; absent, it opens
   * in the view mode the stage is in (docs/design/ai-factory-spec.md, 2.11).
   *
   * `flatTopRoom`: how many px an example that is opened by its card in the flat view keeps free at the top of
   * the stage, where the fit of the stage keeps the strip of the bars free as at the foot: the drawing opens a
   * little larger, its foot where the fit puts it (browser/flatStartPart.ts). An entry that says this alone
   * names no view mode: the example opens in the one the stage is in, and in the 3D view as the stage frames it.
   */
  opens?: { mode?: '2d' | '3d'; view?: string; flatTopRoom?: number }
  /** True for an example made with gaps, to finish: it comes last of the examples. */
  toFinish?: boolean
}

interface Sample extends SampleInfo {
  /** Builds the document in a shape theme; left out, the theme new diagrams start in. */
  build: (theme?: string) => ArchDocument
}

/** For the diagrams that are put together by hand rather than with the builder: they have no concept shapes to re-skin. */
const inTheme = (build: () => ArchDocument) => (theme?: string) => (theme === undefined ? build() : applyShapeTheme(build(), theme))

const REGISTRY: Sample[] = [
  {
    id: 'agent-platform-2027',
    name: 'Agent platform 2027',
    // No number of scenarios: the document has the specification's and those the first build added, and a card
    // that counts them is wrong the day one is added (browser/thumbnail.test.ts holds a card that counts to its document).
    description: 'A whole agent platform in eight layers, from people and signals down to computers and systems of record, with scenarios that show its ideas.',
    category: 'ai-factories',
    factory: true,
    // Eight layers one above the other say little in the flat view: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: agentPlatform,
  },
  {
    id: 'ticket-to-pull-request',
    name: 'Ticket to merged pull request',
    description: 'One ticket becomes a merged pull request: a coding agent on a cloud computer, CI, a reviewer agent and one person at the gate, told step by step.',
    category: 'ai-factories',
    factory: true,
    build: ticketToPullRequest,
  },
  {
    id: 'review-bottleneck',
    name: 'Review becomes the bottleneck',
    description: 'Six coding agents and two reviewers for a week: the line forms at review, with what-ifs to try, from more reviewers to reviewer agents for the routine changes.',
    category: 'ai-factories',
    factory: true,
    build: reviewBottleneck,
  },
  {
    id: 'emails-filtered',
    name: 'Every email, filtered, answered',
    description: 'A mailbox as a stream of events: a listener and a filter, an agent that drafts each reply, a person who approves it, and the same day in batches as a what-if.',
    category: 'ai-factories',
    factory: true,
    build: emailsFiltered,
  },
  {
    id: 'alarm-at-night',
    name: 'An alarm at 2 a.m.',
    description: 'A production alarm at two in the morning: the agent investigates alone, and one approval waits for the on-call engineer.',
    category: 'ai-factories',
    factory: true,
    build: alarmAtNight,
  },
  {
    id: 'agentcore-on-aws',
    name: 'AgentCore agent with a gateway (AWS)',
    description: 'A client calls an agent on AgentCore, which calls an API and a tool behind a gateway: every shape says what it stands for in an AWS account, so a recorded request plays on it.',
    category: 'ai-factories',
    factory: true,
    build: agentcoreOnAws,
  },
  {
    id: 'ticket-in-three-phases',
    name: 'Ticket to pull request in three phases',
    description: 'One line in three phases, Today, Pilot and Scale: a reviewer agent comes in between Build and Review, a pipeline takes over the manual deploy, and Review has six at once.',
    category: 'ai-factories',
    factory: true,
    build: ticketInThreePhases,
  },
  {
    id: 'built-the-old-way',
    name: `How ${NAME.display} was built: the old way`,
    description: `The old way of building ${NAME.display} with one AI lead: on its last night a piece took 78 minutes to build and 5.9 hours more to reach main, both at the median.`,
    category: 'ai-factories',
    factory: true,
    build: builtTheOldWay,
  },
  {
    id: 'built-the-fast-lane',
    name: `How ${NAME.display} is built: the fast lane`,
    description: `The fast lane that builds ${NAME.display} since 5 December 2026: a finished commit is on main 17 minutes later at the median, and the whole browser suite runs after the landing.`,
    category: 'ai-factories',
    factory: true,
    build: builtTheFastLane,
  },
  {
    id: 'workflow-3d',
    name: 'Delivery workflow in layers',
    // Three lines on its card, like its neighbours: a fourth makes the whole first row of the browser taller.
    description: 'From a production issue to a deployed feature, every step a picture, with people, the workflow and AI agents on three layers.',
    category: 'process',
    // People, the workflow and the agents stand on three sheets, which the flat view lays on one: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: workflowInLayers,
  },
  {
    id: 'dev-workflow',
    name: 'Delivery workflow',
    description: 'The same delivery workflow flat on a single layer, the way it reads on a slide.',
    category: 'process',
    // One sheet, the way it reads on a slide: every name can be read in the flat view, so it opens there, also after its twin in layers.
    opens: { mode: '2d' },
    build: workflowFlat,
  },
  {
    id: 'factory-pack',
    name: 'Shape pack',
    description: 'Every shape of the software factory pack on one sheet, section by section, for looking at an icon set and comparing sets.',
    category: 'ai-factories',
    build: factoryPack,
  },
  {
    id: 'ai-software-factory',
    name: 'AI software factory',
    description:
      'Four layers of an AI software factory: people and channels, agents, models and context, and the delivery line down to production.',
    category: 'ai-factories',
    build: aiSoftwareFactory,
    // In the flat view its rows stand close: with the strip at the top of the stage given to the drawing every name can be read, in a window of 1280 by 720 too. It names no view mode: a person in the 3D view stays there.
    opens: { flatTopRoom: 12 },
  },
  {
    id: 'abstract-one-station',
    name: 'One station, filled two ways',
    description:
      'One station of a software factory and its three needs as abstract slots, then filled with real products in two ways.',
    category: 'factory-specs',
    // Three sheets, the lowest empty in the first phase, say little in the flat view: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: oneStation,
  },
  {
    id: 'abstract-factory',
    name: 'Abstract factories with phases',
    description:
      'An abstract software factory, before any tool is chosen: stations, gates and slots, then filled three ways with real products.',
    category: 'factory-specs',
    build: abstractFactory,
  },
  {
    id: 'open-factory-ticket-line',
    name: FACTORY_FOLDER_EXAMPLES.ticketLine.name,
    description:
      "A help desk's ticket line, drawn from a factory folder in the Open Factory Spec, an open format that describes a software factory as files: stages, a gate, workers and what starts the work.",
    category: 'factory-specs',
    // Four sheets one over the other: in 3D all four are whole in view, so it opens there. The drawing is its reader's and has no saved view: the stage frames it.
    opens: { mode: '3d' },
    // Kept as a diagram file, so it has no shapes of the builder to re-skin.
    build: inTheme(FACTORY_FOLDER_EXAMPLES.ticketLine.build),
  },
  {
    id: 'open-factory-page-line',
    name: FACTORY_FOLDER_EXAMPLES.pageLine.name,
    description:
      "A handbook team's page line, drawn from a factory folder in the Open Factory Spec: five stages, two gates, four workers, a scorer and a benchmark.",
    category: 'factory-specs',
    // Four sheets and a kept diagram file, as the ticket line: it opens in 3D. Its view Overview is laid over the kept drawing and looks from a little higher and nearer than the stage frames it, so every name and sign can be read.
    opens: { mode: '3d', view: 'Overview' },
    build: inTheme(FACTORY_FOLDER_EXAMPLES.pageLine.build),
  },
  {
    id: 'whiteboard-workflow',
    name: 'Delivery workflow, as drawn on the whiteboard',
    description:
      'The delivery workflow the way it was first drawn: plain boxes in the colours and lettering of the whiteboard, on three layers.',
    category: 'process',
    build: whiteboardWorkflow,
  },
  {
    id: 'layered-system',
    name: 'Layered system',
    description: 'An online shop on three layers (experience, services and data), set up so you can play its traffic.',
    category: 'architecture',
    build: layeredSystem,
  },
  {
    id: 'bike-share-at-night',
    name: 'A bike share at night',
    description: 'The jobs a bike share runs at night, in the drawing look Dark, with lines that glow, icons in one colour and a title in the monospace font.',
    category: 'architecture',
    // One sheet: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: bikeShareAtNight,
  },
  {
    id: 'event-pipeline',
    name: 'Event pipeline',
    description: 'Producers publish to a stream that fans every event out to three consumers and their stores.',
    category: 'data',
    build: eventPipeline,
  },
  {
    id: 'when-an-event-fails',
    name: 'When an event fails',
    description: 'The event pipeline with a second layer under it: failed events wait in a dead-letter queue until they are replayed.',
    category: 'data',
    // What fails drops to the sheet below: that is seen where the sheets stand apart, so it opens in 3D.
    opens: { mode: '3d', view: 'Overview' },
    build: whenAnEventFails,
  },
  {
    id: 'recordings-to-tables',
    name: RECORDINGS_TO_TABLES_CARD_NAME,
    description: 'Two roads from measurement recordings to tables, drawn with the shapes of Data platforms: Parquet files in a data lake are read in place, or loaded each night.',
    category: 'data',
    // Kept as a diagram file, so it has no shapes of the builder to re-skin.
    build: inTheme(recordingsToTables),
  },
  {
    id: 'apps-to-warehouse',
    name: APPS_TO_WAREHOUSE_CARD_NAME,
    description: 'A CRM, a help desk and an online shop feed one data warehouse through a data connector; a dashboard and an agent read it.',
    category: 'data',
    // Kept as a diagram file, so it has no shapes of the builder to re-skin.
    build: inTheme(appsToWarehouse),
  },
  {
    id: 'release-in-steps',
    name: 'A release, rolled out in steps',
    description: 'A new version takes over from the old one in phases: one server first, then half of them, then all.',
    category: 'operations',
    // One sheet whose servers come and go by phase: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: releaseInSteps,
  },
  {
    id: 'watched-service-in-layers',
    name: 'A watched service in layers',
    description: 'A rentals service on two layers: dotted lines lead down from two checks to the load balancer and the server, none to the database.',
    category: 'operations',
    // What answers a rider and who is paged are two sheets, and the lines between them are seen where the sheets stand apart: it opens in 3D.
    opens: { mode: '3d', view: 'Overview' },
    build: watchedServiceInLayers,
  },
  {
    id: 'threats-and-fixes',
    name: "Threats to a rider's app, and the fixes",
    description: "A threat model of a bike share: two trust boundaries, four security threats as they were found, and the same drawing once they are fixed.",
    category: 'security',
    // One sheet whose warnings and fixes come and go by phase: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: threatsAndFixes,
  },
  {
    id: 'threats-in-layers',
    name: "Threats to a rider's app, in layers",
    description: 'The same threat model on two layers, the bike share below and what was found above: in 3D each warning points down at what it strikes.',
    category: 'security',
    // What was found stands on a sheet over the system: that is seen where the sheets stand apart, so it opens in 3D.
    opens: { mode: '3d', view: 'Overview' },
    build: threatsInLayers,
  },
  {
    id: 'threats-by-trust',
    name: "A bike share's trust levels, on storeys",
    description: 'A threat model of a bike share on three layers, the least trusted on top: a flow into more trust falls, a flow out of it climbs, and one flow goes from the street straight to the data.',
    category: 'security',
    // From above every name and every picture on a shape is large enough to read, so it opens there; from the side, its
    // other saved view, each flow between two trust levels is seen as a line that falls or climbs.
    opens: { mode: '3d', view: 'From above' },
    build: threatsByTrust,
  },
  {
    id: 'attack-tree',
    name: 'Ride without paying: an attack tree',
    description: 'An attack tree of a bike share, one kind of threat model: the goal at the top, AND and OR nodes under it, and single steps at the bottom, on four layers, one for each row, so the tree stands in the 3D view.',
    category: 'security',
    // One layer a row: the tree stands in the 3D view alone, and every name can be read there, so it opens there.
    opens: { mode: '3d', view: 'Standing' },
    build: attackTree,
  },
  {
    id: 'data-flows',
    name: "A bike share's data flows, with trust boundaries",
    description: 'A data flow diagram of a bike share, one kind of threat model, on two layers with what is outside the bike share on top: processes, data stores and outside parties in dashed trust boundaries, with marks for assets, controls and threat actors, and two flows across a boundary that name no encrypted protocol, left for a check of the model to find.',
    category: 'security',
    // Every name and the words on every flow can be read in the flat view, in a window of 1280 by 720 and in one of 1280 by 800, so it opens there: its two levels stand in the 3D view.
    opens: { mode: '2d' },
    build: dataFlows,
  },
  {
    id: 'ride-request',
    name: 'A ride request, hop by hop',
    description: "A process flow diagram of one ride request, one kind of threat model: the rider's app, a gateway, two services, their data and the payment provider, a dashed line for each trust boundary, each request and its answer as two flows with their words, on two layers: the request above what paying asks.",
    category: 'security',
    // Every name and the words on every flow can be read in the flat view, so it opens there: its two layers stand in the 3D view.
    opens: { mode: '2d' },
    build: rideRequest,
  },
  {
    id: 'stolen-access-key',
    name: 'A stolen access key',
    description: 'An incident response playbook for a stolen access key, a case of spoofing and elevation of privilege: who does what and in which order, to walk step by step as an exercise.',
    category: 'security',
    // Every name can be read in the flat view, so it opens there: who stands above and what lies below is seen in the 3D view.
    opens: { mode: '2d' },
    build: stolenAccessKey,
  },
  {
    id: 'ransomware-in-a-cloud-account',
    name: 'Ransomware in a cloud account',
    description: 'An incident response playbook for ransomware in a cloud account, a case of tampering and denial of service: stop the damage first, then find out whether the backups still hold.',
    category: 'security',
    // Every name can be read in the flat view, so it opens there: who stands above and what lies below is seen in the 3D view.
    opens: { mode: '2d' },
    build: ransomware,
  },
  {
    id: 'data-leaves-through-a-staff-account',
    name: 'Data leaves through a staff account',
    description: 'An incident response playbook for data that leaves through a staff account (an insider threat), a case of information disclosure and repudiation: what is kept as evidence before anything is switched off, and who decides.',
    category: 'security',
    // Every name can be read in the flat view, so it opens there: who stands above and what lies below is seen in the 3D view.
    opens: { mode: '2d' },
    build: dataLeavesThroughAStaffAccount,
  },
  {
    id: 'six-threats-and-responses',
    name: 'A bike share: six threats and which have a response',
    description: 'A threat model and incident response in one drawing: the six kinds of threat of STRIDE at six parts of a bike share, and two incidents that the team has a response for, with lines down to the threats they cover; tampering and denial of service have none yet.',
    category: 'security',
    // Every name and the words on every flow can be read in the flat view, so it opens there: the responses stand over the bike share in the 3D view.
    opens: { mode: '2d' },
    build: sixThreatsAndResponses,
  },
  {
    id: 'c4-three-levels',
    name: 'A bike share in three levels',
    description: "A C4 model of a city's bike share: its system context, the containers inside the system and what is inside each container.",
    category: 'c4',
    // Each level is one sheet: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: c4Model,
  },
  {
    id: 'c4-deployment',
    name: 'Where a bike share runs',
    description: "A C4 deployment diagram of a city's bike share: each container stands in the node that runs it, and a node may stand inside a node.",
    category: 'c4',
    // One sheet of nodes that hold nodes: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: c4Deployment,
  },
  {
    id: 'c4-in-layers',
    name: 'A bike share in layers',
    description: "A C4 model of a city's bike share on three layers: who uses it, the containers it is made of, and a dotted line from each to its machine.",
    category: 'c4',
    // Three sheets one over the other say little in the flat view: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: c4InLayers,
  },
  {
    id: 'one-server-to-two-regions',
    name: 'From one server to two regions',
    description: "A bike share's booking site in the cloud grows in three phases: one server, then a load balancer and two servers, then a second region.",
    category: 'cloud',
    // One sheet of zones inside zones, whose servers come by phase: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: oneServerToTwoRegions,
  },
  {
    id: 'moving-to-the-cloud',
    name: 'A bike share moves to the cloud',
    description: "A bike share leaves its old data centre for the cloud: three stores are each copied to their like along curved lines that run side by side as one bundle, and the riders switch over on a dashed line of its own.",
    category: 'cloud',
    // One sheet of two zones and the lines between them: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: movingToTheCloud,
  },
  {
    id: 'booking-site-in-layers',
    name: 'A booking site in layers',
    description: 'A booking site in the cloud on two layers: dotted lines lead down from the site to a server in each of two zones, and from its bookings to a database in only one of them.',
    category: 'cloud',
    // What a booking passes through and which zone runs each part are two sheets, and the lines between them are seen where the sheets stand apart: it opens in 3D.
    opens: { mode: '3d', view: 'Overview' },
    build: bookingSiteInLayers,
  },
  {
    id: 'stations-on-the-network',
    name: 'Bike stations on the network',
    description: "A bike share's stations, depot and office on one network, in three phases: 4G only, then fibre, then a spare link.",
    category: 'network',
    // One sheet of four sites round the internet, whose lines change by phase: every name can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: stationsOnTheNetwork,
  },
  {
    id: 'office-network-in-layers',
    name: 'An office network in layers',
    description: 'An office network on two layers: staff and guests are on separate networks above, and dotted lines lead down to the one Wi-Fi and switch they share.',
    category: 'network',
    // Which network a thing is in and which device it hangs on are two sheets, and the lines between them are seen where the sheets stand apart: it opens in 3D.
    opens: { mode: '3d', view: 'Overview' },
    build: officeInLayers,
  },
  {
    id: 'five-loops',
    name: 'One change, five loops',
    description: 'One change on its way to production and the five loops that can send it back to the coding agent, each one wider and slower than the loop inside it.',
    category: 'loop-engineering',
    // Five rings inside each other on one sheet are read from above: it opens in the flat view.
    opens: { mode: '2d' },
    build: fiveLoops,
  },
  {
    id: 'inner-loop',
    name: 'The inner loop',
    description: 'The four checks a coding agent runs in its own session, each on a loop that answers within seconds, beside the slower loops out to CI and to a person.',
    category: 'loop-engineering',
    // Loops round one shape on one sheet are read from above: it opens in the flat view.
    opens: { mode: '2d' },
    build: innerLoop,
  },
  {
    id: 'failed-run',
    name: 'Who fixes a failed run',
    description: 'Who answers a failed run, in two phases: first the author of the change, which can take hours, then a fixer agent, within minutes.',
    category: 'loop-engineering',
    // Loops on one sheet are read from above: it opens in the flat view.
    opens: { mode: '2d' },
    build: failedRun,
  },
  {
    id: 'review-by-risk',
    name: 'Which changes wait for a person',
    description: 'A reviewer agent answers every pull request within minutes, and only a change that is not low in risk waits for a person, which can take hours.',
    category: 'loop-engineering',
    // Loops on one sheet are read from above: it opens in the flat view.
    opens: { mode: '2d' },
    build: reviewByRisk,
  },
  {
    id: 'from-production',
    name: 'What production sends back',
    description: 'Five loops bring what production shows back up to the steps that build: a rollout answers within minutes, a request from users can take weeks.',
    category: 'loop-engineering',
    // Loops between two sheets say little from above: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: fromProduction,
  },
  {
    id: 'household-budget',
    name: 'A household budget for a month',
    description: 'A Sankey of a month of money: two incomes come together and part into needs, wants and savings, and each band is as wide as its amount.',
    category: 'sankey',
    // One sheet on which every name and amount can be read in the flat view, so it opens there.
    opens: { mode: '2d' },
    build: householdBudget,
  },
  {
    id: 'energy-balance',
    name: "A heat plant's year, with its losses",
    description: 'An energy balance as a Sankey: gas and biomass become heat and electricity, and what the plant and the pipes lose is a bar beside what they deliver.',
    category: 'sankey',
    // As the budget: one sheet that reads in the flat view.
    opens: { mode: '2d' },
    build: energyBalance,
  },
  {
    id: 'shop-funnel',
    name: "A shop's funnel, from visit to order",
    description: 'A Sankey that does not add up, on purpose: at every step fewer go on than came in, and a shape outside the Sankey feeds its first bar.',
    category: 'sankey',
    // As the budget: one sheet that reads in the flat view.
    opens: { mode: '2d' },
    build: shopFunnel,
  },
  {
    id: 'agent-run-tokens',
    name: 'The tokens of an agent run, on three layers',
    description: 'A Sankey on three layers: the steps of an agent run above, the kinds of token they use below them, and the two models that are sent them at the bottom.',
    category: 'sankey',
    // Three sheets one over the other say little in the flat view: it opens in 3D, on its saved view of the whole.
    opens: { mode: '3d', view: 'Overview' },
    build: agentRunTokens,
  },
  {
    id: 'line-to-finish',
    name: 'A line to finish',
    // Two sentences, where every other card has one: they are the specification's (7.4, H), word for word. They name no
    // key: the command line prints them too, and the panel's own button shows its key wherever pressing it works.
    description: `A ticket line with three things left to fix. Open the ${PANEL_UNDER_DRAWING} and fix them.`,
    category: 'ai-factories',
    toFinish: true,
    build: lineToFinish,
  },
  {
    id: 'tiny',
    name: 'Tiny example',
    description: 'Three shapes and two connectors.',
    testing: true,
    unlisted: true,
    build: inTheme(tiny),
  },
  {
    id: 'kitchen',
    name: 'Every shape',
    description: 'All shape kinds and connector styles on two layers.',
    testing: true,
    unlisted: true,
    build: inTheme(kitchen),
  },
  {
    id: 'art-test',
    name: 'Artwork test',
    description: 'Shapes made of their own artwork at several sizes and angles, on two layers, with a diagram inside one of them.',
    testing: true,
    unlisted: true,
    build: artTest,
  },
  {
    id: 'loops',
    name: 'Home and three ends',
    description: 'One shape with a loop to each of three others.',
    testing: true,
    unlisted: true,
    build: inTheme(homeLoops),
  },
  {
    id: 'loops-nested',
    name: 'Loops inside each other',
    description: 'One shape with three ends in a row, one end north of it, and a loop from the last end onward.',
    testing: true,
    unlisted: true,
    build: inTheme(nestedHomeLoops),
  },
  {
    id: 'loops-play',
    name: 'Loops on a drawing that plays',
    description: 'The loops inside each other, with a connector from each shape to the next: a drawing with loops that plays.',
    testing: true,
    unlisted: true,
    build: inTheme(playingHomeLoops),
  },
  {
    id: 'loops-two-flows',
    name: 'Two starting points and a loop',
    description: 'Two rows of three shapes, each with a starting point of its own, and a loop between the two rows.',
    testing: true,
    unlisted: true,
    build: inTheme(twoFlowsAndALoop),
  },
  {
    id: 'loops-through',
    name: 'A loop through three shapes',
    description: 'Four loops that each pass a third shape, on their ring, outside it, inside it and in a row, and one loop of two shapes.',
    testing: true,
    unlisted: true,
    build: inTheme(loopsThroughShapes),
  },
]

/** The example a first-time visitor starts with: the reference, a whole agent platform, its first scenario in hand. */
export const FIRST_RUN_SAMPLE = 'agent-platform-2027'

/** Every sample: the examples in the order the browser shows them, then the diagrams for testing, which it leaves out. */
export const SAMPLES: SampleInfo[] = REGISTRY.map(({ id, name, description, category, factory, testing, unlisted, opens, toFinish }) => ({
  id,
  name,
  description,
  ...(category ? { category } : {}),
  ...(factory ? { factory } : {}),
  ...(testing ? { testing } : {}),
  ...(unlisted ? { unlisted } : {}),
  ...(opens ? { opens: { ...opens } } : {}),
  ...(toFinish ? { toFinish } : {}),
}))

/**
 * Builds a fresh copy of a sample document, or null for an unknown id.
 * `theme` draws it in that shape theme instead of the one it opens in: the theme new diagrams start in, or for
 * the whiteboard drawing the classic shapes (a theme this build does not have gives the classic basic shapes).
 */
export function loadSample(id: string, theme?: string): ArchDocument | null {
  return REGISTRY.find((sample) => sample.id === id)?.build(theme) ?? null
}

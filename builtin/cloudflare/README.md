# Cloudflare services

Cloudflare's services as shapes drawn by Superglass: code, AI, stores, media, the edge before an origin and networks.

**When to use it.** When a system runs on Cloudflare or stands behind it. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes by DNS, through the CDN and the WAF, to a Worker, or through a Tunnel to an origin. A Worker reads and writes
R2, D1, KV and Queues, and calls Workers AI through AI Gateway.

- Pack `cloudflare`: 39 shapes, in the categories Workflows (`superglass catalogue --group Workflows`), Models (`--group Models`), Access and safety
  (`--group "Access and safety"`) and Architecture (`--group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Cloudflare services.
- In the advanced UI: the Library, under Cloudflare services.
- From a terminal: `superglass catalogue --pack cloudflare` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept cloudflare-workers`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"cloudflare-workers"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "cloudflare"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- An LLM gateway here usually goes with: Model (`llm-inference`). A model here usually goes with: Gateway in front (`llm-gateway`).
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Access and safety](../access-and-safety/README.md),
  [Architecture](../architecture/README.md), [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md),
  [Cloud](../cloud/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Models](../models/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md), [Workflows](../workflows/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Cloudflare Workers** (`cloudflare-workers`): Code that runs on Cloudflare when a request comes in.
  - Outline: rounded box. Category: Architecture. Label: Workers.
- **Cloudflare Pages** (`cloudflare-pages`): A website built from a repository and served by Cloudflare.
  - Outline: rounded box. Category: Architecture. Label: Pages.
- **Cloudflare R2** (`cloudflare-r2`): Object storage on Cloudflare: buckets of files of any size.
  - Outline: box. Category: Architecture. Label: R2.
- **Cloudflare D1** (`cloudflare-d1`): A SQL database on Cloudflare that Workers read and write.
  - Outline: cylinder. Category: Architecture. Label: D1.
- **Cloudflare KV** (`cloudflare-kv`): A key-value store on Cloudflare.
  - Outline: cylinder. Category: Architecture. Label: KV.
- **Cloudflare Durable Objects** (`cloudflare-durable-objects`): Objects on Cloudflare that each keep their own state.
  - Outline: rounded box. Category: Architecture. Label: Durable Objects.
- **Cloudflare Queues** (`cloudflare-queues`): A queue of messages between Workers.
  - Outline: pipe. Category: Architecture. Label: Queues.
- **Cloudflare DNS** (`cloudflare-dns`): The DNS records of a domain, answered by Cloudflare.
  - Outline: hexagon. Category: Architecture. Label: DNS.
- **Cloudflare CDN** (`cloudflare-cdn`): Keeps copies of a site near the people who ask for it.
  - Outline: hexagon. Category: Architecture. Label: CDN.
- **Cloudflare Load Balancing** (`cloudflare-load-balancing`): Spreads incoming requests across several servers.
  - Outline: hexagon. Category: Architecture. Label: Load Balancing.
- **Cloudflare WAF** (`cloudflare-waf`): A web application firewall: checks requests by rules before they reach an app.
  - Outline: hexagon. Category: Access and safety. Label: WAF. Ends as allowed or denied when a diagram runs.
- **Cloudflare Tunnel** (`cloudflare-tunnel`): Lets Cloudflare reach a server in your own network without opening it to the internet.
  - Outline: rounded box. Category: Architecture. Label: Tunnel.
- **Cloudflare Containers** (`cloudflare-containers`): Containers that a Worker starts and sends requests to.
  - Outline: rounded box. Category: Architecture. Label: Containers.
- **Cloudflare Agents** (`cloudflare-agents`): Agents that run on Cloudflare and keep their state between requests.
  - Outline: rounded box. Category: Architecture. Label: Agents.
- **Cloudflare Vectorize** (`cloudflare-vectorize`): A vector database on Cloudflare: finds what is nearest in meaning.
  - Outline: cylinder. Category: Architecture. Label: Vectorize.
- **Cloudflare Hyperdrive** (`cloudflare-hyperdrive`): Lets Workers reach a database of your own through a pool that stays open and a cache.
  - Outline: rounded box. Category: Architecture. Label: Hyperdrive.
- **Cloudflare Images** (`cloudflare-images`): Stores images and serves each in the size and format a page asks for.
  - Outline: rounded box. Category: Architecture. Label: Images.
- **Cloudflare Stream** (`cloudflare-stream`): Stores video, encodes it and plays it in apps and on the web.
  - Outline: rounded box. Category: Architecture. Label: Stream.
- **Cloudflare Access** (`cloudflare-access`): Checks who a person is before they reach a private app.
  - Outline: hexagon. Category: Architecture. Label: Access.
- **Cloudflare Gateway** (`cloudflare-gateway`): Filters the traffic that leaves your devices and networks by rules.
  - Outline: hexagon. Category: Access and safety. Label: Gateway. Ends as allowed or denied when a diagram runs.
- **Cloudflare DDoS Protection** (`cloudflare-ddos-protection`): Stops floods of traffic before they reach an app or a network.
  - Outline: hexagon. Category: Access and safety. Label: DDoS Protection. Ends as allowed or denied when a diagram runs.
- **Cloudflare Argo Smart Routing** (`cloudflare-argo-smart-routing`): Sends each request over the path that is fastest at that moment.
  - Outline: hexagon. Category: Architecture. Label: Argo Smart Routing.
- **Cloudflare WAN** (`cloudflare-wan`): Joins offices, data centres and clouds over Cloudflare's network.
  - Outline: rounded box. Category: Architecture. Label: WAN.
- **Cloudflare Network Interconnect** (`cloudflare-network-interconnect`): A direct line between your network and Cloudflare's.
  - Outline: rounded box. Category: Architecture. Label: Network Interconnect.
- **Cloudflare Registrar** (`cloudflare-registrar`): Where a domain name is registered and renewed.
  - Outline: hexagon. Category: Architecture. Label: Registrar.
- **Cloudflare Spectrum** (`cloudflare-spectrum`): Puts an app that speaks TCP or UDP, such as a game or SSH, behind Cloudflare's network.
  - Outline: hexagon. Category: Architecture. Label: Spectrum.
- **Cloudflare Bot Management** (`cloudflare-bot-management`): Tells people from bots and stops the bots that do harm.
  - Outline: hexagon. Category: Access and safety. Label: Bot Management. Ends as allowed or denied when a diagram runs.
- **Cloudflare API Shield** (`cloudflare-api-shield`): Checks each call to an API against its schema and stops what does not fit.
  - Outline: hexagon. Category: Access and safety. Label: API Shield. Ends as allowed or denied when a diagram runs.
- **Cloudflare Turnstile** (`cloudflare-turnstile`): Checks that a visitor is a person and not a bot, without a puzzle to solve.
  - Outline: hexagon. Category: Access and safety. Label: Turnstile. Ends as allowed or denied when a diagram runs.
- **Cloudflare SSL/TLS** (`cloudflare-ssl-tls`): Turns on HTTPS for a domain and keeps it on by itself.
  - Outline: cylinder. Category: Access and safety. Label: SSL/TLS.
- **Cloudflare Magic Transit** (`cloudflare-magic-transit`): Takes in the traffic meant for your network, drops attacks and passes the rest on.
  - Outline: rounded box. Category: Architecture. Label: Magic Transit.
- **Cloudflare Network Firewall** (`cloudflare-network-firewall`): Filters the packets that go to and from your networks by rules, in Cloudflare's network.
  - Outline: hexagon. Category: Access and safety. Label: Network Firewall. Ends as allowed or denied when a diagram runs.
- **Cloudflare Workflows** (`cloudflare-workflows`): Steps of code that run in order, wait and are tried again until each one passes.
  - Outline: rounded box. Category: Workflows. Label: Workflows.
- **Cloudflare Workers AI** (`cloudflare-workers-ai`): Runs AI models on Cloudflare's network, called from a Worker or over an API.
  - Outline: rounded box. Category: Models. Label: Workers AI.
- **Cloudflare AI Gateway** (`cloudflare-ai-gateway`): One way in for an app's calls to AI models: counts them, keeps answers and limits the rate.
  - Outline: hexagon. Category: Models. Label: AI Gateway.
- **Cloudflare Client-Side Security** (`cloudflare-client-side-security`): Watches the scripts that run in visitors' browsers and warns when one changes.
  - Outline: hexagon. Category: Access and safety. Label: Client-Side Security. Ends as allowed or denied when a diagram runs. Also found by: page shield.
- **Cloudflare WARP** (`cloudflare-warp`): An app on a person's device that sends its traffic through Cloudflare's network.
  - Outline: rounded box. Category: Architecture. Label: WARP.
- **Cloudflare Browser Isolation** (`cloudflare-browser-isolation`): Opens websites in a browser on Cloudflare's network, so their code runs off the device.
  - Outline: hexagon. Category: Access and safety. Label: Browser Isolation. Ends as allowed or denied when a diagram runs.
- **Cloudflare Email Security** (`cloudflare-email-security`): Checks incoming email for phishing and malware before it reaches an inbox.
  - Outline: hexagon. Category: Access and safety. Label: Email Security. Ends as allowed or denied when a diagram runs.

Cloudflare®, Cloudflare Workers®, Cloudflare Pages™, Durable Objects™, Cloudflare Tunnel™, Cloudflare Access™, Cloudflare Gateway™, Cloudflare Stream™,
Hyperdrive®, Argo Smart Routing™, Cloudflare WAN®, Cloudflare Registrar™, Cloudflare Spectrum™, API Shield®, Magic Transit®, Cloudflare Network Firewall®,
Workers AI®, WARP® and Page Shield® are trademarks and/or registered trademarks of Cloudflare, Inc. in the United States and other jurisdictions. The shapes in
this pack are Superglass's own drawings, not Cloudflare's icons. Superglass is not affiliated with Cloudflare or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->

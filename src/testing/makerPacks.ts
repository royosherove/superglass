/**
 * The shapes of the packs that name one cloud maker's services (builtin/cloudflare), each by its id with the name
 * a person types and the AWS shape that is its twin: it does in a run what its twin does. `twin` is null for a
 * service that AWS has no twin of. The one table that the rows about them read: one more shape joins by one line.
 */
export const MAKER_SHAPES: readonly { id: string; name: string; twin: string | null }[] = [
  { id: 'cloudflare-workers', name: 'Cloudflare Workers', twin: 'aws-lambda' },
  { id: 'cloudflare-pages', name: 'Cloudflare Pages', twin: 'aws-app-runner' },
  { id: 'cloudflare-r2', name: 'Cloudflare R2', twin: 'aws-simple-storage-service' },
  { id: 'cloudflare-d1', name: 'Cloudflare D1', twin: 'aws-rds' },
  { id: 'cloudflare-kv', name: 'Cloudflare KV', twin: 'aws-dynamodb' },
  { id: 'cloudflare-durable-objects', name: 'Cloudflare Durable Objects', twin: null },
  { id: 'cloudflare-queues', name: 'Cloudflare Queues', twin: 'aws-simple-queue-service' },
  { id: 'cloudflare-dns', name: 'Cloudflare DNS', twin: 'aws-route-53' },
  { id: 'cloudflare-cdn', name: 'Cloudflare CDN', twin: 'aws-cloudfront' },
  { id: 'cloudflare-load-balancing', name: 'Cloudflare Load Balancing', twin: 'aws-elastic-load-balancing' },
  { id: 'cloudflare-waf', name: 'Cloudflare WAF', twin: 'aws-waf' },
  { id: 'cloudflare-tunnel', name: 'Cloudflare Tunnel', twin: 'aws-site-to-site-vpn' },
  { id: 'cloudflare-containers', name: 'Cloudflare Containers', twin: 'aws-elastic-container-service' },
  { id: 'cloudflare-agents', name: 'Cloudflare Agents', twin: 'aws-bedrock-agentcore-runtime' },
  { id: 'cloudflare-vectorize', name: 'Cloudflare Vectorize', twin: 'aws-opensearch-service' },
  { id: 'cloudflare-hyperdrive', name: 'Cloudflare Hyperdrive', twin: 'aws-res-rds-proxy-instance' },
  { id: 'cloudflare-images', name: 'Cloudflare Images', twin: null },
  { id: 'cloudflare-stream', name: 'Cloudflare Stream', twin: 'aws-interactive-video-service' },
  { id: 'cloudflare-access', name: 'Cloudflare Access', twin: 'aws-verified-access' },
  { id: 'cloudflare-gateway', name: 'Cloudflare Gateway', twin: 'aws-network-firewall' },
  { id: 'cloudflare-ddos-protection', name: 'Cloudflare DDoS Protection', twin: 'aws-shield' },
  { id: 'cloudflare-argo-smart-routing', name: 'Cloudflare Argo Smart Routing', twin: 'aws-global-accelerator' },
  { id: 'cloudflare-wan', name: 'Cloudflare WAN', twin: 'aws-cloud-wan' },
  { id: 'cloudflare-network-interconnect', name: 'Cloudflare Network Interconnect', twin: 'aws-direct-connect' },
]

/**
 * The packs whose small file says that they stay off the left bar until a person ticks them, in the order in which they join the bar: each by its
 * folder, with its name and the shape that its icon shows. One more pack joins by one line.
 */
export const PACKS_OFF_THE_BAR: readonly { folder: string; name: string; first: string }[] = [{ folder: 'cloudflare', name: 'Cloudflare services', first: 'cloudflare-workers' }]

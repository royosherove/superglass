import { MAKER_SETS, setsOfMakers } from '../model/makerSets.ts'
import type { MakerSet } from '../model/makerSets.ts'

/**
 * The shapes of the packs that name one cloud maker's services (builtin/cloudflare, builtin/azure, builtin/gcp), each by its id with the name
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
  { id: 'cloudflare-registrar', name: 'Cloudflare Registrar', twin: 'aws-route-53' },
  { id: 'cloudflare-spectrum', name: 'Cloudflare Spectrum', twin: 'aws-global-accelerator' },
  { id: 'cloudflare-bot-management', name: 'Cloudflare Bot Management', twin: 'aws-waf' },
  { id: 'cloudflare-api-shield', name: 'Cloudflare API Shield', twin: 'aws-waf' },
  { id: 'cloudflare-turnstile', name: 'Cloudflare Turnstile', twin: 'aws-waf' },
  { id: 'cloudflare-ssl-tls', name: 'Cloudflare SSL/TLS', twin: 'aws-certificate-manager' },
  { id: 'cloudflare-magic-transit', name: 'Cloudflare Magic Transit', twin: 'aws-site-to-site-vpn' },
  { id: 'cloudflare-network-firewall', name: 'Cloudflare Network Firewall', twin: 'aws-network-firewall' },
  { id: 'cloudflare-workflows', name: 'Cloudflare Workflows', twin: 'aws-step-functions' },
  { id: 'cloudflare-workers-ai', name: 'Cloudflare Workers AI', twin: 'bedrock' },
  { id: 'cloudflare-ai-gateway', name: 'Cloudflare AI Gateway', twin: null },
  { id: 'cloudflare-client-side-security', name: 'Cloudflare Client-Side Security', twin: null },
  { id: 'cloudflare-warp', name: 'Cloudflare WARP', twin: 'aws-client-vpn' },
  { id: 'cloudflare-browser-isolation', name: 'Cloudflare Browser Isolation', twin: null },
  { id: 'cloudflare-email-security', name: 'Cloudflare Email Security', twin: null },
  { id: 'azure-app-service', name: 'Azure App Service', twin: 'aws-elastic-beanstalk' },
  { id: 'azure-functions', name: 'Azure Functions', twin: 'aws-lambda' },
  { id: 'azure-kubernetes-service', name: 'Azure Kubernetes Service', twin: 'aws-elastic-kubernetes-service' },
  { id: 'azure-container-apps', name: 'Azure Container Apps', twin: 'aws-elastic-container-service' },
  { id: 'azure-blob-storage', name: 'Azure Blob Storage', twin: 'aws-simple-storage-service' },
  { id: 'azure-sql-database', name: 'Azure SQL Database', twin: 'aws-rds' },
  { id: 'azure-cosmos-db', name: 'Azure Cosmos DB', twin: 'aws-dynamodb' },
  { id: 'azure-service-bus', name: 'Azure Service Bus', twin: 'aws-simple-queue-service' },
  { id: 'azure-front-door', name: 'Azure Front Door', twin: 'aws-cloudfront' },
  { id: 'azure-load-balancer', name: 'Azure Load Balancer', twin: 'aws-elastic-load-balancing' },
  { id: 'azure-api-management', name: 'Azure API Management', twin: 'aws-api-gateway' },
  { id: 'azure-key-vault', name: 'Azure Key Vault', twin: 'aws-key-management-service' },
  { id: 'azure-virtual-machines', name: 'Azure Virtual Machines', twin: 'aws-ec2' },
  { id: 'azure-virtual-machine-scale-sets', name: 'Azure Virtual Machine Scale Sets', twin: 'aws-ec2-auto-scaling' },
  { id: 'azure-static-web-apps', name: 'Azure Static Web Apps', twin: 'aws-amplify' },
  { id: 'azure-container-instances', name: 'Azure Container Instances', twin: 'aws-fargate' },
  { id: 'azure-container-registry', name: 'Azure Container Registry', twin: 'aws-elastic-container-registry' },
  { id: 'azure-batch', name: 'Azure Batch', twin: 'aws-batch' },
  { id: 'azure-files', name: 'Azure Files', twin: 'aws-efs' },
  { id: 'azure-queue-storage', name: 'Azure Queue Storage', twin: 'aws-simple-queue-service' },
  { id: 'azure-disk-storage', name: 'Azure Disk Storage', twin: 'aws-elastic-block-store' },
  { id: 'azure-database-for-postgresql', name: 'Azure Database for PostgreSQL', twin: 'aws-rds' },
  { id: 'azure-database-for-mysql', name: 'Azure Database for MySQL', twin: 'aws-rds' },
  { id: 'azure-managed-redis', name: 'Azure Managed Redis', twin: 'aws-elasticache' },
  { id: 'azure-event-hubs', name: 'Azure Event Hubs', twin: 'aws-kinesis-data-streams' },
  { id: 'azure-event-grid', name: 'Azure Event Grid', twin: 'aws-eventbridge' },
  { id: 'azure-logic-apps', name: 'Azure Logic Apps', twin: 'aws-step-functions' },
  { id: 'azure-virtual-network', name: 'Azure Virtual Network', twin: 'aws-virtual-private-cloud' },
  { id: 'azure-application-gateway', name: 'Azure Application Gateway', twin: 'aws-elastic-load-balancing' },
  { id: 'azure-dns', name: 'Azure DNS', twin: 'aws-route-53' },
  { id: 'azure-firewall', name: 'Azure Firewall', twin: 'aws-network-firewall' },
  { id: 'azure-vpn-gateway', name: 'Azure VPN Gateway', twin: 'aws-site-to-site-vpn' },
  { id: 'azure-expressroute', name: 'Azure ExpressRoute', twin: 'aws-direct-connect' },
  { id: 'azure-private-link', name: 'Azure Private Link', twin: 'aws-privatelink' },
  { id: 'azure-entra-id', name: 'Microsoft Entra ID', twin: 'aws-iam-identity-center' },
  { id: 'azure-managed-identities', name: 'Azure Managed Identities', twin: 'aws-identity-and-access-management' },
  { id: 'azure-monitor', name: 'Azure Monitor', twin: 'aws-cloudwatch' },
  { id: 'azure-application-insights', name: 'Azure Application Insights', twin: 'aws-x-ray' },
  { id: 'azure-log-analytics', name: 'Azure Log Analytics', twin: 'aws-cloudwatch' },
  { id: 'azure-foundry', name: 'Microsoft Foundry', twin: 'bedrock' },
  { id: 'azure-machine-learning', name: 'Azure Machine Learning', twin: 'aws-sagemaker-ai' },
  { id: 'azure-data-factory', name: 'Azure Data Factory', twin: 'aws-glue' },
  { id: 'gcp-cloud-run', name: 'Google Cloud Run', twin: 'aws-elastic-container-service' },
  { id: 'gcp-cloud-run-functions', name: 'Google Cloud Run functions', twin: 'aws-lambda' },
  { id: 'gcp-kubernetes-engine', name: 'Google Kubernetes Engine', twin: 'aws-elastic-kubernetes-service' },
  { id: 'gcp-compute-engine', name: 'Google Cloud Compute Engine', twin: 'aws-ec2' },
  { id: 'gcp-cloud-storage', name: 'Google Cloud Storage', twin: 'aws-simple-storage-service' },
  { id: 'gcp-cloud-sql', name: 'Google Cloud SQL', twin: 'aws-rds' },
  { id: 'gcp-firestore', name: 'Google Cloud Firestore', twin: 'aws-dynamodb' },
  { id: 'gcp-bigquery', name: 'Google Cloud BigQuery', twin: 'aws-redshift' },
  { id: 'gcp-pubsub', name: 'Google Cloud Pub/Sub', twin: 'aws-simple-notification-service' },
  { id: 'gcp-cloud-load-balancing', name: 'Google Cloud Load Balancing', twin: 'aws-elastic-load-balancing' },
  { id: 'gcp-cloud-cdn', name: 'Google Cloud CDN', twin: 'aws-cloudfront' },
  { id: 'gcp-cloud-dns', name: 'Google Cloud DNS', twin: 'aws-route-53' },
  { id: 'gcp-app-engine', name: 'Google Cloud App Engine', twin: 'aws-elastic-beanstalk' },
  { id: 'gcp-batch', name: 'Google Cloud Batch', twin: 'aws-batch' },
  { id: 'gcp-hyperdisk', name: 'Google Cloud Hyperdisk', twin: 'aws-elastic-block-store' },
  { id: 'gcp-filestore', name: 'Google Cloud Filestore', twin: 'aws-efs' },
  { id: 'gcp-spanner', name: 'Google Cloud Spanner', twin: 'aws-aurora' },
  { id: 'gcp-alloydb', name: 'Google Cloud AlloyDB', twin: 'aws-aurora' },
  { id: 'gcp-bigtable', name: 'Google Cloud Bigtable', twin: 'aws-dynamodb' },
  { id: 'gcp-memorystore', name: 'Google Cloud Memorystore', twin: 'aws-elasticache' },
  { id: 'gcp-dataflow', name: 'Google Cloud Dataflow', twin: 'aws-glue' },
  { id: 'gcp-dataproc', name: 'Google Cloud Dataproc', twin: 'aws-emr' },
  { id: 'gcp-cloud-tasks', name: 'Google Cloud Tasks', twin: 'aws-simple-queue-service' },
  { id: 'gcp-cloud-scheduler', name: 'Google Cloud Scheduler', twin: 'aws-eventbridge' },
  { id: 'gcp-workflows', name: 'Google Cloud Workflows', twin: 'aws-step-functions' },
  { id: 'gcp-apigee', name: 'Google Cloud Apigee', twin: 'aws-api-gateway' },
  { id: 'gcp-cloud-armor', name: 'Google Cloud Armor', twin: 'aws-waf' },
  { id: 'gcp-cloud-interconnect', name: 'Google Cloud Interconnect', twin: 'aws-direct-connect' },
  { id: 'gcp-cloud-vpn', name: 'Google Cloud VPN', twin: 'aws-site-to-site-vpn' },
  { id: 'gcp-secret-manager', name: 'Google Cloud Secret Manager', twin: 'aws-secrets-manager' },
  { id: 'gcp-cloud-kms', name: 'Google Cloud KMS', twin: 'aws-key-management-service' },
  { id: 'gcp-security-command-center', name: 'Google Cloud Security Command Center', twin: null },
  { id: 'gcp-cloud-monitoring', name: 'Google Cloud Monitoring', twin: 'aws-cloudwatch' },
  { id: 'gcp-cloud-logging', name: 'Google Cloud Logging', twin: 'aws-cloudwatch' },
  { id: 'gcp-vertex-ai', name: 'Google Cloud Gemini platform', twin: 'bedrock' },
  { id: 'gcp-virtual-private-cloud', name: 'Google Cloud VPC', twin: 'aws-virtual-private-cloud' },
  { id: 'gcp-identity-and-access-management', name: 'Google Cloud IAM', twin: 'aws-identity-and-access-management' },
  { id: 'gcp-cloud-nat', name: 'Google Cloud NAT', twin: 'aws-res-vpc-nat-gateway' },
]

/** The pack and the set of each shape of the table above, read once from the table of sets when a row first asks. */
let sets: ReadonlyMap<string, MakerSet> | undefined
const makerSetOf = (shape: string): MakerSet | undefined => (sets ??= setsOfMakers(MAKER_SETS, MAKER_SHAPES.map(({ id }) => [id, []]))).get(shape)

/**
 * The shapes of the set of a maker's pack that begins with this shape, in the order of the table. The sets are read from the table of sets of
 * src/model/makerSets.ts against the ids typed above and stand in no second table; a shape that begins no set is refused. This file loads that
 * table and nothing else, so a browser test can read it without the catalogue.
 */
export function setThatBeginsWith(first: string): ReadonlySet<string> {
  const begun = makerSetOf(first)
  const ofSet = MAKER_SHAPES.map((shape) => shape.id).filter((id) => begun !== undefined && makerSetOf(id)?.pack === begun.pack && makerSetOf(id)?.set === begun.set)
  if (ofSet[0] !== first) throw new Error(`No set of a maker's pack begins with "${first}".`)
  return new Set(ofSet)
}

/**
 * The packs of the cloud makers: their small file says that they stay off the left bar until a person ticks them and says a notice about the names
 * of others. In the order in which they join the bar: each by its
 * folder, with its name and the shape that its icon shows. One more pack joins by one line.
 */
export const PACKS_OFF_THE_BAR: readonly { folder: string; name: string; first: string }[] = [
  { folder: 'cloudflare', name: 'Cloudflare services', first: 'cloudflare-workers' },
  { folder: 'azure', name: 'Azure services', first: 'azure-app-service' },
  { folder: 'gcp', name: 'Google Cloud services', first: 'gcp-cloud-run' },
]

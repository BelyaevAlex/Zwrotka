# One BottleMap environment on GCP europe-central2 (Warsaw) + Cloudflare.
# Postgres (PostGIS + TimescaleDB) is NOT provisioned here: it runs on Timescale Cloud EU,
# because Cloud SQL does not offer the TimescaleDB extension (design D4/D13, see infra/README.md).

locals {
  prefix = "bm-${var.environment}"
  labels = { app = "bottlemap", env = var.environment, managed-by = "terraform" }

  api_image    = "${module.registry.repository_url}/api:${var.image_tag}"
  worker_image = "${module.registry.repository_url}/worker:${var.image_tag}"

  # Secrets whose values Terraform generates.
  generated_secrets = {
    REDIS_URL            = module.redis.url
    SESSION_SECRET       = random_password.session.result
    S3_ACCESS_KEY_ID     = module.storage.hmac_access_id
    S3_SECRET_ACCESS_KEY = module.storage.hmac_secret
    EDGE_SHARED_SECRET   = random_password.edge.result
  }
  # Turnstile secret comes from the widget created with the PWA hosting (switch-client-to-pwa P8).
  app_secrets = var.app_hostname == null ? {} : { TURNSTILE_SECRET_KEY = module.app[0].turnstile_secret }
  # DATABASE_URL is managed by Terraform only if var.database_url is given; otherwise add it with gcloud.
  managed_secrets = merge(
    local.generated_secrets,
    local.app_secrets,
    var.database_url == null ? {} : { DATABASE_URL = var.database_url },
  )
  # VAPID_PRIVATE_KEY is generated once outside Terraform (`npx web-push generate-vapid-keys`) and added with gcloud.
  secret_names = toset(concat(
    keys(local.generated_secrets), keys(local.app_secrets), ["DATABASE_URL", "VAPID_PRIVATE_KEY"], var.extra_secret_names,
  ))

  common_env = { for k, v in merge({
    NODE_ENV                    = "production"
    PUBLIC_BASE_URL             = "https://${var.api_hostname}"
    ZABKA_ADAPTER               = var.zabka_adapter
    ZABKA_BASE_URL              = var.zabka_base_url
    ZABKA_CLIENT_ID             = var.zabka_client_id
    FAKE_TELEMETRY_PER_MIN      = var.zabka_adapter == "fake" ? "60" : "0"
    S3_ENDPOINT                 = "https://storage.googleapis.com"
    S3_REGION                   = var.region
    S3_BUCKET                   = module.storage.photos_bucket
    STATUS_FEED_TTL_S           = tostring(var.status_feed_ttl_s)
    REDISTRIBUTION_POLICY       = var.redistribution_policy
    PARTNER_FORWARDING          = tostring(var.partner_forwarding)
    OTEL_EXPORTER_OTLP_ENDPOINT = var.otel_exporter_otlp_endpoint
    APP_ORIGINS                 = var.app_hostname == null ? null : "https://${var.app_hostname}"
    COOKIE_DOMAIN               = var.cookie_domain
    VAPID_PUBLIC_KEY            = var.vapid_public_key
    VAPID_SUBJECT               = var.vapid_subject
  }, var.extra_env) : k => v if v != null }

  # Which secrets each process gets (least privilege).
  secret_ids = module.secrets.ids
  secrets_for = {
    read  = ["DATABASE_URL", "REDIS_URL", "SESSION_SECRET", "EDGE_SHARED_SECRET"]
    write = concat(["DATABASE_URL", "REDIS_URL", "SESSION_SECRET", "EDGE_SHARED_SECRET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"], keys(local.app_secrets))
    work  = ["DATABASE_URL", "REDIS_URL", "SESSION_SECRET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "VAPID_PRIVATE_KEY"]
  }
  extra_secret_env = { for name in var.extra_secret_names : name => local.secret_ids[name] }
}

resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "compute.googleapis.com",
    "redis.googleapis.com",
    "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "storage.googleapis.com",
    "iam.googleapis.com",
    "cloudtrace.googleapis.com",
  ])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "random_password" "session" {
  length  = 64
  special = false
}

resource "random_password" "edge" {
  length  = 48
  special = false
}

module "registry" {
  source     = "../artifact_registry"
  project_id = var.project_id
  region     = var.region
  depends_on = [google_project_service.apis]
}

module "network" {
  source      = "../network"
  project_id  = var.project_id
  region      = var.region
  name_prefix = local.prefix
  subnet_cidr = var.subnet_cidr
  depends_on  = [google_project_service.apis]
}

module "redis" {
  source                  = "../redis"
  project_id              = var.project_id
  region                  = var.region
  name_prefix             = local.prefix
  network_id              = module.network.network_id
  tier                    = var.redis_tier
  memory_size_gb          = var.redis_memory_gb
  persistence             = var.redis_persistence
  transit_encryption_mode = var.redis_transit_encryption
}

module "storage" {
  source               = "../storage"
  project_id           = var.project_id
  region               = var.region
  name_prefix          = var.bucket_prefix
  photo_retention_days = var.photo_retention_days
  force_destroy        = var.environment != "prod"
  labels               = local.labels
  depends_on           = [google_project_service.apis]
}

module "secrets" {
  source      = "../secrets"
  project_id  = var.project_id
  region      = var.region
  name_prefix = local.prefix
  names       = local.secret_names
  values      = local.managed_secrets
  labels      = local.labels
  depends_on  = [google_project_service.apis]
}

module "read_api" {
  source              = "../cloud_run_service"
  project_id          = var.project_id
  region              = var.region
  name                = "${local.prefix}-read-api"
  service_account_id  = "${local.prefix}-read-api"
  image               = local.api_image
  args                = ["read-api"]
  env                 = local.common_env
  secret_env          = merge({ for n in local.secrets_for.read : n => local.secret_ids[n] }, local.extra_secret_env)
  min_instances       = var.read_api.min_instances
  max_instances       = var.read_api.max_instances
  concurrency         = var.read_api.concurrency
  cpu                 = var.read_api.cpu
  memory              = var.read_api.memory
  request_timeout     = "3600s" # SSE streams (machine/me events)
  public              = true
  network_id          = module.network.network_id
  subnetwork_id       = module.network.subnetwork_id
  deletion_protection = var.environment == "prod"
  labels              = merge(local.labels, { role = "read-api" })
}

module "write_api" {
  source              = "../cloud_run_service"
  project_id          = var.project_id
  region              = var.region
  name                = "${local.prefix}-write-api"
  service_account_id  = "${local.prefix}-write-api"
  image               = local.api_image
  args                = ["write-api"]
  env                 = local.common_env
  secret_env          = merge({ for n in local.secrets_for.write : n => local.secret_ids[n] }, local.extra_secret_env)
  min_instances       = var.write_api.min_instances
  max_instances       = var.write_api.max_instances
  concurrency         = var.write_api.concurrency
  cpu                 = var.write_api.cpu
  memory              = var.write_api.memory
  request_timeout     = "60s"
  public              = true
  network_id          = module.network.network_id
  subnetwork_id       = module.network.subnetwork_id
  deletion_protection = var.environment == "prod"
  labels              = merge(local.labels, { role = "write-api" })
}

# The worker has no public traffic. It runs as a service with always-allocated CPU and a
# minimum instance so stream consumers and scheduled jobs keep running; the container
# serves /healthz from infra/docker/worker-entry.mjs.
module "worker" {
  source              = "../cloud_run_service"
  project_id          = var.project_id
  region              = var.region
  name                = "${local.prefix}-worker"
  service_account_id  = "${local.prefix}-worker"
  image               = local.worker_image
  env                 = local.common_env
  secret_env          = merge({ for n in local.secrets_for.work : n => local.secret_ids[n] }, local.extra_secret_env)
  min_instances       = var.worker.min_instances
  max_instances       = var.worker.max_instances
  concurrency         = 1000
  cpu                 = var.worker.cpu
  memory              = var.worker.memory
  cpu_idle            = false
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY"
  public              = false
  network_id          = module.network.network_id
  subnetwork_id       = module.network.subnetwork_id
  deletion_protection = var.environment == "prod"
  labels              = merge(local.labels, { role = "worker" })
}

# The worker builds and uploads vector tiles / PMTiles.
resource "google_storage_bucket_iam_member" "worker_tiles" {
  bucket = module.storage.tiles_bucket
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${module.worker.service_account_email}"
}

# Database migrations: run `gcloud run jobs execute bm-<env>-migrate` before rolling out a new image.
resource "google_cloud_run_v2_job" "migrate" {
  project             = var.project_id
  name                = "${local.prefix}-migrate"
  location            = var.region
  deletion_protection = var.environment == "prod"
  labels              = local.labels

  template {
    task_count = 1
    template {
      service_account = module.write_api.service_account_email
      max_retries     = 0
      timeout         = "900s"

      vpc_access {
        egress = "ALL_TRAFFIC"
        network_interfaces {
          network    = module.network.network_id
          subnetwork = module.network.subnetwork_id
        }
      }

      containers {
        image = local.api_image
        args  = ["migrate"]
        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = local.secret_ids["DATABASE_URL"]
              version = "latest"
            }
          }
        }
      }
    }
  }
}

module "edge" {
  source           = "../cloudflare_edge"
  environment      = var.environment
  account_id       = var.cloudflare_account_id
  zone_id          = var.cloudflare_zone_id
  api_hostname     = var.api_hostname
  tiles_hostname   = var.tiles_hostname
  worker_name      = "${local.prefix}-router"
  read_api_origin  = module.read_api.uri
  write_api_origin = module.write_api.uri
  tiles_bucket     = module.storage.tiles_bucket
  edge_secret      = random_password.edge.result

  reports_per_minute_per_ip      = var.edge_reports_per_minute_per_ip
  api_requests_per_minute_per_ip = var.edge_api_requests_per_minute_per_ip
}

# The PWA (apps/app) on Cloudflare Pages + the Turnstile widget for reports.
module "app" {
  count        = var.app_hostname == null ? 0 : 1
  source       = "../app_hosting"
  account_id   = var.cloudflare_account_id
  zone_id      = var.cloudflare_zone_id
  project_name = "bottlemap-app-${var.environment}"
  hostname     = var.app_hostname
}

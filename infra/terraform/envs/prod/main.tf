terraform {
  required_version = ">= 1.6"

  # Create the state bucket once by hand (versioned, uniform access, EU). Not applied by CI yet.
  backend "gcs" {
    bucket = "bottlemap-tfstate"
    prefix = "prod"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.10"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.40"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = "europe-central2"
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

module "platform" {
  source = "../../modules/platform"

  environment   = "prod"
  project_id    = var.project_id
  image_tag     = var.image_tag
  bucket_prefix = "bottlemap-prod"
  database_url  = var.database_url

  # Redis carries the event bus (Streams): HA replica + RDB snapshots.
  # TLS (SERVER_AUTHENTICATION) needs the API's ioredis client to trust the Memorystore CA,
  # which the API config does not support yet; traffic stays on the private VPC peering.
  redis_tier               = "STANDARD_HA"
  redis_memory_gb          = 5
  redis_persistence        = true
  redis_transit_encryption = "DISABLED"

  # Warm instances on the read path (map/feed misses, SSE), bursty evening writes.
  read_api  = { min_instances = 2, max_instances = 40, concurrency = 250 }
  write_api = { min_instances = 1, max_instances = 20 }
  worker    = { min_instances = 1, max_instances = 3, cpu = "2", memory = "2Gi" }

  zabka_adapter        = "fake" # switch to "http" once the Żabka API is documented (tasks 5.x / 14.4)
  photo_retention_days = 180
  extra_secret_names   = ["SENTRY_DSN"]

  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id
  api_hostname          = "api.bottlemap.pl"
  tiles_hostname        = "tiles.bottlemap.pl"
  app_hostname          = "app.bottlemap.pl"
  cookie_domain         = ".bottlemap.pl"
  vapid_public_key      = var.vapid_public_key
}

terraform {
  required_version = ">= 1.6"

  # Create the state bucket once by hand (versioned, uniform access, EU). Not applied by CI yet.
  backend "gcs" {
    bucket = "bottlemap-tfstate"
    prefix = "staging"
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

  environment   = "staging"
  project_id    = var.project_id
  image_tag     = var.image_tag
  bucket_prefix = "bottlemap-staging"
  database_url  = var.database_url

  # Cheap and scale-to-zero where possible.
  redis_tier        = "BASIC"
  redis_memory_gb   = 1
  redis_persistence = false

  read_api  = { min_instances = 0, max_instances = 5 }
  write_api = { min_instances = 0, max_instances = 3 }
  worker    = { min_instances = 1, max_instances = 1 }

  zabka_adapter        = "fake"
  photo_retention_days = 30

  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id
  api_hostname          = "api-staging.bottlemap.pl"
  tiles_hostname        = "tiles-staging.bottlemap.pl"
  app_hostname          = "app-staging.bottlemap.pl"
  cookie_domain         = ".bottlemap.pl"
  vapid_public_key      = var.vapid_public_key
}

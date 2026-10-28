variable "environment" {
  description = "staging or prod."
  type        = string
  validation {
    condition     = contains(["staging", "prod"], var.environment)
    error_message = "environment must be staging or prod."
  }
}

variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "europe-central2"
}

variable "image_tag" {
  description = "Tag of the api and worker images in Artifact Registry (set by CI, usually the git SHA)."
  type        = string
}

variable "bucket_prefix" {
  description = "Globally unique prefix for bucket names, e.g. bottlemap-prod."
  type        = string
}

variable "subnet_cidr" {
  type    = string
  default = "10.10.0.0/22"
}

# --- Database (Timescale Cloud EU) -------------------------------------------------------------

variable "database_url" {
  description = <<-EOT
    Timescale Cloud (EU region) connection string, e.g.
    postgres://tsdbadmin:<password>@<id>.<project>.tsdb.cloud.timescale.com:<port>/tsdb?sslmode=require
    Leave null to manage the DATABASE_URL secret version out of band (recommended: keeps it out of state).
  EOT
  type        = string
  default     = null
  sensitive   = true
}

# --- Redis ------------------------------------------------------------------------------------

variable "redis_tier" {
  type    = string
  default = "BASIC"
}

variable "redis_memory_gb" {
  type    = number
  default = 1
}

variable "redis_persistence" {
  type    = bool
  default = false
}

variable "redis_transit_encryption" {
  type    = string
  default = "DISABLED"
}

# --- Cloud Run sizing -------------------------------------------------------------------------

variable "read_api" {
  type = object({
    min_instances = number
    max_instances = number
    concurrency   = optional(number, 250)
    cpu           = optional(string, "1")
    memory        = optional(string, "512Mi")
  })
}

variable "write_api" {
  type = object({
    min_instances = number
    max_instances = number
    concurrency   = optional(number, 80)
    cpu           = optional(string, "1")
    memory        = optional(string, "512Mi")
  })
}

variable "worker" {
  type = object({
    min_instances = number
    max_instances = number
    cpu           = optional(string, "1")
    memory        = optional(string, "1Gi")
  })
}

# --- App configuration ------------------------------------------------------------------------

variable "zabka_adapter" {
  description = "fake until the Żabka API documentation arrives (assumptions A1-A7)."
  type        = string
  default     = "fake"
}

variable "zabka_base_url" {
  type    = string
  default = null
}

variable "zabka_client_id" {
  type    = string
  default = null
}

variable "redistribution_policy" {
  description = "JSON: field -> may be redistributed through the public API (assumption A6)."
  type        = string
  default     = "{\"fillPct\":false}"
}

variable "partner_forwarding" {
  description = "Forward breakdown reports to Żabka (assumption A7)."
  type        = bool
  default     = false
}

variable "status_feed_ttl_s" {
  type    = number
  default = 20
}

variable "photo_retention_days" {
  type    = number
  default = 180
}

variable "otel_exporter_otlp_endpoint" {
  type    = string
  default = null
}

variable "extra_env" {
  description = "Additional plain env vars for all three services."
  type        = map(string)
  default     = {}
}

variable "extra_secret_names" {
  description = "Additional secrets (values added out of band), exposed as env vars to all services, e.g. SENTRY_DSN, ZABKA_CLIENT_SECRET, PARTNER_WEBHOOK_SECRET."
  type        = list(string)
  default     = []
}

# --- Cloudflare -------------------------------------------------------------------------------

variable "cloudflare_account_id" {
  type = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "api_hostname" {
  type = string
}

variable "tiles_hostname" {
  type = string
}

variable "edge_reports_per_minute_per_ip" {
  type    = number
  default = 20
}

variable "edge_api_requests_per_minute_per_ip" {
  type    = number
  default = 600
}

variable "app_hostname" {
  description = "Hostname of the PWA (apps/app), e.g. app.bottlemap.pl. Null skips the Pages project."
  type        = string
  default     = null
}

variable "cookie_domain" {
  description = "Domain attribute of the session/CSRF cookies, shared by the app and API hosts (e.g. .bottlemap.pl)."
  type        = string
  default     = null
}

variable "vapid_public_key" {
  description = "Web Push VAPID public key (the private key lives in Secret Manager as VAPID_PRIVATE_KEY)."
  type        = string
  default     = null
}

variable "vapid_subject" {
  type    = string
  default = "mailto:pomoc@bottlemap.pl"
}

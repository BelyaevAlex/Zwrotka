variable "project_id" {
  type    = string
  default = "bottlemap-staging"
}

variable "image_tag" {
  type = string
}

variable "database_url" {
  description = "Timescale Cloud EU connection string; null = manage the secret version out of band."
  type        = string
  default     = null
  sensitive   = true
}

variable "cloudflare_api_token" {
  description = "Token with Zone DNS:Edit, Zone Cache Rules:Edit, Zone WAF:Edit, Workers Routes:Edit, Account Workers Scripts:Edit."
  type        = string
  sensitive   = true
}

variable "cloudflare_account_id" {
  type = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "vapid_public_key" {
  description = "Web Push VAPID public key (generate once with `npx web-push generate-vapid-keys`)."
  type        = string
  default     = null
}

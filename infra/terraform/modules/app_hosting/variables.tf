variable "account_id" {
  type = string
}

variable "zone_id" {
  type = string
}

variable "project_name" {
  description = "Cloudflare Pages project name, e.g. bottlemap-app-prod."
  type        = string
}

variable "hostname" {
  description = "Public hostname of the PWA, e.g. app.bottlemap.pl."
  type        = string
}

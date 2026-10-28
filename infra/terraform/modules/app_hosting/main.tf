# Static hosting of the PWA (apps/app) on Cloudflare Pages at e.g. app.bottlemap.pl, plus the
# Turnstile widget that protects report submission (change switch-client-to-pwa, P1/P8).
# The project uses direct uploads: CI runs `wrangler pages deploy apps/app/dist --project-name <name>`.

resource "cloudflare_pages_project" "app" {
  account_id        = var.account_id
  name              = var.project_name
  production_branch = "main"
}

resource "cloudflare_pages_domain" "app" {
  account_id   = var.account_id
  project_name = cloudflare_pages_project.app.name
  domain       = var.hostname
}

resource "cloudflare_record" "app" {
  zone_id = var.zone_id
  name    = var.hostname
  type    = "CNAME"
  content = cloudflare_pages_project.app.subdomain
  proxied = true
  comment = "BottleMap PWA (Cloudflare Pages ${var.project_name})"
}

resource "cloudflare_turnstile_widget" "reports" {
  account_id = var.account_id
  name       = "${var.project_name}-reports"
  domains    = [var.hostname]
  mode       = "managed"
}

# Cloudflare in front of Cloud Run and the tiles bucket: DNS, routing Worker, cache rules and
# WAF rate limiting. Uses the Cloudflare provider v4 resource names.

# Originless proxied records: all traffic is handled by the Worker routes below.
resource "cloudflare_record" "api" {
  zone_id = var.zone_id
  name    = var.api_hostname
  type    = "AAAA"
  content = "100::"
  proxied = true
  comment = "BottleMap API (Worker ${var.worker_name})"
}

resource "cloudflare_record" "tiles" {
  zone_id = var.zone_id
  name    = var.tiles_hostname
  type    = "AAAA"
  content = "100::"
  proxied = true
  comment = "BottleMap map tiles (Worker ${var.worker_name})"
}

resource "cloudflare_worker_script" "router" {
  account_id         = var.account_id
  name               = var.worker_name
  content            = file("${path.module}/router.js")
  module             = true
  compatibility_date = "2024-09-23"

  plain_text_binding {
    name = "READ_ORIGIN"
    text = var.read_api_origin
  }
  plain_text_binding {
    name = "WRITE_ORIGIN"
    text = var.write_api_origin
  }
  plain_text_binding {
    name = "API_HOST"
    text = var.api_hostname
  }
  plain_text_binding {
    name = "TILES_HOST"
    text = var.tiles_hostname
  }
  plain_text_binding {
    name = "TILES_BUCKET"
    text = var.tiles_bucket
  }
  plain_text_binding {
    name = "TILES_EDGE_TTL"
    text = tostring(var.tiles_edge_ttl)
  }
  plain_text_binding {
    name = "TILES_BROWSER_TTL"
    text = tostring(var.tiles_browser_ttl)
  }
  secret_text_binding {
    name = "EDGE_SECRET"
    text = var.edge_secret
  }
}

resource "cloudflare_worker_route" "api" {
  zone_id     = var.zone_id
  pattern     = "${var.api_hostname}/*"
  script_name = cloudflare_worker_script.router.name
}

resource "cloudflare_worker_route" "tiles" {
  zone_id     = var.zone_id
  pattern     = "${var.tiles_hostname}/*"
  script_name = cloudflare_worker_script.router.name
}

# Zone cache rules. The Worker also sets equivalent `cf` cache options on its subrequests;
# these rules document the intended policy and stay authoritative if routing moves to a load balancer.
resource "cloudflare_ruleset" "cache" {
  zone_id = var.zone_id
  name    = "bottlemap-${var.environment}-cache"
  kind    = "zone"
  phase   = "http_request_cache_settings"

  rules {
    description = "Tiles: long edge TTL"
    expression  = "(http.host eq \"${var.tiles_hostname}\")"
    action      = "set_cache_settings"
    enabled     = true
    action_parameters {
      cache = true
      edge_ttl {
        mode    = "override_origin"
        default = var.tiles_edge_ttl
      }
      browser_ttl {
        mode    = "override_origin"
        default = var.tiles_browser_ttl
      }
    }
  }

  rules {
    description = "Status feed: cache, respect origin Cache-Control (15-30 s) and ETag"
    expression  = "(http.host eq \"${var.api_hostname}\" and http.request.method eq \"GET\" and starts_with(http.request.uri.path, \"/v1/status-feed\"))"
    action      = "set_cache_settings"
    enabled     = true
    action_parameters {
      cache = true
      edge_ttl {
        mode = "respect_origin"
      }
      browser_ttl {
        mode = "respect_origin"
      }
      serve_stale {
        disable_stale_while_updating = false
      }
      respect_strong_etags = true
    }
  }

  rules {
    description = "API: never cache writes"
    expression  = "(http.host eq \"${var.api_hostname}\" and not http.request.method in {\"GET\" \"HEAD\"})"
    action      = "set_cache_settings"
    enabled     = true
    action_parameters {
      cache = false
    }
  }
}

# Edge rate limits per client IP (per-key limits are enforced in the API with Redis token buckets;
# rate limiting by header value needs Cloudflare Enterprise). period = 60 needs a Pro plan or higher.
resource "cloudflare_ruleset" "rate_limit" {
  zone_id = var.zone_id
  name    = "bottlemap-${var.environment}-rate-limit"
  kind    = "zone"
  phase   = "http_ratelimit"

  rules {
    description = "Report submissions per IP"
    expression  = "(http.host eq \"${var.api_hostname}\" and http.request.method eq \"POST\" and http.request.uri.path eq \"/v1/reports\")"
    action      = "block"
    enabled     = true
    ratelimit {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 60
      requests_per_period = var.reports_per_minute_per_ip
      mitigation_timeout  = 600
    }
    action_parameters {
      response {
        status_code  = 429
        content_type = "application/problem+json"
        content      = jsonencode({ type = "https://api.bottlemap.pl/problems/rate-limited", title = "Too Many Requests", status = 429, code = "RATE_LIMITED" })
      }
    }
  }

  rules {
    description = "All API requests per IP"
    expression  = "(http.host eq \"${var.api_hostname}\")"
    action      = "block"
    enabled     = true
    ratelimit {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 60
      requests_per_period = var.api_requests_per_minute_per_ip
      mitigation_timeout  = 60
    }
    action_parameters {
      response {
        status_code  = 429
        content_type = "application/problem+json"
        content      = jsonencode({ type = "https://api.bottlemap.pl/problems/rate-limited", title = "Too Many Requests", status = 429, code = "RATE_LIMITED" })
      }
    }
  }
}

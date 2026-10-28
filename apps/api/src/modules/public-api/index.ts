import type { BottleMapModule, ModuleContext } from "../../context";
import { registerApiKeyAuth } from "./api-key-auth";
import { DEPRECATIONS, registerDeprecationHeaders, type Deprecation } from "./deprecation";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import { createRedistributionPolicy } from "./redistribution";
import { createPublicApiRepo, type PublicApiRepo } from "./repository";
import { developerReadRoutes, developerWriteRoutes } from "./routes";
import { deliveryJob, webhookConsumer, type Fetch } from "./webhooks";

export interface PublicApiDeps {
  /** Defaults to the SQL repository on `ctx.sql`. */
  repo?: PublicApiRepo;
  /** Defaults to the Redis token bucket on `ctx.redis`. */
  rateLimiter?: RateLimiter;
  fetch?: Fetch;
  deprecations?: Record<string, Deprecation>;
}

/**
 * Public API concerns (design D11, spec: public-api): API keys and tiers, per-key rate limits,
 * Deprecation/Sunset headers, the redistribution filter (A6), the developer portal and webhooks.
 */
export function createPublicApiModule(deps: PublicApiDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, PublicApiRepo>();
  const repoFor = (ctx: ModuleContext) => () => {
    let repo = repos.get(ctx);
    if (!repo) {
      repo = deps.repo ?? createPublicApiRepo(ctx.sql);
      repos.set(ctx, repo);
    }
    return repo;
  };
  const fetchFn: Fetch = deps.fetch ?? ((url, init) => fetch(url, init));

  return {
    name: "public-api",
    async init(ctx) {
      ctx.services.redistribution = createRedistributionPolicy(ctx.config.REDISTRIBUTION_POLICY);
    },
    async httpPlugins(app, ctx) {
      registerApiKeyAuth(app, ctx, repoFor(ctx), deps.rateLimiter ?? createRateLimiter(ctx.redis));
      registerDeprecationHeaders(app, deps.deprecations ?? DEPRECATIONS);
    },
    readRoutes: (app, ctx) => developerReadRoutes(app, repoFor(ctx)),
    writeRoutes: (app, ctx) => developerWriteRoutes(app, ctx, repoFor(ctx)),
    consumers: (ctx) => [webhookConsumer(ctx, repoFor(ctx))],
    jobs: (ctx) => [deliveryJob(ctx, repoFor(ctx), fetchFn)],
  };
}

export const publicApiModule = createPublicApiModule();

import { MINUTE } from "@bottlemap/domain";
import { need, type BottleMapModule, type ModuleContext } from "../../context";
import { requireClient, requireUser } from "../../http/auth";
import { ApiError } from "../../http/errors";
import { autoConfirmPending, ledgerConsumer } from "./ledger";
import { readDistrictRanking, rebuildDistrictRanking } from "./ranking";
import { listRewards, pointsSummary, redeemReward } from "./redeem";
import { pgRewardsRepo, type RewardsRepo } from "./repo";

export interface RewardsModuleDeps {
  repo?: (ctx: ModuleContext) => RewardsRepo;
}

const zappkaUnavailable = () => new ApiError(404, "ZAPPKA_UNAVAILABLE", "Żappka linking is not available");

/** Rewards (spec: rewards): points ledger, levels, ranking, catalog, redemption, Żappka (A5). */
export function createRewardsModule(deps: RewardsModuleDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, RewardsRepo>();
  const repoOf = (ctx: ModuleContext) => {
    let repo = repos.get(ctx);
    if (!repo) repos.set(ctx, (repo = deps.repo?.(ctx) ?? pgRewardsRepo(ctx.sql)));
    return repo;
  };
  /** Żappka fulfilment only when the adapter advertises the capability and registered the service. */
  const zappkaOf = (ctx: ModuleContext) => (ctx.capabilities.zappka ? ctx.services.zappka : undefined);

  return {
    name: "rewards",

    async readRoutes(app, ctx) {
      app.get("/v1/me/points", { onRequest: requireUser }, (request) =>
        pointsSummary(repoOf(ctx), request.user!.id),
      );

      app.get("/v1/rewards", { onRequest: requireClient }, (request) =>
        listRewards(repoOf(ctx), request.user?.id),
      );

      app.get<{ Querystring: { limit: number } }>(
        "/v1/rankings/districts",
        {
          onRequest: requireClient,
          schema: {
            querystring: {
              type: "object",
              properties: { limit: { type: "integer", minimum: 1, maximum: 200, default: 20 } },
            },
          },
        },
        (request) => readDistrictRanking(ctx.redis, ctx.now(), request.query.limit),
      );
    },

    async writeRoutes(app, ctx) {
      app.post<{ Params: { rewardId: string }; Headers: { "idempotency-key": string } }>(
        "/v1/rewards/:rewardId/redeem",
        {
          onRequest: requireUser,
          schema: {
            headers: {
              type: "object",
              required: ["idempotency-key"],
              properties: { "idempotency-key": { type: "string", minLength: 8, maxLength: 128 } },
            },
          },
        },
        (request) =>
          redeemReward(
            {
              repo: repoOf(ctx),
              zappka: () => zappkaOf(ctx),
              allowGeneratedCoupons: ctx.config.NODE_ENV !== "production",
            },
            request.user!.id,
            request.params.rewardId,
            request.headers["idempotency-key"],
          ),
      );

      app.post<{ Body: { authorizationCode: string } }>(
        "/v1/me/zappka",
        {
          onRequest: requireUser,
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["authorizationCode"],
              properties: { authorizationCode: { type: "string", minLength: 1 } },
            },
          },
        },
        async (request, reply) => {
          const zappka = zappkaOf(ctx);
          if (!zappka) throw zappkaUnavailable();
          await zappka.link(request.user!.id, request.body.authorizationCode);
          await repoOf(ctx).setZappkaLinked(request.user!.id);
          return reply.status(204).send();
        },
      );
    },

    consumers(ctx) {
      return [ledgerConsumer(repoOf(ctx), () => need(ctx, "catalog"))];
    },

    jobs(ctx) {
      return [
        {
          name: "rewards.auto-confirm",
          everyMs: 5 * MINUTE,
          run: () => autoConfirmPending(repoOf(ctx), ctx.now()).then(),
        },
        {
          name: "rewards.district-ranking",
          everyMs: 5 * MINUTE,
          run: () => rebuildDistrictRanking(repoOf(ctx), ctx.redis, ctx.now()).then(),
        },
      ];
    },
  };
}

export const rewardsModule: BottleMapModule = createRewardsModule();

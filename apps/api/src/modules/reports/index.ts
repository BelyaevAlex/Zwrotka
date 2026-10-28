import type { ReportRequest } from "@bottlemap/contracts";
import { MINUTE, NEW_USER_TRUST, trustMean } from "@bottlemap/domain";
import { need, type BottleMapModule, type ModuleContext } from "../../context";
import { requireUser } from "../../http/auth";
import type { TrustService } from "../../services";
import { clearRawLocations, judgeDueReports } from "./judging";
import {
  createPhotoUpload,
  moderatePendingPhotos,
  s3PhotoStorage,
  type Moderator,
  type PhotoContentType,
  type PhotoStorage,
} from "./photos";
import { pgReportsRepo, type ReportsRepo } from "./repo";
import { submitReport } from "./submit";
import { verifyTurnstile, type TurnstileFetch } from "./turnstile";

export interface ReportsModuleDeps {
  repo?: (ctx: ModuleContext) => ReportsRepo;
  storage?: (ctx: ModuleContext) => PhotoStorage;
  moderator?: Moderator;
  /** Used for Turnstile siteverify; defaults to global fetch. */
  turnstileFetch?: TurnstileFetch;
}

export function trustService(repo: ReportsRepo): TrustService {
  return {
    async trustOf(userId) {
      return trustMean((await repo.getTrust(userId)) ?? NEW_USER_TRUST);
    },
  };
}

/** Status reporting (spec: status-reporting): submission, anti-fraud, trust, photos, GDPR. */
export function createReportsModule(deps: ReportsModuleDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, ReportsRepo>();
  const storages = new WeakMap<ModuleContext, PhotoStorage>();
  const repoOf = (ctx: ModuleContext) => {
    let repo = repos.get(ctx);
    if (!repo) repos.set(ctx, (repo = deps.repo?.(ctx) ?? pgReportsRepo(ctx.sql)));
    return repo;
  };
  const turnstileFetch: TurnstileFetch = deps.turnstileFetch ?? ((url, init) => fetch(url, init));
  const storageOf = (ctx: ModuleContext) => {
    let storage = storages.get(ctx);
    if (!storage) storages.set(ctx, (storage = deps.storage?.(ctx) ?? s3PhotoStorage(ctx.config)));
    return storage;
  };

  return {
    name: "reports",

    async init(ctx) {
      ctx.services.trust = trustService(repoOf(ctx));
    },

    async writeRoutes(app, ctx) {
      app.post<{ Body: ReportRequest }>(
        "/v1/reports",
        {
          onRequest: requireUser,
          schema: { body: { $ref: "openapi#/components/schemas/ReportRequest" } },
        },
        async (request, reply) => {
          // Bot check first (design P8); skipped when no Turnstile secret is configured.
          const secret = ctx.config.TURNSTILE_SECRET_KEY;
          if (secret) await verifyTurnstile(turnstileFetch, secret, request.body.turnstileToken, request.ip);
          const accepted = await submitReport(
            {
              repo: repoOf(ctx),
              catalog: () => need(ctx, "catalog"),
              status: () => need(ctx, "status"),
              now: ctx.now,
            },
            request.user!.id,
            request.body,
          );
          return reply.status(201).send(accepted);
        },
      );

      app.post<{ Body: { contentType: PhotoContentType } }>(
        "/v1/uploads/photo",
        {
          onRequest: requireUser,
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["contentType"],
              properties: {
                contentType: { type: "string", enum: ["image/jpeg", "image/png", "image/heic"] },
              },
            },
          },
        },
        async (request, reply) => {
          const upload = await createPhotoUpload(
            storageOf(ctx),
            request.user!.id,
            request.body.contentType,
            ctx.now(),
          );
          return reply.status(201).send(upload);
        },
      );
    },

    jobs(ctx) {
      return [
        { name: "reports.judge", everyMs: MINUTE, run: () => judgeDueReports(repoOf(ctx), ctx.now()).then() },
        {
          name: "reports.coarsen-locations",
          everyMs: 10 * MINUTE,
          run: () => clearRawLocations(repoOf(ctx), ctx.now()).then(),
        },
        {
          name: "reports.moderate-photos",
          everyMs: 30_000,
          run: () => moderatePendingPhotos(repoOf(ctx), storageOf(ctx), ctx.now(), deps.moderator).then(),
        },
      ];
    },
  };
}

export const reportsModule: BottleMapModule = createReportsModule();

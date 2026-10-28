import type { FastifyRequest } from "fastify";
import type { BottleMapModule, ModuleContext } from "../../context";
import { markUserDeleted, requireUser } from "../../http/auth";
import { notFound, unauthorized } from "../../http/errors";
import { createAccountRepo, type AccountRepo, type ProfileUpdate, type UserRow } from "./repository";

export interface AccountDeps {
  /** Defaults to the SQL repository on `ctx.sql`. */
  repo?: AccountRepo;
}

const userId = (request: FastifyRequest): string => {
  if (!request.user) throw unauthorized();
  return request.user.id;
};

export const meDto = (u: UserRow, ctx: ModuleContext) => ({
  id: u.id,
  displayName: u.displayName,
  district: u.district,
  anonymousReports: u.anonymousReports,
  zappkaLinked: u.zappkaLinked,
  zappkaAvailable: ctx.capabilities.zappka,
  googleLinked: u.googleLinked,
  email: u.email,
  memberSince: new Date(u.createdAt).toISOString(),
});

/** Profile (/v1/me) and GDPR data export and erasure (design D13). */
export function createAccountModule(deps: AccountDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, AccountRepo>();
  const repoFor = (ctx: ModuleContext): AccountRepo => {
    let repo = repos.get(ctx);
    if (!repo) {
      repo = deps.repo ?? createAccountRepo(ctx.sql);
      repos.set(ctx, repo);
    }
    return repo;
  };

  return {
    name: "account",
    async readRoutes(app, ctx) {
      app.get("/v1/me", { preHandler: requireUser }, async (request) => {
        const user = await repoFor(ctx).getUser(userId(request));
        if (!user) throw notFound("User");
        return meDto(user, ctx);
      });

      app.get("/v1/me/export", { preHandler: requireUser }, async (request, reply) => {
        const id = userId(request);
        const data = await repoFor(ctx).exportUser(id);
        if (!data.profile) throw notFound("User");
        reply
          .header("Cache-Control", "no-store")
          .header("Content-Disposition", `attachment; filename="bottlemap-export-${id}.json"`);
        return { exportedAt: ctx.now().toISOString(), ...data };
      });
    },
    async writeRoutes(app, ctx) {
      app.patch<{ Body: ProfileUpdate }>(
        "/v1/me",
        { preHandler: requireUser, schema: { body: { $ref: "openapi#/components/schemas/MeUpdate" } } },
        async (request) => {
          const user = await repoFor(ctx).updateUser(userId(request), request.body);
          if (!user) throw notFound("User");
          return meDto(user, ctx);
        },
      );

      app.delete("/v1/me", { preHandler: requireUser }, async (request, reply) => {
        const id = userId(request);
        await repoFor(ctx).eraseUser(id, ctx.now());
        await markUserDeleted(ctx.redis, id);
        return reply.status(204).send();
      });
    },
  };
}

export const accountModule = createAccountModule();

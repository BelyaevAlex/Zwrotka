import type { BottleMapModule, ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import {
  flapCheckJob,
  levelUpConsumer,
  pruneLocationsJob,
  statusConsumer,
  type NotifierDeps,
} from "./notifier";
import { partnerForwardingConsumer, type PartnerFetch } from "./partner";
import { createExpoSender, createPlatformSender, createWebPushSender, type PushSender } from "./push";
import { createNotificationsRepo, type NotificationsRepo } from "./repository";
import { notificationReadRoutes, notificationWriteRoutes } from "./routes";

export interface NotificationsDeps {
  /** Defaults to the SQL repository on `ctx.sql`. */
  repo?: NotificationsRepo;
  /** Defaults to Web Push (VAPID) for web subscriptions and the Expo push service for native tokens. */
  sender?: PushSender;
  /** Used for the partner webhook (A7). */
  fetch?: PartnerFetch;
}

/** Favourites, preferences, push tokens, location and the notifier (spec: notifications). */
export function createNotificationsModule(deps: NotificationsDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, NotificationsRepo>();
  let sender: PushSender | undefined = deps.sender;
  const notifierDeps = (ctx: ModuleContext): NotifierDeps => ({
    repo: () => {
      let repo = repos.get(ctx);
      if (!repo) {
        repo = deps.repo ?? createNotificationsRepo(ctx.sql);
        repos.set(ctx, repo);
      }
      return repo;
    },
    sender: () =>
      (sender ??= createPlatformSender({
        native: createExpoSender({ accessToken: ctx.config.EXPO_ACCESS_TOKEN }),
        web: createWebPushSender({
          vapid: {
            subject: ctx.config.VAPID_SUBJECT,
            publicKey: ctx.config.VAPID_PUBLIC_KEY,
            privateKey: ctx.config.VAPID_PRIVATE_KEY,
          },
          log: ctx.log,
        }),
      })),
  });
  const fetchFn: PartnerFetch = deps.fetch ?? ((url, init) => fetch(url, init));

  return {
    name: "notifications",
    readRoutes: (app, ctx) => notificationReadRoutes(app, ctx, notifierDeps(ctx).repo),
    writeRoutes: (app, ctx) => notificationWriteRoutes(app, ctx, notifierDeps(ctx).repo),
    consumers(ctx) {
      const d = notifierDeps(ctx);
      const list: Consumer[] = [statusConsumer(ctx), levelUpConsumer(ctx, d)];
      if (ctx.config.PARTNER_FORWARDING) list.push(partnerForwardingConsumer(ctx, fetchFn));
      return list;
    },
    jobs: (ctx) => [flapCheckJob(ctx, notifierDeps(ctx)), pruneLocationsJob(ctx, notifierDeps(ctx))],
  };
}

export const notificationsModule = createNotificationsModule();

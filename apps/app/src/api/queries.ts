import type {
  LatLng,
  MachineStatus,
  Me,
  MeUpdate,
  NotificationPreferences,
  paths,
  Redemption,
  ReportKind,
} from "@bottlemap/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { filtersParam, type FilterKey } from "../lib/filters";
import { api, ApiError, ensureOk, unwrap } from "./client";
import { session as session$ } from "./session.default";

export const queryKeys = {
  me: ["me"] as const,
  points: ["me", "points"] as const,
  favourites: ["me", "favourites"] as const,
  notificationPrefs: ["me", "notification-preferences"] as const,
  rewards: ["rewards"] as const,
  ranking: ["rankings", "districts"] as const,
  nearby: (center: LatLng | null, filters: readonly FilterKey[]) =>
    ["stores", "nearby", center?.lat, center?.lng, filtersParam(filters)] as const,
  search: (q: string) => ["stores", "search", q] as const,
  geocode: (q: string) => ["geocode", q] as const,
  store: (id: string) => ["stores", id] as const,
  machineStatus: (id: string) => ["machines", id, "status"] as const,
  history: (id: string) => ["machines", id, "history"] as const,
  prediction: (id: string) => ["machines", id, "prediction"] as const,
};

/** Rounds the query position (~100 m) so small GPS jitter does not refetch the list. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ---- shared query definitions (hooks + startup preloading, change app-startup-preload) ------

/**
 * The nearest list is keyed on a ~250 m grid: small map pans and GPS jitter keep the same key, so
 * they do not refetch (the list is sorted by distance on the client anyway).
 */
const NEARBY_GRID = 0.0025;
const snapToGrid = (n: number) => Number((Math.round(n / NEARBY_GRID) * NEARBY_GRID).toFixed(4));

export const nearbyQuery = (center: LatLng, filters: readonly FilterKey[]) => {
  const c = { lat: snapToGrid(center.lat), lng: snapToGrid(center.lng) };
  return {
    queryKey: queryKeys.nearby(c, filters),
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/stores/nearby", {
          params: { query: { lat: c.lat, lng: c.lng, limit: 10, filters: filtersParam(filters) } },
        }),
      ).items,
  };
};

export const meQuery = {
  queryKey: queryKeys.me,
  queryFn: async () => unwrap(await api.GET("/v1/me")),
};

export const pointsQuery = {
  queryKey: queryKeys.points,
  queryFn: async () => unwrap(await api.GET("/v1/me/points")),
};

export const favouritesQuery = {
  queryKey: queryKeys.favourites,
  queryFn: async () => unwrap(await api.GET("/v1/me/favourites")).items,
};

export const notificationPrefsQuery = {
  queryKey: queryKeys.notificationPrefs,
  queryFn: async () => unwrap(await api.GET("/v1/me/notification-preferences")),
};

export const rewardsQuery = {
  queryKey: queryKeys.rewards,
  queryFn: async () => unwrap(await api.GET("/v1/rewards")).items,
};

export const rankingQuery = {
  queryKey: queryKeys.ranking,
  staleTime: 10 * 60_000,
  queryFn: async () => unwrap(await api.GET("/v1/rankings/districts", { params: { query: { limit: 5 } } })),
};

// ---- stores -------------------------------------------------------------------------------

export function useNearbyStores(center: LatLng | null, filters: readonly FilterKey[]) {
  const opts = nearbyQuery(center ?? { lat: 0, lng: 0 }, filters);
  return useQuery({ ...opts, enabled: !!center, placeholderData: (prev) => prev });
}

export function useStoreSearch(q: string, near: LatLng | null) {
  const term = q.trim();
  return useQuery({
    queryKey: [...queryKeys.search(term), near ? round3(near.lat) : null, near ? round3(near.lng) : null],
    enabled: term.length >= 2,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/stores", {
          params: { query: { q: term, limit: 20, ...(near ? { lat: near.lat, lng: near.lng } : {}) } },
        }),
      ).items,
  });
}

/**
 * Addresses matching what the user typed, for picking the point they are setting out from.
 * Any address in Poland resolves here, not only places where a machine already stands.
 */
export function useGeocode(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: queryKeys.geocode(term),
    enabled: term.length >= 2,
    // Addresses do not move, so a result stays good for the whole session.
    staleTime: Infinity,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      unwrap(await api.GET("/v1/geocode", { params: { query: { q: term, limit: 8 } } })).items,
  });
}

export function useStore(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.store(id ?? ""),
    enabled: !!id,
    queryFn: async () =>
      unwrap(await api.GET("/v1/stores/{storeId}", { params: { path: { storeId: id! } } })),
  });
}

// ---- machines -----------------------------------------------------------------------------

/** Machine status; seeded from the store payload and then kept fresh by SSE. */
export function useMachineStatus(id: string | undefined, initial?: MachineStatus) {
  return useQuery({
    queryKey: queryKeys.machineStatus(id ?? ""),
    enabled: !!id,
    initialData: initial,
    initialDataUpdatedAt: initial ? Date.parse(initial.computedAt) : undefined,
    staleTime: 30_000,
    queryFn: async () =>
      unwrap(await api.GET("/v1/machines/{machineId}/status", { params: { path: { machineId: id! } } })),
  });
}

export function useMachineHistory(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.history(id ?? ""),
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/machines/{machineId}/history", {
          params: { path: { machineId: id! }, query: { window: "24h" } },
        }),
      ),
  });
}

export function usePrediction(id: string | undefined, horizon = 60) {
  return useQuery({
    queryKey: queryKeys.prediction(id ?? ""),
    enabled: !!id,
    staleTime: 10 * 60_000,
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/machines/{machineId}/prediction", {
          params: { path: { machineId: id! }, query: { horizon } },
        }),
      ),
  });
}

// ---- reports ------------------------------------------------------------------------------

export interface ReportInput {
  machineId: string;
  kind: ReportKind;
  location: LatLng;
  accuracyM: number;
  photoKey?: string;
  comment?: string;
  /** Cloudflare Turnstile token (design P8); omitted when the widget is not configured. */
  turnstileToken?: string;
}

type ReportBody = paths["/v1/reports"]["post"]["requestBody"]["content"]["application/json"];

export function useSubmitReport() {
  const qc = useQueryClient();
  return useMutation({
    // `turnstileToken` is new in the contract (switch-client-to-pwa); typed locally until the
    // regenerated contract types land, hence the cast.
    mutationFn: async (input: ReportInput) =>
      unwrap(await api.POST("/v1/reports", { body: input as ReportBody })),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.machineStatus(res.status.machineId), res.status);
      void qc.invalidateQueries({ queryKey: queryKeys.points });
      void qc.invalidateQueries({ queryKey: ["status-feed"] });
    },
  });
}

type PhotoContentType = "image/jpeg" | "image/png" | "image/heic";

export function photoContentType(mime: string | null | undefined): PhotoContentType {
  if (mime === "image/png" || mime === "image/heic") return mime;
  return "image/jpeg";
}

/** POST /v1/uploads/photo → PUT the file to the pre-signed URL. Returns the photo key. */
export async function uploadPhoto(file: Blob): Promise<string> {
  const contentType = photoContentType(file.type);
  const upload = unwrap(await api.POST("/v1/uploads/photo", { body: { contentType } }));
  // Plain fetch: the pre-signed storage URL must not receive the session cookie.
  const put = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!put.ok) throw new ApiError(put.status, undefined);
  return upload.photoKey;
}

// ---- me -----------------------------------------------------------------------------------

export function useMe() {
  return useQuery(meQuery);
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: MeUpdate) => unwrap(await api.PATCH("/v1/me", { body: patch })),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: queryKeys.me });
      const prev = qc.getQueryData<Me>(queryKeys.me);
      if (prev) qc.setQueryData<Me>(queryKeys.me, { ...prev, ...patch } as Me);
      return { prev };
    },
    onError: (_e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKeys.me, ctx.prev);
    },
    onSuccess: (me) => qc.setQueryData(queryKeys.me, me),
  });
}

export function usePoints() {
  return useQuery(pointsQuery);
}

export function useFavourites() {
  return useQuery(favouritesQuery);
}

export function useToggleFavourite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ storeId, favourite }: { storeId: string; favourite: boolean }) => {
      const params = { params: { path: { storeId } } };
      ensureOk(
        favourite
          ? await api.PUT("/v1/me/favourites/{storeId}", params)
          : await api.DELETE("/v1/me/favourites/{storeId}", params),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.favourites }),
  });
}

export function useNotificationPrefs() {
  return useQuery(notificationPrefsQuery);
}

export function useSetNotificationPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (prefs: NotificationPreferences) =>
      unwrap(await api.PUT("/v1/me/notification-preferences", { body: prefs })),
    onMutate: async (prefs) => {
      await qc.cancelQueries({ queryKey: queryKeys.notificationPrefs });
      const prev = qc.getQueryData<NotificationPreferences>(queryKeys.notificationPrefs);
      qc.setQueryData(queryKeys.notificationPrefs, prefs);
      return { prev };
    },
    onError: (_e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKeys.notificationPrefs, ctx.prev);
    },
    onSuccess: (prefs) => qc.setQueryData(queryKeys.notificationPrefs, prefs),
  });
}

/** Body of `POST /v1/me/push-tokens` for a Web Push subscription (design P6). */
export interface WebPushRegistration {
  platform: "web";
  /** The subscription endpoint URL (unique per subscription). */
  token: string;
  subscription: PushSubscriptionJSON;
}

type PushTokenBody = paths["/v1/me/push-tokens"]["post"]["requestBody"]["content"]["application/json"];

export async function registerWebPush(body: WebPushRegistration): Promise<void> {
  // `platform: "web"` + `subscription` are new in the contract; typed locally until regenerated.
  ensureOk(await api.POST("/v1/me/push-tokens", { body: body as unknown as PushTokenBody }));
}

export async function shareCoarseLocation(location: LatLng): Promise<void> {
  ensureOk(
    await api.PUT("/v1/me/location", {
      body: { lat: round3(location.lat), lng: round3(location.lng) },
    }),
  );
}

/** Withdraws location consent: deletes the stored coarse location. */
export async function clearCoarseLocation(): Promise<void> {
  ensureOk(await api.DELETE("/v1/me/location"));
}

export function useLinkZappka() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (authorizationCode: string) =>
      ensureOk(await api.POST("/v1/me/zappka", { body: { authorizationCode } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.me }),
  });
}

/**
 * Exchanges a Google ID token for a session. The server links it to the anonymous account the
 * app is already using, so everything collected before signing in is kept; every cached query
 * is dropped afterwards because the session may now point at a different user.
 */
export function useSignInWithGoogle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (idToken: string) => unwrap(await api.POST("/v1/auth/google", { body: { idToken } })),
    onSuccess: async (session) => {
      await session$.adopt(session.token);
      await qc.invalidateQueries();
    },
  });
}

/**
 * Signs out of the Google-linked account on this device: clears the session cookies, starts a
 * fresh anonymous device session, and tells Google not to auto-pick the previous account.
 */
export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const [{ forgetGoogleAccount }, { rotateDeviceId }] = await Promise.all([
        import("../lib/googleSignIn"),
        import("./session"),
      ]);
      ensureOk(await api.POST("/v1/auth/logout"));
      await forgetGoogleAccount().catch(() => undefined);
      rotateDeviceId(typeof localStorage !== "undefined" ? localStorage : undefined);
      await session$.reset();
      await session$.ensure();
    },
    onSuccess: async () => {
      await qc.invalidateQueries();
    },
  });
}

// ---- rewards ------------------------------------------------------------------------------

export function useRewards() {
  return useQuery(rewardsQuery);
}

export function useDistrictRanking() {
  return useQuery(rankingQuery);
}

/** Redeems with a caller-supplied idempotency key, so a retry after a network error is safe. */
export function useRedeemReward() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rewardId, idempotencyKey }: { rewardId: string; idempotencyKey: string }) =>
      unwrap<Redemption>(
        await api.POST("/v1/rewards/{rewardId}/redeem", {
          params: { path: { rewardId }, header: { "Idempotency-Key": idempotencyKey } },
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.points });
      void qc.invalidateQueries({ queryKey: queryKeys.rewards });
    },
  });
}

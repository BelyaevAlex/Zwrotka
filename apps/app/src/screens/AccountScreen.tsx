import type { NotificationPreferences } from "@bottlemap/contracts";
import {
  Avatar,
  Button,
  Card,
  Dialog,
  Group,
  IconButton,
  NavRow,
  ProgressBar,
  SectionHeader,
  SwitchRow,
  useTheme,
  type ThemePreference,
} from "@bottlemap/ui-app";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  useFavourites,
  useMe,
  useNotificationPrefs,
  usePoints,
  useSetNotificationPrefs,
  useUpdateMe,
} from "../api/queries";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { InstallGuide } from "../components/InstallGuide";
import { ErrorState, Loading } from "../components/States";
import { config } from "../config";
import { FILTERS, filterLabel, type FilterKey } from "../lib/filters";
import { formatPoints, initials } from "../lib/format";
import { memberSinceLabel } from "../lib/time";
import { useLocation } from "../location/LocationProvider";
import { useDefaultFilter } from "../preferences";
import { enableBrowserPush } from "../pwa/enablePush";

const THEME_LABEL: Record<ThemePreference, string> = { system: "Systemowy", light: "Jasny", dark: "Ciemny" };

type Choice = "filter" | "location" | "theme" | null;

export default function AccountScreen() {
  const navigate = useNavigate();
  const me = useMe();
  const points = usePoints();
  const favourites = useFavourites();
  const prefs = useNotificationPrefs();
  const setPrefs = useSetNotificationPrefs();
  const updateMe = useUpdateMe();
  const [defaultFilter, setDefaultFilter] = useDefaultFilter();
  const location = useLocation();
  const theme = useTheme();
  const [choice, setChoice] = useState<Choice>(null);
  const [installGuide, setInstallGuide] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyPref, setBusyPref] = useState<keyof NotificationPreferences | null>(null);

  const togglePref = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!prefs.data) return;
    if (value) {
      setBusyPref(key);
      try {
        const result = await enableBrowserPush().catch(() => "unsupported" as const);
        if (result === "ios-install-required") {
          // iOS tab: show the guide instead of the permission prompt (spec notifications).
          setInstallGuide(true);
          return;
        }
        if (result === "denied") {
          setNotice(
            "Powiadomienia są zablokowane. Zezwól na nie w ustawieniach przeglądarki dla tej strony.",
          );
          return;
        }
        if (result === "unsupported" || result === "not-configured") {
          setNotice("Ta przeglądarka nie obsługuje powiadomień push.");
          return;
        }
        // Nearby alerts need a coarse last-known location (consent = this switch + browser permission).
        if (key === "nearbyFull") {
          if (!location.sharing) await location.setSharing(true);
          await location.request();
        }
      } finally {
        setBusyPref(null);
      }
    }
    setPrefs.mutate({ ...prefs.data, [key]: value });
  };

  const share = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share)
        await navigator.share({
          title: "Zwrotka",
          text: "Gdzie oddać butelki? Wszystkie automaty kaucyjne w Zwrotce",
          url,
        });
      else await navigator.clipboard?.writeText(url);
    } catch {
      // dismissed
    }
  };

  const m = me.data;
  const p = points.data;
  const zappkaHref = config.zappkaAuthUrl
    ? `${config.zappkaAuthUrl}${config.zappkaAuthUrl.includes("?") ? "&" : "?"}redirect_uri=${encodeURIComponent(
        `${window.location.origin}/zappka`,
      )}`
    : undefined;

  return (
    <main className="page">
      <div className="page__header">
        <h1 className="page__title">Konto</h1>
        <IconButton icon="share" label="Poleć Zwrotkę" flat onClick={() => void share()} />
      </div>

      {me.isLoading ? (
        <Loading />
      ) : me.isError || !m ? (
        <ErrorState onRetry={() => void me.refetch()} />
      ) : (
        <Card>
          <div className="row" style={{ gap: 12 }}>
            <Avatar initials={initials(m.displayName)} size={56} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{m.displayName ?? "Anonimowy użytkownik"}</strong>
              <div className="small muted">
                {[m.district, memberSinceLabel(m.memberSince)].filter(Boolean).join(" · ")}
              </div>
              {m.zappkaLinked ? (
                <div className="row small">
                  <strong>żabka</strong>
                  <span style={{ color: "var(--bm-accent)" }}>Żappka połączona</span>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      )}

      <section>
        <SectionHeader title="Logowanie" />
        <Card>
          <GoogleSignIn />
        </Card>
      </section>

      {p ? (
        <Card variant="hero">
          <div className="row row--between">
            <div>
              <div className="small" style={{ opacity: 0.72 }}>
                Poziom {p.level.name}
              </div>
              <div style={{ fontSize: 24, fontWeight: 800 }}>{formatPoints(p.balance)}</div>
            </div>
            <Button size="sm" onClick={() => navigate("/rewards")}>
              Wymień
            </Button>
          </div>
          <div style={{ marginTop: 12 }}>
            <ProgressBar
              value={p.level.progress}
              trackColor="rgba(255,255,255,0.15)"
              label={`Postęp poziomu ${p.level.name}`}
            />
          </div>
        </Card>
      ) : null}

      <section>
        <SectionHeader title="Powiadomienia" />
        {prefs.data ? (
          <Group>
            <SwitchRow
              icon="alert"
              tone="danger"
              title="Awaria w ulubionych"
              checked={prefs.data.favouriteBroken}
              disabled={busyPref !== null}
              onChange={(v) => void togglePref("favouriteBroken", v)}
            />
            <SwitchRow
              icon="full"
              tone="warning"
              title="Pełny automat w pobliżu"
              checked={prefs.data.nearbyFull}
              disabled={busyPref !== null}
              onChange={(v) => void togglePref("nearbyFull", v)}
            />
            <SwitchRow
              icon="clock"
              tone="info"
              title="Przypomnienie o zwrocie"
              checked={prefs.data.returnReminder}
              disabled={busyPref !== null}
              onChange={(v) => void togglePref("returnReminder", v)}
            />
          </Group>
        ) : prefs.isError ? (
          <ErrorState onRetry={() => void prefs.refetch()} />
        ) : (
          <Loading />
        )}
      </section>

      <section>
        <SectionHeader title="Mapa i zgłoszenia" />
        <Group>
          <NavRow
            icon="map"
            tone="success"
            title="Domyślny filtr"
            value={filterLabel(defaultFilter)}
            onClick={() => setChoice("filter")}
          />
          <NavRow
            icon="star"
            tone="warning"
            title="Ulubione automaty"
            value={favourites.data ? String(favourites.data.length) : undefined}
            onClick={() => navigate("/history#ulubione")}
          />
          <NavRow
            icon="navigate"
            tone="info"
            title="Lokalizacja"
            value={
              location.permission === "denied"
                ? "Zablokowana"
                : location.sharing
                  ? "Podczas używania"
                  : "Wyłączona"
            }
            onClick={() => setChoice("location")}
          />
          <SwitchRow
            icon="shield"
            tone="success"
            title="Anonimowe zgłoszenia"
            checked={m?.anonymousReports ?? false}
            disabled={!m}
            onChange={(v) => updateMe.mutate({ anonymousReports: v })}
          />
          {m?.zappkaAvailable ? (
            <NavRow
              icon="gift"
              tone="success"
              title={m.zappkaLinked ? "Żappka połączona" : "Połącz konto Żappka"}
              value={m.zappkaLinked ? "Połączono" : undefined}
              href={!m.zappkaLinked ? zappkaHref : undefined}
              onClick={
                !m.zappkaLinked && !zappkaHref
                  ? () => setNotice("Łączenie konta Żappka nie jest jeszcze dostępne.")
                  : undefined
              }
            />
          ) : null}
          <NavRow
            icon="bell"
            tone="neutral"
            title="Motyw"
            value={THEME_LABEL[theme.preference]}
            onClick={() => setChoice("theme")}
          />
        </Group>
      </section>

      <Group>
        <NavRow icon="help" tone="neutral" title="Pomoc i kontakt" href={`mailto:${config.helpEmail}`} />
      </Group>

      <Dialog
        open={choice === "filter"}
        title="Domyślny filtr"
        onClose={() => setChoice(null)}
        actions={
          <>
            {[
              ...FILTERS.map((f) => ({ label: f.label, value: f.key as FilterKey | null })),
              { label: "Brak", value: null },
            ].map((o) => (
              <Button
                key={o.label}
                block
                variant={o.value === defaultFilter ? "primary" : "secondary"}
                onClick={() => {
                  setDefaultFilter(o.value);
                  setChoice(null);
                }}
              >
                {o.label}
              </Button>
            ))}
          </>
        }
      />
      <Dialog
        open={choice === "location"}
        title="Lokalizacja"
        onClose={() => setChoice(null)}
        actions={
          <>
            <Button
              block
              variant={location.sharing ? "primary" : "secondary"}
              onClick={() => {
                setChoice(null);
                void location.setSharing(true).then(() => location.request());
              }}
            >
              Podczas używania
            </Button>
            <Button
              block
              variant={!location.sharing ? "primary" : "secondary"}
              onClick={() => {
                setChoice(null);
                void location.setSharing(false);
              }}
            >
              Wyłączona
            </Button>
          </>
        }
      >
        Gdy aplikacja jest otwarta, co najwyżej co 10 minut wysyłamy przybliżoną lokalizację (ok. 100 m) do
        alertów „Pełny automat w pobliżu”. Nie używamy lokalizacji w tle.
        {location.permission === "denied" ? " Dostęp jest zablokowany w ustawieniach przeglądarki." : null}
      </Dialog>
      <Dialog
        open={choice === "theme"}
        title="Motyw"
        onClose={() => setChoice(null)}
        actions={
          <>
            {(["system", "light", "dark"] as const).map((t) => (
              <Button
                key={t}
                block
                variant={theme.preference === t ? "primary" : "secondary"}
                onClick={() => {
                  theme.setPreference(t);
                  setChoice(null);
                }}
              >
                {THEME_LABEL[t]}
              </Button>
            ))}
          </>
        }
      />
      <Dialog
        open={!!notice}
        title="Informacja"
        onClose={() => setNotice(null)}
        actions={
          <Button block onClick={() => setNotice(null)}>
            OK
          </Button>
        }
      >
        {notice}
      </Dialog>
      <InstallGuide open={installGuide} onClose={() => setInstallGuide(false)} />
    </main>
  );
}

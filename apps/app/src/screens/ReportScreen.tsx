import type { ReportKind } from "@bottlemap/contracts";
import { distanceM } from "@bottlemap/domain";
import { Button, Dialog, Icon, IconButton, PointsPill, RadioGroup, useTheme } from "@bottlemap/ui-app";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { uploadPhoto, useStore, useSubmitReport } from "../api/queries";
import { ChainMark } from "../components/ChainMark";
import { InstallGuide, shouldOfferInstallGuide } from "../components/InstallGuide";
import { Turnstile } from "../components/Turnstile";
import { config } from "../config";
import { useOnline } from "../hooks/useOnline";
import { formatSignedPoints } from "../lib/format";
import { reportProblemMessage } from "../lib/problems";
import { REPORT_KINDS } from "../lib/status";
import { distanceLabel } from "../lib/time";
import { useLocation, type Fix } from "../location/LocationProvider";

/** Points shown before submitting; the actual pending amount comes back in the response. */
const REPORT_POINTS = 10;

type Phase = "idle" | "locating" | "uploading" | "sending";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Wyślij zgłoszenie",
  locating: "Ustalam lokalizację…",
  uploading: "Wysyłam zdjęcie…",
  sending: "Wysyłam…",
};

const OPTIONS = REPORT_KINDS.map((k) => ({
  value: k.kind,
  title: k.title,
  description: k.description,
  icon: k.icon,
  tone: k.tone,
}));

export default function ReportScreen() {
  const { machineId } = useParams<{ machineId: string }>();
  const [params] = useSearchParams();
  const storeId = params.get("store") ?? undefined;
  const navigate = useNavigate();
  const online = useOnline();
  const { resolved } = useTheme();
  const store = useStore(storeId);
  const { fix, permission, request } = useLocation();
  const submit = useSubmitReport();

  const [kind, setKind] = useState<ReportKind>("WORKING");
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [done, setDone] = useState<{ points: number } | null>(null);
  const [installGuide, setInstallGuide] = useState(false);

  // Opening the report screen is the user action that may ask for location (design P7).
  useEffect(() => {
    void request();
  }, [request]);

  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (photoUrl ? URL.revokeObjectURL(photoUrl) : undefined), [photoUrl]);

  const distance = store.data && fix ? distanceM(fix.location, store.data.location) : null;
  const needsTurnstile = !!config.turnstileSiteKey;
  const close = () => (window.history.length > 1 ? navigate(-1) : navigate("/mapa"));

  const onSubmit = async () => {
    if (!machineId) return;
    setError(null);
    try {
      setPhase("locating");
      const f: Fix | null = (await request()) ?? fix;
      if (!f) {
        setError("Włącz dostęp do lokalizacji — zgłoszenie można wysłać tylko przy automacie.");
        return;
      }
      let photoKey: string | undefined;
      if (photo) {
        setPhase("uploading");
        try {
          photoKey = await uploadPhoto(photo);
        } catch {
          setError("Nie udało się wysłać zdjęcia. Usuń je albo spróbuj ponownie.");
          return;
        }
      }
      setPhase("sending");
      const res = await submit.mutateAsync({
        machineId,
        kind,
        location: f.location,
        accuracyM: Math.round(f.accuracyM),
        ...(photoKey ? { photoKey } : {}),
        ...(comment.trim() ? { comment: comment.trim().slice(0, 280) } : {}),
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      setDone({ points: res.pendingPoints });
    } catch (e) {
      setError(reportProblemMessage(e instanceof ApiError ? e.problem : e));
    } finally {
      setPhase("idle");
    }
  };

  const finish = () => {
    setDone(null);
    // Risk mitigation (design): offer the install guide after the first successful report on iOS.
    if (shouldOfferInstallGuide()) setInstallGuide(true);
    else close();
  };

  const subtitle = [store.data?.name, distance != null ? `${distanceLabel(distance)} od Ciebie` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <main className="page page--footer" style={{ gap: 16 }}>
        <div className="page__header">
          <IconButton icon="close" label="Zamknij" flat size={40} onClick={close} />
          <PointsPill variant="soft" label={formatSignedPoints(REPORT_POINTS)} />
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <h1 className="page__title" style={{ fontSize: 28 }}>
            Jak działa butelkomat?
          </h1>
          <span className="row small muted">
            <ChainMark chain={store.data?.chain} chainKey={store.data?.chainKey} />
            {subtitle}
          </span>
          {fix ? (
            <span className="small muted">Dokładność lokalizacji: ±{Math.round(fix.accuracyM)} m</span>
          ) : permission === "denied" ? (
            <div className="error-box" role="alert">
              <Icon name="pin" size={18} />
              <span>
                Do zgłoszenia potrzebna jest lokalizacja — potwierdza, że jesteś przy automacie. Zezwól na
                dostęp do lokalizacji w ustawieniach przeglądarki.
              </span>
            </div>
          ) : null}
        </div>

        <RadioGroup label="Jak działa butelkomat?" options={OPTIONS} value={kind} onChange={setKind} />

        {!extrasOpen ? (
          <button type="button" className="pill-button" onClick={() => setExtrasOpen(true)}>
            <Icon name="camera" size={18} />
            Dodaj zdjęcie lub komentarz
          </button>
        ) : (
          <div className="stack">
            <label className="bm-visually-hidden" htmlFor="report-comment">
              Komentarz
            </label>
            <textarea
              id="report-comment"
              className="textarea"
              value={comment}
              maxLength={280}
              placeholder="Komentarz (opcjonalnie)"
              onChange={(e) => setComment(e.target.value)}
            />
            {photo && photoUrl ? (
              <div className="row">
                <img
                  src={photoUrl}
                  alt="Wybrane zdjęcie"
                  width={64}
                  height={64}
                  style={{ objectFit: "cover", borderRadius: 8 }}
                />
                <Button variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                  Usuń zdjęcie
                </Button>
              </div>
            ) : (
              <label className="pill-button" style={{ color: "var(--bm-text)" }}>
                <Icon name="camera" size={18} />
                Zrób lub wybierz zdjęcie
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/heic"
                  capture="environment"
                  className="bm-visually-hidden"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
            <span className="small muted">
              Zdjęcia są moderowane i pozbawiane metadanych (EXIF) przed publikacją.
            </span>
          </div>
        )}

        {needsTurnstile ? (
          <Turnstile siteKey={config.turnstileSiteKey!} theme={resolved} onToken={setTurnstileToken} />
        ) : null}

        {!online ? (
          <div className="error-box" role="status">
            <Icon name="wifiOff" size={18} />
            <span>Jesteś offline. Zgłoszenie wyślesz po odzyskaniu połączenia.</span>
          </div>
        ) : null}

        {error ? (
          <div className="error-box" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}
      </main>

      <div className="footer-bar">
        <Button
          loading={phase !== "idle"}
          disabled={!machineId || !online || (needsTurnstile && !turnstileToken)}
          onClick={() => void onSubmit()}
        >
          {PHASE_LABEL[phase]}
        </Button>
      </div>

      <Dialog
        open={!!done}
        title="Dziękujemy za zgłoszenie!"
        onClose={finish}
        actions={
          <Button block onClick={finish}>
            Gotowe
          </Button>
        }
      >
        {done
          ? `${formatSignedPoints(done.points)} oczekuje na potwierdzenie. Punkty zatwierdzimy, gdy zgłoszenie potwierdzi się w ciągu 2 godzin.`
          : null}
      </Dialog>
      <InstallGuide
        open={installGuide}
        onClose={() => {
          setInstallGuide(false);
          close();
        }}
      />
    </>
  );
}

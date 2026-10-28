import type { ReportKind } from "@bottlemap/contracts";
import { distanceM } from "@bottlemap/domain";
import { Button, Dialog, Icon, IconButton, RadioGroup, useTheme } from "@bottlemap/ui-app";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { uploadPhoto, useStore, useSubmitReport } from "../api/queries";
import { InstallGuide, shouldOfferInstallGuide } from "../components/InstallGuide";
import { Turnstile } from "../components/Turnstile";
import { config } from "../config";
import { MapWorkspace } from "../components/MapWorkspace";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { useOnline } from "../hooks/useOnline";
import { chainName } from "../lib/chains";
import { formatSignedPoints } from "../lib/format";
import { reportProblemMessage } from "../lib/problems";
import { REPORT_KINDS } from "../lib/status";
import { distanceLabel } from "../lib/time";
import { useLocation, type Fix } from "../location/LocationProvider";
import "./map-workspace.css";

const SHORT_ACCEPTS: Record<string, string> = { PET: "PET", CAN: "puszki", GLASS: "szkło" };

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
  const desktop = useIsDesktop();
  const titleId = useId();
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
  const close = () => {
    if (desktop) navigate(storeId ? `/store/${storeId}` : "/mapa", { replace: true });
    else if (window.history.length > 1) navigate(-1);
    else navigate("/mapa");
  };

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

  const subtitle = [
    store.data?.chain?.trim() ? chainName(store.data) : null,
    store.data?.name,
    distance != null ? `${distanceLabel(distance)} od Ciebie` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const machines = store.data?.machines ?? [];

  const submitButton = (
    <Button
      className="rp__submit"
      loading={phase !== "idle"}
      disabled={!machineId || !online || (needsTurnstile && !turnstileToken)}
      onClick={() => void onSubmit()}
    >
      {PHASE_LABEL[phase]}
    </Button>
  );

  const content = (
    <div className="rp">
      <div className="rp__top">
        <IconButton className="rp__close" icon="close" label="Zamknij" size={44} onClick={close} />
        <span className="zw-lime-pill">{formatSignedPoints(REPORT_POINTS)}</span>
      </div>

      <div>
        <h1 className="rp__title" id={titleId}>
          Jak działa automat?
        </h1>
        {subtitle ? <p className="rp__sub">{subtitle}</p> : null}
      </div>

      {machines.length > 1 ? (
        <div className="rp__tabs" role="tablist" aria-label="Automat">
          {machines.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              className="rp__tab"
              aria-selected={m.id === machineId}
              onClick={() =>
                navigate(`/report/${m.id}?store=${encodeURIComponent(storeId ?? "")}`, { replace: true })
              }
            >
              Automat {i + 1} · {m.accepts.map((a) => SHORT_ACCEPTS[a] ?? a).join(", ")}
            </button>
          ))}
        </div>
      ) : null}

      {!fix && permission === "denied" ? (
        <div className="error-box" role="alert">
          <Icon name="pin" size={18} />
          <span>
            Do zgłoszenia potrzebna jest lokalizacja — potwierdza, że jesteś przy automacie. Zezwól na dostęp
            do lokalizacji w ustawieniach przeglądarki.
          </span>
        </div>
      ) : null}

      <RadioGroup label="Jak działa automat?" options={OPTIONS} value={kind} onChange={setKind} />

      {!extrasOpen ? (
        <button type="button" className="rp__extras-btn" onClick={() => setExtrasOpen(true)}>
          <Icon name="camera" size={20} />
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
            <label className="rp__extras-btn" style={{ color: "var(--bm-text)" }}>
              <Icon name="camera" size={20} />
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

      {fix ? <p className="rp__note">Dokładność lokalizacji: ±{Math.round(fix.accuracyM)} m</p> : null}
      {desktop ? submitButton : null}
    </div>
  );

  const dialogs = (
    <>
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

  if (desktop) {
    return (
      <MapWorkspace
        selectedId={storeId}
        modal={
          <>
            <ReportModal labelledBy={titleId} onClose={close} hidden={!!done || installGuide}>
              {content}
            </ReportModal>
            {dialogs}
          </>
        }
      />
    );
  }

  return (
    <>
      <main className="rp-page">{content}</main>
      <div className="footer-bar rp-page__footer">{submitButton}</div>
      {dialogs}
    </>
  );
}

/** Centred modal over the dimmed workspace (Figma "Laptop · 03 Zgłoś status"). */
function ReportModal({
  labelledBy,
  onClose,
  hidden,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  hidden: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !hiddenRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="mw-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className="mw-modal__box"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

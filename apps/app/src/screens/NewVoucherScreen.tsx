import { Chip, Icon } from "@bottlemap/ui-app";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { VoucherIcon } from "../components/VoucherIcons";
import { useIsDesktop } from "../hooks/useMediaQuery";
import {
  addVoucher,
  CHAINS,
  clearStagedPhoto,
  compressPhoto,
  formatAmount,
  parseAmount,
  peekStagedPhoto,
} from "../lib/vouchers";
import { startLiveScan, type LiveHit } from "../lib/liveScan";
import { readVoucherPhoto, type PhotoReading } from "../lib/readVoucherPhoto";
import VouchersScreen from "./VouchersScreen";
import "./vouchers.css";

interface Draft {
  chain: string;
  amount: string;
  code: string;
  validUntil: string;
}

const EMPTY: Draft = { chain: "", amount: "", code: "", validUntil: "" };

type CameraState = "off" | "starting" | "live" | "unavailable";

/** Rear camera preview via getUserMedia; "unavailable" when there is no camera or no permission. */
function useCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("off");

  useEffect(() => {
    if (!enabled) return;
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!media?.getUserMedia) {
      setState("unavailable");
      return;
    }
    let cancelled = false;
    setState("starting");
    media
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        setState("live");
      })
      .catch(() => {
        if (!cancelled) setState("unavailable");
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setState("off");
    };
  }, [enabled]);

  /** Current frame as a JPEG blob. */
  const capture = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9));
  }, []);

  return { videoRef, state, capture };
}

/**
 * New voucher (Figma "Laptop · 07 Bony · Zdjęcie bonu"). Laptops: a dialog over the library with
 * the camera / photo on the left and the form on the right. Phones: full screen, photo first,
 * then the form. The photo is read on the device - the barcode becomes the code, the printed
 * text gives the amount, the deadline and the shop (see lib/readVoucherPhoto) - and is thrown
 * away as soon as the code is in: the electronic barcode is all the till needs.
 */
export default function NewVoucherScreen() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const [staged] = useState(peekStagedPhoto);
  const [photo, setPhoto] = useState<string | null>(null);
  const [hasShot, setHasShot] = useState(false);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<PhotoReading | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [step, setStep] = useState<"capture" | "form">(staged ? "form" : "capture");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const close = useCallback(() => navigate("/bony"), [navigate]);

  const readPhoto = useCallback(async (file: Blob, known?: LiveHit) => {
    setReading(true);
    setHasShot(true);
    setStep("form");
    // The preview is kept only while the photo is still useful, i.e. until the code is read.
    const preview = known ? null : await compressPhoto(file).catch(() => null);
    setPhoto(preview);
    try {
      const found = await readVoucherPhoto(file, {
        known: known ? { code: known.code, symbology: known.symbology } : null,
      });
      setResult(found);
      const next = {
        chain: found.chain ?? "",
        amount: found.amount != null ? formatAmount(found.amount) : "",
        code: found.code ?? "",
        validUntil: found.validUntil ?? "",
      };
      setDraft((d) => ({
        chain: d.chain || next.chain,
        amount: d.amount || next.amount,
        code: d.code || next.code,
        validUntil: d.validUntil || next.validUntil,
      }));
      // With the code in hand the photo adds nothing but megabytes in local storage.
      if (found.code) setPhoto(null);
      return next;
    } finally {
      setReading(false);
    }
  }, []);

  const takePhoto = useCallback(
    async (file: Blob | null | undefined) => {
      if (file) await readPhoto(file);
    },
    [readPhoto],
  );

  useEffect(() => {
    if (!staged) return;
    clearStagedPhoto();
    void takePhoto(staged);
  }, [staged, takePhoto]);

  /** Stores the voucher and shows it; shared by the form and the automatic save after a scan. */
  const save = useCallback(
    (fields: { chain: string; amount: number; code: string; validUntil: string | null }) => {
      const v = addVoucher({ ...fields, photo: null });
      setSaved(true);
      const reduce =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(() => navigate(`/bony/${v.id}`, { replace: true }), reduce ? 0 : 420);
    },
    [navigate],
  );

  const cameraWanted = !hasShot && (desktop || step === "capture");
  const camera = useCamera(cameraWanted);

  // No shutter needed: the stream is scanned continuously, and the frame that held the code is
  // the one the amount and the deadline are read from. A bon that gives up everything is saved
  // straight away — the till code is on screen one tap sooner.
  useEffect(() => {
    if (!cameraWanted || camera.state !== "live" || hasShot) return;
    return startLiveScan(
      () => camera.videoRef.current,
      (hit) => {
        void (async () => {
          const found = await readPhoto(hit.frame, hit);
          const scanned = parseAmount(found.amount);
          if (found.code && found.chain && scanned != null) {
            save({
              chain: found.chain,
              amount: scanned,
              code: found.code,
              validUntil: found.validUntil || null,
            });
          }
        })();
      },
    );
  }, [cameraWanted, camera.state, camera.videoRef, hasShot, readPhoto, save]);

  const amount = parseAmount(draft.amount);
  const summary = draft.chain && amount != null ? `Bon: ${draft.chain} · ${formatAmount(amount)}` : null;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (saved) return;
    if (!draft.chain) return setError("Wybierz sieć, w której wydano bon.");
    if (amount == null) return setError("Wpisz kwotę bonu, np. 12,50.");
    if (!draft.code.trim()) return setError("Wpisz kod z bonu (numer pod kodem kreskowym).");
    try {
      save({
        chain: draft.chain,
        amount,
        code: draft.code.trim(),
        validUntil: draft.validUntil || null,
      });
    } catch {
      setError("Brak miejsca na urządzeniu. Usuń stare bony i spróbuj ponownie.");
    }
  };

  const retake = () => {
    setPhoto(null);
    setHasShot(false);
    setResult(null);
    setStep("capture");
  };

  const pane = (
    <CapturePane
      camera={camera}
      photo={photo}
      reading={reading}
      hasShot={hasShot}
      summary={summary}
      desktop={desktop}
      onFile={(f) => void takePhoto(f)}
      onShoot={async () => takePhoto(await camera.capture())}
      onRetake={retake}
      onSkip={desktop ? undefined : () => setStep("form")}
    />
  );

  const form = (
    <VoucherForm
      draft={draft}
      result={result}
      error={error}
      onChange={(patch) => {
        setDraft((d) => ({ ...d, ...patch }));
        // Once the user edits the code by hand, stop claiming it came off the photo.
        if (patch.code !== undefined) setResult((r) => (r ? { ...r, code: null } : r));
        setError(null);
      }}
      onSubmit={submit}
    />
  );

  if (desktop) {
    return (
      <>
        <VouchersScreen />
        <ModalShell onClose={close}>
          {(titleId) => (
            <div className="nv-modal">
              <div className="nv-modal__pane">{pane}</div>
              <div className="nv-modal__form">
                <FormHeader titleId={titleId} onClose={close} />
                {form}
              </div>
              {saved ? <SavedOverlay /> : null}
            </div>
          )}
        </ModalShell>
      </>
    );
  }

  const titleId = "nv-title";
  return (
    <main className={step === "capture" ? "nv-page nv-page--capture" : "nv-page"} aria-labelledby={titleId}>
      {step === "capture" ? (
        <>
          <div className="nv-page__bar nv-page__bar--dark">
            <h1 id={titleId} className="nv-page__title">
              Nowy bon
            </h1>
            <button type="button" className="nv-close nv-close--dark" aria-label="Zamknij" onClick={close}>
              <Icon name="close" size={20} />
            </button>
          </div>
          {pane}
        </>
      ) : (
        <>
          <div className="nv-page__bar">
            <button type="button" className="nv-close" aria-label="Wróć do zdjęcia" onClick={retake}>
              <Icon name="chevronLeft" size={20} />
            </button>
            <button type="button" className="nv-close" aria-label="Zamknij" onClick={close}>
              <Icon name="close" size={20} />
            </button>
          </div>
          {photo || reading ? (
            <div className="nv-page__photo">
              {photo ? (
                <img src={photo} alt="Zdjęcie bonu" />
              ) : (
                <span className="nv-reading">Wczytuję zdjęcie…</span>
              )}
              {summary ? <SummaryChip text={summary} /> : null}
            </div>
          ) : null}
          <h1 id={titleId} className="nv-form__title">
            Nowy bon
          </h1>
          {form}
        </>
      )}
      {saved ? <SavedOverlay /> : null}
    </main>
  );
}

function SavedOverlay() {
  return (
    <div className="nv-saved" role="status">
      <span className="nv-saved__icon" aria-hidden="true">
        <Icon name="check" size={36} strokeWidth={3} />
      </span>
      Zapisano w bibliotece
    </div>
  );
}

function SummaryChip({ text }: { text: string }) {
  return (
    <span className="nv-chip" role="status">
      <Icon name="check" size={18} />
      {text}
    </span>
  );
}

function FormHeader({ titleId, onClose }: { titleId: string; onClose: () => void }) {
  return (
    <div className="nv-form__head">
      <h2 id={titleId} className="nv-form__title">
        Nowy bon
      </h2>
      <button type="button" className="nv-close" aria-label="Zamknij" onClick={onClose}>
        <Icon name="close" size={20} />
      </button>
    </div>
  );
}

/** Dark camera pane: live preview, the captured / uploaded photo, or upload fallbacks. */
function CapturePane({
  camera,
  photo,
  reading,
  hasShot,
  summary,
  desktop,
  onFile,
  onShoot,
  onRetake,
  onSkip,
}: {
  camera: ReturnType<typeof useCamera>;
  photo: string | null;
  reading: boolean;
  hasShot: boolean;
  summary: string | null;
  desktop: boolean;
  onFile: (f: File | undefined) => void;
  onShoot: () => void;
  onRetake: () => void;
  onSkip?: () => void;
}) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const shootRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const live = camera.state === "live" && !hasShot;

  return (
    <div
      className={dragging ? "nv-pane is-dragging" : "nv-pane"}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onFile(e.dataTransfer.files[0]);
      }}
    >
      <p className="nv-pane__hint">
        {hasShot
          ? "Zdjęcie bonu"
          : dragging
            ? "Upuść zdjęcie bonu"
            : live
              ? "Trzymaj bon w ramce — odczytamy go sami"
              : "Umieść cały bon w ramce"}
      </p>
      <div className={!hasShot && !photo ? "nv-frame is-waiting" : "nv-frame"}>
        <span className="nv-frame__corner nv-frame__corner--tl" />
        <span className="nv-frame__corner nv-frame__corner--tr" />
        <span className="nv-frame__corner nv-frame__corner--br" />
        <span className="nv-frame__corner nv-frame__corner--bl" />
        <video
          ref={camera.videoRef}
          className="nv-frame__video"
          hidden={!live}
          muted
          playsInline
          aria-label="Podgląd z kamery"
        />
        {photo ? <img className="nv-frame__photo" src={photo} alt="Zdjęcie bonu" /> : null}
        {!live && !photo ? (
          <div className="nv-frame__empty">
            {reading ? (
              <span>Wczytuję zdjęcie…</span>
            ) : camera.state === "starting" ? (
              <span>Uruchamiam kamerę…</span>
            ) : hasShot ? (
              <span>Nie udało się wczytać zdjęcia.</span>
            ) : (
              <>
                <Icon name="camera" size={36} />
                <span>
                  {camera.state === "unavailable"
                    ? desktop
                      ? "Nie mamy dostępu do kamery. Wgraj zdjęcie bonu albo przeciągnij je tutaj."
                      : "Skanujemy z podglądu; możesz też zrobić zdjęcie albo wybrać je z galerii."
                    : "Kamera jest wyłączona."}
                </span>
              </>
            )}
          </div>
        ) : null}
      </div>

      {summary && desktop ? <SummaryChip text={summary} /> : null}

      <div className="nv-pane__actions">
        {live ? (
          <button type="button" className="bony-btn bony-btn--lime" onClick={onShoot}>
            <Icon name="camera" size={20} />
            Zrób zdjęcie
          </button>
        ) : null}
        {hasShot ? (
          <button type="button" className="bony-btn bony-btn--glass" onClick={onRetake}>
            <Icon name="refresh" size={20} />
            Zrób ponownie
          </button>
        ) : (
          <>
            {!desktop && !live ? (
              <button
                type="button"
                className="bony-btn bony-btn--lime"
                onClick={() => shootRef.current?.click()}
              >
                <Icon name="camera" size={20} />
                Zrób zdjęcie
              </button>
            ) : null}
            <button
              type="button"
              className="bony-btn bony-btn--glass"
              onClick={() => uploadRef.current?.click()}
            >
              <VoucherIcon name="upload" />
              {desktop ? "Wgraj plik" : "Z galerii"}
            </button>
          </>
        )}
      </div>
      {onSkip && !hasShot ? (
        <button type="button" className="nv-pane__skip" onClick={onSkip}>
          Wpisz bon bez zdjęcia
        </button>
      ) : null}

      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="new-voucher-upload"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={shootRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** What the form says above the fields, depending on how much the photo gave up. */
function readingLead(result: PhotoReading | null): string {
  if (!result) return "Przepisz z bonu sieć, kwotę i kod.";
  const got = [result.code && "kod", result.amount != null && "kwotę", result.validUntil && "termin"]
    .filter(Boolean)
    .join(", ");
  if (!got) {
    return result.textUnavailable
      ? "Nie udało się odczytać bonu ze zdjęcia — przepisz sieć, kwotę i kod."
      : "Zdjęcie nic nie dało — przepisz sieć, kwotę i kod.";
  }
  return `Odczytaliśmy ze zdjęcia: ${got}. Sprawdź${got.includes("kod") ? "" : " i uzupełnij"} resztę.`;
}

function VoucherForm({
  draft,
  result,
  error,
  onChange,
  onSubmit,
}: {
  draft: Draft;
  result: PhotoReading | null;
  error: string | null;
  onChange: (patch: Partial<Draft>) => void;
  onSubmit: (e?: FormEvent) => void;
}) {
  const id = useId();
  return (
    <form className="nv-form" onSubmit={onSubmit} noValidate aria-describedby={`${id}-lead`}>
      <p id={`${id}-lead`} className="nv-form__lead">
        {readingLead(result)}
      </p>

      <fieldset className="nv-field">
        <legend>Sieć</legend>
        <div className="nv-field__chips">
          {CHAINS.map((c) => (
            <Chip key={c} label={c} selected={draft.chain === c} onClick={() => onChange({ chain: c })} />
          ))}
        </div>
      </fieldset>

      <label className="nv-field">
        <span>Kwota</span>
        <input
          className="nv-input"
          inputMode="decimal"
          autoComplete="off"
          placeholder="np. 12,50 zł"
          value={draft.amount}
          onChange={(e) => onChange({ amount: e.target.value })}
        />
      </label>

      <label className="nv-field">
        <span>Kod bonu</span>
        <input
          className="nv-input"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Numer pod kodem kreskowym"
          value={draft.code}
          onChange={(e) => onChange({ code: e.target.value })}
        />
      </label>

      <label className="nv-field">
        <span>Ważny do</span>
        <input
          className="nv-input"
          type="date"
          value={draft.validUntil}
          onChange={(e) => onChange({ validUntil: e.target.value })}
        />
      </label>

      {error ? (
        <p role="alert" className="nv-form__error">
          {error}
        </p>
      ) : null}

      <button type="submit" className="bony-btn bony-btn--primary bony-btn--block">
        <Icon name="check" size={20} />
        Zapisz w bibliotece
      </button>
    </form>
  );
}

/** Modal over the library: scrim, Escape / scrim click close, focus kept inside. */
function ModalShell({
  onClose,
  children,
}: {
  onClose: () => void;
  children: (titleId: string) => ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const items = [
        ...ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([hidden]), [href]"),
      ].filter((el) => !el.hidden && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="nv-scrim bm-anim-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className="nv-dialog bm-anim-pop"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {children(titleId)}
      </div>
    </div>,
    document.body,
  );
}

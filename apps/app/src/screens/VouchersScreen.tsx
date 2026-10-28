import { Button, Chip, Dialog, Icon } from "@bottlemap/ui-app";
import { useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { QrCode } from "../components/QrCode";
import { RecoveredSummary } from "../components/RecoveredSummary";
import { VoucherCard, VoucherDetail } from "../components/VoucherCard";
import { VoucherIcon } from "../components/VoucherIcons";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { plural } from "../lib/time";
import {
  activeVouchers,
  formatAmount,
  isInactive,
  libraryOrder,
  stagePhoto,
  totalAmount,
  useVouchers,
  type Voucher,
} from "../lib/vouchers";
import "./vouchers.css";

type Filter = { kind: "all" } | { kind: "used" } | { kind: "chain"; chain: string };

/** "3 aktywne · 19,00 zł" */
export function librarySummary(active: Voucher[]): string {
  const n = active.length;
  return `${n} ${plural(n, "aktywny", "aktywne", "aktywnych")} · ${formatAmount(totalAmount(active))}`;
}

function isImage(file: File | undefined | null): file is File {
  return !!file && (file.type === "" || file.type.startsWith("image/"));
}

/**
 * Bony: the on-device voucher library. Phones: banner, chain chips and the list (a voucher opens
 * on its own page). Laptops: the list with the selected voucher's till code beside it
 * (Figma "Laptop · 06 Bony · Biblioteka"); `/bony/:id` selects that voucher.
 */
export default function VouchersScreen({ selectedId }: { selectedId?: string }) {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const vouchers = useVouchers();
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [dragging, setDragging] = useState(false);

  const active = activeVouchers(vouchers);
  const ordered = libraryOrder(vouchers);
  const chains = [...new Set(ordered.map((v) => v.chain))];
  const shown = ordered.filter((v) =>
    filter.kind === "all" ? true : filter.kind === "used" ? isInactive(v) : v.chain === filter.chain,
  );
  const hasUsed = ordered.some((v) => isInactive(v));

  const selected = desktop
    ? (vouchers.find((v) => v.id === selectedId) ?? (selectedId ? null : (shown[0] ?? null)))
    : null;

  const openPhoto = (file: File | undefined | null) => {
    if (!isImage(file)) return;
    stagePhoto(file);
    navigate("/bony/nowy");
  };

  const dropProps = desktop
    ? {
        onDragOver: (e: DragEvent) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDragging(true);
        },
        onDragLeave: (e: DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        },
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setDragging(false);
          openPhoto(e.dataTransfer.files[0]);
        },
      }
    : {};

  const list = (
    <section className="bony-list" aria-labelledby="bony-list-title">
      <div className="bony-card__head">
        <h2 id="bony-list-title">Do wykorzystania</h2>
        {active.length ? <span className="bony-card__total">{formatAmount(totalAmount(active))}</span> : null}
      </div>
      {vouchers.length ? (
        <div className="bony-chips" role="group" aria-label="Filtruj bony">
          <Chip
            label="Wszystkie"
            selected={filter.kind === "all"}
            onClick={() => setFilter({ kind: "all" })}
          />
          {chains.map((c) => (
            <Chip
              key={c}
              label={c}
              selected={filter.kind === "chain" && filter.chain === c}
              onClick={() => setFilter({ kind: "chain", chain: c })}
            />
          ))}
          {hasUsed ? (
            <Chip
              label="Wykorzystane"
              selected={filter.kind === "used"}
              onClick={() => setFilter({ kind: "used" })}
            />
          ) : null}
        </div>
      ) : null}
      {vouchers.length === 0 ? (
        <p className="bony-empty">
          Nie masz jeszcze żadnych bonów. Zrób zdjęcie bonu z butelkomatu, a pokażemy jego kod przy kasie.
        </p>
      ) : shown.length === 0 ? (
        <p className="bony-empty">Brak bonów w tym filtrze.</p>
      ) : (
        <div className="bony-list__items">
          {shown.map((v, i) => (
            <VoucherCard key={v.id} voucher={v} index={i} selected={selected?.id === v.id} />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className={desktop ? "bony bony--desktop" : "bony"} {...dropProps}>
      <header className="zw-head">
        <div>
          <h1 className="zw-head__title">Bony</h1>
          <p className="zw-head__sub">Biblioteka bonów kaucyjnych · {librarySummary(active)}</p>
        </div>
      </header>

      <CaptureBanner desktop={desktop} dragging={dragging} onFile={openPhoto} />

      <RecoveredSummary compact />

      {desktop ? (
        <div className="bony-columns">
          <div className="bony-card">{list}</div>
          <div className="bony-card bony-card--panel">
            {selected ? (
              // Keyed so a new selection slides in from the right.
              <div key={selected.id} className="bony-panel bm-anim-right">
                <VoucherDetail voucher={selected} onRemoved={() => navigate("/bony", { replace: true })} />
              </div>
            ) : (
              <p className="bony-empty">
                {selectedId ? "Nie znaleziono tego bonu." : "Wybierz bon z listy, żeby pokazać jego kod."}
              </p>
            )}
          </div>
        </div>
      ) : (
        list
      )}
    </div>
  );
}

/** Indigo "Zrób zdjęcie bonu" banner: camera, phone hand-off and file upload / drop. */
function CaptureBanner({
  desktop,
  dragging,
  onFile,
}: {
  desktop: boolean;
  dragging: boolean;
  onFile: (file: File | undefined) => void;
}) {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const handoffUrl = `${window.location.origin}/bony/nowy`;

  return (
    <section
      className={dragging ? "bony-banner is-dragging" : "bony-banner"}
      aria-labelledby="bony-banner-title"
    >
      <span className="bony-banner__icon" aria-hidden="true">
        <Icon name="camera" size={desktop ? 38 : 30} />
      </span>
      <div className="bony-banner__text">
        <h2 id="bony-banner-title">{dragging ? "Upuść zdjęcie bonu" : "Zrób zdjęcie bonu"}</h2>
        <p>
          {desktop
            ? "Kamerą laptopa, z telefonu albo przeciągnij plik ze zdjęciem — zapiszemy bon razem z kodem do kasy."
            : "Zapiszemy go w bibliotece razem z kodem do kasy."}
        </p>
      </div>
      <div className="bony-banner__actions">
        <button type="button" className="bony-btn bony-btn--lime" onClick={() => navigate("/bony/nowy")}>
          <Icon name="camera" size={20} />
          {desktop ? "Użyj kamery" : "Zrób zdjęcie"}
        </button>
        {desktop ? (
          <button type="button" className="bony-btn bony-btn--glass" onClick={() => setPhoneOpen(true)}>
            <VoucherIcon name="phone" />Z telefonu
          </button>
        ) : null}
        <button type="button" className="bony-btn bony-btn--glass" onClick={() => fileRef.current?.click()}>
          <VoucherIcon name="upload" />
          Wgraj plik
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="voucher-photo-input"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <Dialog
        open={phoneOpen}
        title="Zdjęcie bonu telefonem"
        onClose={() => setPhoneOpen(false)}
        actions={
          <Button block variant="secondary" onClick={() => setPhoneOpen(false)}>
            Zamknij
          </Button>
        }
      >
        <div className="bony-handoff">
          <div className="bony-handoff__qr">
            <QrCode value={handoffUrl} label="Kod QR otwierający Zwrotkę na telefonie" />
          </div>
          <p>
            Zeskanuj kod aparatem telefonu, żeby otworzyć Zwrotkę i zrobić zdjęcie bonu. Bony są zapisywane na
            urządzeniu, którym je dodasz — ten bon będzie w bibliotece na telefonie.
          </p>
        </div>
      </Dialog>
    </section>
  );
}

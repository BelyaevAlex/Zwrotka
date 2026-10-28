import { Button, Dialog, Icon } from "@bottlemap/ui-app";
import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { chainLetter, chainTileStyle } from "../lib/chains";
import {
  formatAmount,
  groupCode,
  isInactive,
  removeVoucher,
  setVoucherUsed,
  validityLabel,
  type Voucher,
} from "../lib/vouchers";
import { Barcode } from "./Barcode";
import { VoucherIcon } from "./VoucherIcons";

/** Paper-slip thumbnail of a voucher (Figma zw/Bon "miniatura"); the photo when there is one. */
export function VoucherThumb({ photo }: { photo?: string | null }) {
  return (
    <span className="voucher-thumb" aria-hidden="true">
      {photo ? (
        <img src={photo} alt="" />
      ) : (
        <span className="voucher-thumb__paper">
          <i style={{ width: 18 }} />
          <i style={{ width: 24 }} />
          <i style={{ width: 14 }} />
          <b />
        </span>
      )}
    </span>
  );
}

/** One voucher in a list (Figma zw/Bon): Aktywny / Kończy się / Wykorzystany. Links to its code. */
export function VoucherCard({
  voucher: v,
  selected,
  index = 0,
}: {
  voucher: Voucher;
  selected?: boolean;
  /** Position in the list, for the staggered entrance. */
  index?: number;
}) {
  const validity = validityLabel(v);
  const inactive = isInactive(v);
  const cls = [
    "voucher-card",
    "bm-anim-up",
    inactive && "voucher-card--inactive",
    selected && "voucher-card--selected",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Link
      to={`/bony/${v.id}`}
      className={cls}
      style={{ "--bm-i": index } as CSSProperties}
      aria-current={selected ? "true" : undefined}
      aria-label={`${v.chain}, ${formatAmount(v.amount)}, ${validity.text}`}
    >
      <VoucherThumb photo={v.photo} />
      <span className="voucher-card__body">
        <span className="voucher-card__chain">{v.chain}</span>
        <span className="voucher-card__amount">{formatAmount(v.amount)}</span>
        <span
          className={validity.urgent && !inactive ? "voucher-card__valid is-urgent" : "voucher-card__valid"}
        >
          {validity.text}
        </span>
      </span>
      {inactive ? (
        <span className="voucher-card__badge">
          <Icon name="check" size={16} />
          {v.usedAt ? "Użyty" : "Po terminie"}
        </span>
      ) : (
        <span className="voucher-card__cta">
          <Icon name="qr" size={16} />
          Pokaż kod
        </span>
      )}
    </Link>
  );
}

/**
 * The till view of one voucher (Figma "kod do kasy"): chain, amount, validity, QR code and
 * digits, print / delete, and marking it used. `onRemoved` / `onUsed` let the caller navigate.
 */
export function VoucherDetail({
  voucher,
  onRemoved,
  onUsed,
  headingLevel = 2,
}: {
  voucher: Voucher;
  onRemoved: () => void;
  onUsed?: () => void;
  headingLevel?: 1 | 2;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const validity = validityLabel(voucher);
  const inactive = isInactive(voucher);
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const amount = formatAmount(voucher.amount);

  return (
    <section className="voucher-detail" aria-label={`Bon ${voucher.chain}`}>
      <div className="voucher-detail__head">
        <span className="voucher-detail__chain">
          <span className="voucher-detail__letter" aria-hidden="true" style={chainTileStyle(voucher.chain)}>
            {chainLetter(voucher.chain)}
          </span>
          {voucher.chain} · bon do kasy
        </span>
        <span className="voucher-detail__tools">
          <button
            type="button"
            className="voucher-detail__tool"
            aria-label="Drukuj bon"
            title="Drukuj bon"
            onClick={() => window.print()}
          >
            <VoucherIcon name="print" />
          </button>
          <button
            type="button"
            className="voucher-detail__tool"
            aria-label="Usuń bon"
            title="Usuń bon"
            onClick={() => setConfirmDelete(true)}
          >
            <Icon name="trash" size={20} />
          </button>
        </span>
      </div>

      <div className="voucher-detail__amount">
        <Heading>{amount}</Heading>
        <span
          className={
            inactive
              ? "voucher-detail__valid"
              : validity.urgent
                ? "voucher-detail__valid is-urgent"
                : "voucher-detail__valid is-ok"
          }
        >
          {validity.text}
        </span>
      </div>

      <div className={inactive ? "voucher-detail__code-img is-inactive" : "voucher-detail__code-img"}>
        <Barcode
          value={voucher.code}
          symbology={voucher.symbology}
          label={`Kod kreskowy bonu ${voucher.chain} na ${amount}`}
        />
      </div>
      <p className="voucher-detail__code" aria-label={`Kod bonu ${voucher.code}`}>
        {groupCode(voucher.code)}
      </p>
      <p className="voucher-detail__hint">
        {inactive
          ? "Ten bon nie jest już aktywny."
          : "Pokaż kod przy kasie z telefonu albo wydrukuj go jednym kliknięciem."}
      </p>

      {voucher.photo ? (
        <button type="button" className="voucher-detail__photo" onClick={() => setPhotoOpen(true)}>
          <img src={voucher.photo} alt="" />
          <span>Zobacz zdjęcie bonu</span>
          <Icon name="chevronRight" size={18} />
        </button>
      ) : null}

      <div className="voucher-detail__spacer" />
      {voucher.usedAt ? (
        <Button block variant="secondary" onClick={() => setVoucherUsed(voucher.id, false)}>
          Przywróć jako aktywny
        </Button>
      ) : (
        <Button
          block
          icon="check"
          onClick={() => {
            setVoucherUsed(voucher.id, true);
            onUsed?.();
          }}
        >
          Oznacz jako wykorzystany
        </Button>
      )}

      <Dialog
        open={confirmDelete}
        title="Usunąć bon?"
        onClose={() => setConfirmDelete(false)}
        actions={
          <>
            <Button
              block
              onClick={() => {
                setConfirmDelete(false);
                removeVoucher(voucher.id);
                onRemoved();
              }}
            >
              Usuń
            </Button>
            <Button block variant="secondary" onClick={() => setConfirmDelete(false)}>
              Anuluj
            </Button>
          </>
        }
      >
        Bon {voucher.chain} na {amount} zniknie z biblioteki na tym urządzeniu.
      </Dialog>

      <Dialog
        open={photoOpen && !!voucher.photo}
        title="Zdjęcie bonu"
        onClose={() => setPhotoOpen(false)}
        actions={
          <Button block variant="secondary" onClick={() => setPhotoOpen(false)}>
            Zamknij
          </Button>
        }
      >
        <img src={voucher.photo ?? undefined} alt="Zdjęcie bonu" className="voucher-detail__photo-full" />
      </Dialog>
    </section>
  );
}

import { IconButton } from "@bottlemap/ui-app";
import { useNavigate, useParams } from "react-router-dom";
import { Empty } from "../components/States";
import { VoucherDetail } from "../components/VoucherCard";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { useVoucher } from "../lib/vouchers";
import VouchersScreen from "./VouchersScreen";
import "./vouchers.css";

/**
 * One voucher. Laptops show it selected in the library's two-column view; phones get a page
 * with the QR code for the till, its photo and the used / delete actions.
 */
export default function VoucherScreen() {
  const { id } = useParams();
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const voucher = useVoucher(id);

  if (desktop) return <VouchersScreen selectedId={id} />;

  const back = () => navigate("/bony");

  return (
    <main className="voucher-page">
      <div className="voucher-page__bar">
        <IconButton icon="chevronLeft" label="Wstecz" flat size={40} onClick={back} />
        <span>Bony</span>
      </div>
      {voucher ? (
        <VoucherDetail voucher={voucher} headingLevel={1} onRemoved={back} onUsed={back} />
      ) : (
        <Empty message="Nie znaleziono tego bonu." />
      )}
    </main>
  );
}

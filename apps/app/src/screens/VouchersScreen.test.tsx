import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route, Routes, useLocation } from "react-router-dom";
import { barcodePath } from "../components/Barcode";
import { renderScreen } from "../test/render";
import {
  addVoucher,
  CHAINS,
  clearStagedPhoto,
  formatAmount,
  groupCode,
  libraryOrder,
  parseAmount,
  recentVouchers,
  setVoucherUsed,
  useVouchers,
  validityLabel,
  type Voucher,
} from "../lib/vouchers";
import NewVoucherScreen from "./NewVoucherScreen";
import VoucherScreen from "./VoucherScreen";
import VouchersScreen, { librarySummary } from "./VouchersScreen";
import { wasteKg } from "../components/RecoveredSummary";

const base: Voucher = {
  id: "v1",
  chain: "Lidl",
  amount: 12.5,
  code: "2900012345678",
  validUntil: null,
  photo: null,
  createdAt: "2026-10-01T10:00:00Z",
  usedAt: null,
};

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");

/** Desktop layout on/off for useIsDesktop (matchMedia "(min-width: 1024px)"). */
function setDesktop(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: on && query.includes("min-width: 1024px"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

beforeEach(() => {
  localStorage.clear();
  clearStagedPhoto();
  setDesktop(false);
});
afterEach(() => vi.useRealTimers());

describe("vouchers lib", () => {
  it("labels validity", () => {
    const now = new Date(2026, 9, 28);
    expect(validityLabel({ ...base, validUntil: "2026-10-30" }, now)).toEqual({
      text: "ważny jeszcze 2 dni",
      urgent: true,
    });
    expect(validityLabel({ ...base, validUntil: "2026-11-15" }, now).text).toBe("ważny do 15.11");
    expect(validityLabel({ ...base, validUntil: "2026-10-27" }, now).text).toBe("przeterminowany");
  });

  it("parses and formats amounts", () => {
    expect(parseAmount("12,50")).toBe(12.5);
    expect(parseAmount("4 zł")).toBe(4);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(formatAmount(4)).toBe("4,00 zł");
    expect(nbsp(formatAmount(1234.5))).toBe("1 234,50 zł");
  });

  it("groups the code digits for reading", () => {
    expect(groupCode("2900077788899")).toBe("2900 0777 8889 9");
    expect(groupCode("AB-12")).toBe("AB-12");
  });

  it("offers the map's store chains plus Inna", () => {
    expect(CHAINS).toContain("Stokrotka");
    expect(CHAINS[CHAINS.length - 1]).toBe("Inna");
  });

  it("orders the library: active by expiry, then used", () => {
    const now = new Date(2026, 9, 28);
    const used = { ...base, id: "u", usedAt: "2026-10-20T10:00:00Z" };
    const soon = { ...base, id: "s", validUntil: "2026-10-30" };
    const later = { ...base, id: "l", validUntil: "2026-11-30" };
    expect(libraryOrder([used, later, soon], now).map((v) => v.id)).toEqual(["s", "l", "u"]);
    expect(recentVouchers([soon, { ...later, createdAt: "2026-10-05T00:00:00Z" }]).map((v) => v.id)).toEqual([
      "l",
      "s",
    ]);
  });

  it("summarises the library", () => {
    expect(nbsp(librarySummary([base, { ...base, id: "b", amount: 6.5 }]))).toBe("2 aktywne · 19,00 zł");
    expect(wasteKg(373)).toBe(41);
  });

  it("encodes the till code as a barcode, not a QR", () => {
    // A shop scanner reads 1D codes; an even run of digits is an ITF symbol.
    expect(barcodePath("29000123456789")!.symbology).toBe("ITF");
    expect(barcodePath("2900012345678")!.symbology).toBe("CODE128");
    expect(barcodePath("2900012345678")!.d.length).toBeGreaterThan(0);
    // A published EAN-13 keeps its own symbology so a till that filters on it still matches.
    expect(barcodePath("4006381333931", "EAN13")!.symbology).toBe("EAN13");
    expect(barcodePath("bon żabka", "QR")).toBeNull();
  });
});

describe("VouchersScreen (phone)", () => {
  it("shows the empty library and the photo banner", () => {
    renderScreen(<VouchersScreen />, { path: "/bony", pattern: "/bony" });
    expect(screen.getByRole("heading", { name: "Bony", level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Zrób zdjęcie bonu" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zrób zdjęcie" })).toBeTruthy();
    expect(screen.getByText(/Nie masz jeszcze żadnych bonów/)).toBeTruthy();
  });

  it("carries the recovered-this-year summary that used to live on the Portfel screen", () => {
    // The Portfel section is gone, so this block is the only place the yearly total is shown.
    renderScreen(<VouchersScreen />, { path: "/bony", pattern: "/bony" });
    const summary = screen.getByRole("region", {
      name: `Odzyskane w ${new Date().getFullYear()}`,
    });
    expect(summary.className).toContain("wallet-hero--compact");
    expect(within(summary).getByText("mniej śmieci")).toBeTruthy();
    expect(within(summary).getByText("pkt")).toBeTruthy();
  });

  it("lists saved vouchers with a link to their code and filters by chain", () => {
    const k = addVoucher({ chain: "Kaufland", amount: 4, code: "123", validUntil: null, photo: null });
    const l = addVoucher({ chain: "Lidl", amount: 2.5, code: "456", validUntil: null, photo: null });
    setVoucherUsed(l.id, true);
    renderScreen(<VouchersScreen />, { path: "/bony", pattern: "/bony" });
    const row = screen.getByRole("link", { name: /Kaufland, 4,00 zł/ });
    expect(row.getAttribute("href")).toBe(`/bony/${k.id}`);
    expect(screen.getByText(/1 aktywny · 4,00 zł/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Wykorzystane" }));
    expect(screen.queryByRole("link", { name: /Kaufland/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Lidl, 2,50 zł, wykorzystany/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Kaufland" }));
    expect(screen.getByRole("link", { name: /Kaufland/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Lidl/ })).toBeNull();
  });

  it("hands an uploaded photo to the new voucher screen", () => {
    renderScreen(
      <>
        <Routes>
          <Route path="/bony" element={<VouchersScreen />} />
          <Route path="/bony/nowy" element={<p>nowy</p>} />
        </Routes>
        <Where />
      </>,
      { path: "/bony", pattern: "*" },
    );
    fireEvent.change(screen.getByTestId("voucher-photo-input"), {
      target: { files: [new File(["x"], "bon.jpg", { type: "image/jpeg" })] },
    });
    expect(screen.getByTestId("where").textContent).toBe("/bony/nowy");
  });
});

describe("VouchersScreen (laptop)", () => {
  it("shows the selected voucher's till code beside the list", () => {
    setDesktop(true);
    addVoucher({ chain: "Kaufland", amount: 4, code: "111", validUntil: null, photo: null });
    const lidl = addVoucher({
      chain: "Lidl",
      amount: 12.5,
      code: "2900077788899",
      validUntil: null,
      photo: null,
    });
    renderScreen(<VoucherScreen />, { path: `/bony/${lidl.id}`, pattern: "/bony/:id" });
    const panel = screen.getByRole("region", { name: "Bon Lidl" });
    expect(within(panel).getByText("Lidl · bon do kasy")).toBeTruthy();
    expect(within(panel).getByRole("img", { name: "Kod kreskowy bonu Lidl na 12,50 zł" })).toBeTruthy();
    expect(within(panel).getByText("2900 0777 8889 9")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Lidl, 12,50 zł/ }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "Z telefonu" })).toBeTruthy();
  });
});

describe("VoucherScreen (phone)", () => {
  it("shows the barcode for the till, the voucher number and marks it used", () => {
    const v = addVoucher({
      chain: "Lidl",
      amount: 12.5,
      code: "2900012345678",
      validUntil: null,
      photo: null,
    });
    let saved: Voucher[] = [];
    function Probe() {
      saved = useVouchers();
      return null;
    }
    renderScreen(
      <>
        <VoucherScreen />
        <Probe />
      </>,
      { path: `/bony/${v.id}`, pattern: "/bony/:id" },
    );
    expect(screen.getByRole("img", { name: "Kod kreskowy bonu Lidl na 12,50 zł" })).toBeTruthy();
    expect(screen.getByText("2900 0123 4567 8")).toBeTruthy();
    expect(saved).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Oznacz jako wykorzystany" }));
    expect(JSON.parse(localStorage.getItem("bm.vouchers")!)[0].usedAt).toBeTruthy();
  });

  it("asks before deleting", () => {
    const v = addVoucher({ chain: "Dino", amount: 6, code: "1", validUntil: null, photo: null });
    renderScreen(<VoucherScreen />, { path: `/bony/${v.id}`, pattern: "/bony/:id" });
    fireEvent.click(screen.getByRole("button", { name: "Usuń bon" }));
    expect(screen.getByRole("dialog", { name: "Usunąć bon?" })).toBeTruthy();
  });
});

describe("NewVoucherScreen", () => {
  function renderNew() {
    let saved: Voucher[] = [];
    function Probe() {
      saved = useVouchers();
      return null;
    }
    renderScreen(
      <>
        <Routes>
          <Route path="/bony/nowy" element={<NewVoucherScreen />} />
          <Route path="/bony/:id" element={<p>bon</p>} />
          <Route path="/bony" element={<p>biblioteka</p>} />
        </Routes>
        <Probe />
        <Where />
      </>,
      { path: "/bony/nowy", pattern: "*" },
    );
    return () => saved;
  }

  it("phone: falls back to upload without a camera, then saves what the user typed", async () => {
    const saved = renderNew();
    expect(screen.getByText(/Zrób zdjęcie aparatem albo wybierz je z galerii/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Wpisz bon bez zdjęcia" }));

    // Nothing is prefilled: there is no OCR.
    expect((screen.getByLabelText("Kwota") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz w bibliotece" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Wybierz sieć/);

    fireEvent.click(screen.getByRole("button", { name: "Biedronka" }));
    fireEvent.change(screen.getByLabelText("Kwota"), { target: { value: "2,50" } });
    fireEvent.change(screen.getByLabelText("Kod bonu"), { target: { value: "998877" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz w bibliotece" }));

    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({ chain: "Biedronka", amount: 2.5, code: "998877", validUntil: null });
    expect(screen.getByText("Zapisano w bibliotece")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/bony/${saved()[0]!.id}`));
  });

  it("laptop: opens as a dialog over the library and closes with Escape", async () => {
    setDesktop(true);
    renderNew();
    const dialog = screen.getByRole("dialog", { name: "Nowy bon" });
    expect(within(dialog).getByText(/Umieść cały bon w ramce/)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Wgraj plik" })).toBeTruthy();
    expect(within(dialog).queryByRole("status")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Lidl" }));
    fireEvent.change(within(dialog).getByLabelText("Kwota"), { target: { value: "12,5" } });
    expect(within(dialog).getByRole("status").textContent).toBe("Bon: Lidl · 12,50 zł");
    expect(screen.getByRole("heading", { name: "Bony", level: 1 })).toBeTruthy();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(screen.getByTestId("where").textContent).toBe("/bony");
  });
});

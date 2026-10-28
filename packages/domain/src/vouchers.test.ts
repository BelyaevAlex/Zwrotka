import { describe, expect, it } from "vitest";
import { warsawEndOfDay } from "./time";
import {
  VOUCHER,
  daysUntilExpiry,
  deriveVoucher,
  expiryFromDate,
  isExpiringSoon,
  normaliseVoucherCode,
  parseGs1Code,
  parseVoucherDate,
  parseVoucherText,
  parseWithLayouts,
  voucherNumberFromText,
  voucherStatus,
  type VoucherLayout,
} from "./vouchers";

const NOW = new Date("2026-10-28T10:00:00Z");
const GS = "\u001d";

describe("normaliseVoucherCode", () => {
  it("removes the grouping a scanner adds to numeric codes", () => {
    expect(normaliseVoucherCode(" 1234 5678-9012 ")).toBe("123456789012");
    expect(normaliseVoucherCode("BON-123")).toBe("BON-123");
    expect(normaliseVoucherCode(`]C1390012${GS}17261231`)).toBe(`]C1390012${GS}17261231`);
  });
});

describe("parseVoucherDate", () => {
  it("reads fixed layouts as the end of the local day", () => {
    expect(parseVoucherDate("261231", "YYMMDD")).toEqual(warsawEndOfDay(2026, 12, 31));
    expect(parseVoucherDate("31122026", "DDMMYYYY")).toEqual(warsawEndOfDay(2026, 12, 31));
    expect(parseVoucherDate("20261231", "YYYYMMDD")).toEqual(warsawEndOfDay(2026, 12, 31));
    // A bon valid "to 31.12" still works on the 31st in the evening.
    expect(parseVoucherDate("261231", "YYMMDD")!.toISOString()).toBe("2026-12-31T22:59:59.999Z");
    // Summer time: the same wall clock is one hour earlier in UTC.
    expect(parseVoucherDate("260715", "YYMMDD")!.toISOString()).toBe("2026-07-15T21:59:59.999Z");
  });

  it("rejects digits that are not a date", () => {
    expect(parseVoucherDate("261331", "YYMMDD")).toBeNull();
    expect(parseVoucherDate("260230", "YYMMDD")).toBeNull();
    expect(parseVoucherDate("2612", "YYMMDD")).toBeNull();
    expect(parseVoucherDate("26123a", "YYMMDD")).toBeNull();
  });

  it("reads day 00 as the last day of the month (GS1)", () => {
    expect(parseVoucherDate("260200", "YYMMDD")).toEqual(warsawEndOfDay(2026, 2, 28));
  });
});

describe("parseGs1Code", () => {
  it("reads amount, expiry and serial from an element string", () => {
    const facts = parseGs1Code(`]C139021250${GS}17261231${GS}21BON7781`)!;
    expect(facts.amountGrosze).toBe(1250);
    expect(facts.expiresAt).toEqual(warsawEndOfDay(2026, 12, 31));
    expect(facts.serial).toBe("BON7781");
  });

  it("applies the decimal place of the amount AI and the currency of 391n", () => {
    // 3902: two decimals, so 1250 is 12,50 zł.
    expect(parseGs1Code("]C139021250")!.amountGrosze).toBe(1250);
    expect(parseGs1Code("]C13902125")!.amountGrosze).toBe(125);
    // 3901: one decimal, so 125 is 12,50 zł.
    expect(parseGs1Code("]C13901125")!.amountGrosze).toBe(1250);
    // 3912: currency 985 (PLN) first, then the amount.
    expect(parseGs1Code("]C139129851250")!.amountGrosze).toBe(1250);
    // A foreign currency is not a Polish deposit refund.
    expect(parseGs1Code("]C139129781250")!.amountGrosze).toBeUndefined();
  });

  it("reads the bracketed human-readable form", () => {
    const facts = parseGs1Code("(3902)1250(17)261231")!;
    expect(facts.amountGrosze).toBe(1250);
    expect(facts.expiresAt).toEqual(warsawEndOfDay(2026, 12, 31));
  });

  it("does not treat a bare run of digits as GS1", () => {
    // Without a marker, "17..." could be any voucher number; guessing would invent an expiry.
    expect(parseGs1Code("1726123100001250")).toBeNull();
    expect(parseGs1Code("9900123456")).toBeNull();
  });
});

describe("parseWithLayouts", () => {
  const layout: VoucherLayout = {
    id: "demo-18",
    issuer: "DEMO",
    symbology: "ITF",
    length: 18,
    prefix: "77",
    amount: { at: 2, len: 6 },
    issuedOn: { at: 8, len: 6, format: "YYMMDD" },
    serial: { at: 14, len: 4 },
    validityDays: 90,
    checksum: "none",
  };
  // 77 | 001250 | 261020 | 7781
  const code = "770012502610207781";

  it("extracts the declared fields and derives the expiry from the validity window", () => {
    const facts = parseWithLayouts(code, "ITF", [layout], NOW)!;
    expect(facts).toMatchObject({ parsedBy: "demo-18", issuer: "DEMO", amountGrosze: 1250, serial: "7781" });
    expect(facts.issuedAt).toEqual(warsawEndOfDay(2026, 10, 20));
    expect(daysUntilExpiry(facts.expiresAt!, NOW)).toBe(82);
  });

  it("does not apply a layout whose structure does not fit", () => {
    expect(parseWithLayouts(code, "CODE128", [layout], NOW)).toBeNull();
    expect(parseWithLayouts(code.slice(1), "ITF", [layout], NOW)).toBeNull();
    expect(parseWithLayouts(`66${code.slice(2)}`, "ITF", [layout], NOW)).toBeNull();
  });

  it("does not apply a layout whose values are implausible", () => {
    // Amount field reads 999999 grosze (9 999,99 zł) — a deposit refund is never that.
    expect(parseWithLayouts("779999992610207781", "ITF", [layout], NOW)).toBeNull();
    // Issue date 20.10.2024 is far older than a bon can be.
    expect(parseWithLayouts("770012502410207781", "ITF", [layout], NOW)).toBeNull();
    // Issue date 20.10.2027 is in the future.
    expect(parseWithLayouts("770012502710207781", "ITF", [layout], NOW)).toBeNull();
  });

  it("verifies a declared check digit", () => {
    const withChecksum: VoucherLayout = { ...layout, checksum: "mod10", serial: { at: 14, len: 3 } };
    // Last digit 1 is not the GTIN check digit of the first 17.
    expect(parseWithLayouts(code, "ITF", [withChecksum], NOW)).toBeNull();
    expect(parseWithLayouts("770012502610207789", "ITF", [withChecksum], NOW)).toMatchObject({
      parsedBy: "demo-18",
    });
  });
});

describe("parseVoucherText", () => {
  it("reads the Polish expiry wording", () => {
    for (const text of [
      "Bon ważny do 31.12.2026",
      "ważny do: 31-12-2026",
      "Termin ważności 31/12/26",
      "WAŻNE DO DNIA 31.12.2026",
    ]) {
      expect(parseVoucherText(text, NOW).expiresAt, text).toEqual(warsawEndOfDay(2026, 12, 31));
    }
    expect(parseVoucherText("ważny do 2026-12-31", NOW).expiresAt).toEqual(warsawEndOfDay(2026, 12, 31));
  });

  it("reads the value under any of the wordings a bon uses", () => {
    for (const text of [
      "KWOTA: 12,50 zl",
      "Do wyplaty 12,50",
      "DO ZAPLATY 12,50 zl",
      "Wartosc bonu 12,50 PLN",
      "Naleznosc 12,50",
      "RAZEM 12,50",
      "Kaucja zwrotna 12,50 zl",
      "Zwrot kaucji 12,50 zl",
    ]) {
      expect(parseVoucherText(text, NOW).amountGrosze, text).toBe(1250);
    }
  });

  it("survives what OCR does to a thermal receipt", () => {
    // A zero read as "O", a one as "l", a dot instead of a comma, an apostrophe as the mark.
    expect(parseVoucherText("KWOTA 12.5O zl", NOW).amountGrosze).toBe(1250);
    expect(parseVoucherText("Do wyplaty l2,50", NOW).amountGrosze).toBe(1250);
    expect(parseVoucherText("Suma 12'50 zl", NOW).amountGrosze).toBe(1250);
  });

  it("takes an amount off its own line when nothing labels it", () => {
    expect(parseVoucherText("ZWROT OPAKOWAN\n12,50\n2900077788899", NOW).amountGrosze).toBe(1250);
    // With several, the bon's own value is the largest: the rest are per-container deposits.
    expect(parseVoucherText("0,50 zl\n12,50 zl\n0,50 zl", NOW).amountGrosze).toBe(1250);
    expect(parseVoucherText("brak kwoty", NOW).amountGrosze).toBeUndefined();
  });

  it("never reads a date as the amount", () => {
    // Headers like "Bon ważny do…" used to match the bare label "bon" and turn 31.12 into 31,12 zł.
    expect(parseVoucherText("Bon wazny do 31.12.2026\nKwota 12,50 zl", NOW).amountGrosze).toBe(1250);
    expect(parseVoucherText("Zwrot opakowan\nWazny do 30.11.2026\n12,50 zl", NOW).amountGrosze).toBe(1250);
    expect(parseVoucherText("Bon wazny do 31.12.2026", NOW).amountGrosze).toBeUndefined();
  });

  it("counts returned containers", () => {
    expect(parseVoucherText("Przyjęto 25 szt.", NOW).containerCount).toBe(25);
    expect(parseVoucherText("12 butelek PET", NOW).containerCount).toBe(12);
  });

  it("falls back to the only future date when OCR mangled the label", () => {
    // "Wainy do" is what a camera often makes of "Ważny do"; the printing date stays in the past.
    const text = "ZWROT KAUCJI\nData: 26.10.2026\nWainy do 30.11.2026\nKwota 12,50 zl";
    expect(parseVoucherText(text, NOW).expiresAt).toEqual(warsawEndOfDay(2026, 11, 30));
    // Nothing in the future: no date is invented.
    expect(parseVoucherText("Data: 26.10.2026", NOW).expiresAt).toBeUndefined();
  });

  it("reads the deadline from any of the wordings a bon uses", () => {
    for (const text of [
      "Termin realizacji 31.12.2026",
      "Data waznosci: 31.12.2026",
      "Wykorzystaj do 31-12-2026",
      "Obowiazuje do 31/12/2026",
    ]) {
      expect(parseVoucherText(text, NOW).expiresAt, text).toEqual(warsawEndOfDay(2026, 12, 31));
    }
  });

  it("counts the days when the bon gives a period instead of a date", () => {
    // "Ważny 30 dni" is as common on a deposit voucher as a printed deadline.
    const at = parseVoucherText("ZWROT KAUCJI\nWazny 30 dni", NOW).expiresAt!;
    expect(daysUntilExpiry(at, NOW)).toBe(30);
    expect(parseVoucherText("Wazny przez 90 dni", NOW).expiresAt).toBeTruthy();
  });

  it("ignores dates that cannot belong to a fresh bon", () => {
    expect(parseVoucherText("ważny do 31.12.2019", NOW).expiresAt).toBeUndefined();
    expect(parseVoucherText("ważny do 31.12.2030", NOW).expiresAt).toBeUndefined();
  });
});

describe("voucherNumberFromText", () => {
  it("takes the number the receipt calls the bon's", () => {
    for (const label of [
      "Nr bonu: 2900077788899",
      "NUMER BONU 2900077788899",
      "Kod bonu 2900077788899",
      "Bon nr 2900077788899",
      "Nr kuponu: 2900077788899",
      "Kod zwrotu kaucji 2900077788899",
      "Voucher no 2900077788899",
    ]) {
      expect(voucherNumberFromText(label), label).toBe("2900077788899");
    }
    expect(voucherNumberFromText("Nr bonu 2900 0777 8889 9")).toBe("2900077788899");
  });

  it("never takes another number off the receipt", () => {
    // A real receipt is full of long numbers that are not the bon.
    const receipt = [
      "LIDL sp. z o.o.",
      "NIP 7811897358",
      "Nr kasy 4411223344",
      "Nr transakcji 9988776655",
      "Nr dokumentu 1234509876",
    ].join("\n");
    expect(voucherNumberFromText(receipt)).toBeNull();
    // The bon's own label wins even among all of them.
    expect(voucherNumberFromText(`${receipt}\nNr bonu 2900077788899`)).toBe("2900077788899");
  });

  it("accepts an unlabelled number only when it stands alone", () => {
    expect(voucherNumberFromText("ZWROT OPAKOWAN\n2900077788899\nDziekujemy")).toBe("2900077788899");
    expect(voucherNumberFromText("NIP 7811897358\n2900077788899")).toBe("2900077788899");
    // Two unexplained long numbers: which one is the bon cannot be told.
    expect(voucherNumberFromText("9988776655123\n2900077788899")).toBeNull();
    expect(voucherNumberFromText("Kwota 12,50 zl")).toBeNull();
  });
});

describe("deriveVoucher", () => {
  const base = { code: "770012502610207781", symbology: "ITF" as const, scannedAt: NOW };

  it("falls back to an estimated expiry and says so", () => {
    const facts = deriveVoucher(base);
    expect(facts).toMatchObject({ amountGrosze: null, amountSource: null, expiresAtSource: "estimated" });
    expect(daysUntilExpiry(facts.expiresAt!, NOW)).toBe(VOUCHER.defaultValidityDays);
  });

  it("prefers the barcode over the printed text, and what the user confirmed over both", () => {
    const code = `]C139021250${GS}17261231`;
    const fromCode = deriveVoucher({ ...base, code, symbology: "CODE128", text: "KWOTA 99,00 zł" });
    expect(fromCode).toMatchObject({
      amountGrosze: 1250,
      amountSource: "barcode",
      expiresAtSource: "barcode",
      parsedBy: "gs1",
    });
    const fromUser = deriveVoucher({
      ...base,
      code,
      symbology: "CODE128",
      manual: { amountGrosze: 999, expiresAt: warsawEndOfDay(2026, 11, 30) },
    });
    expect(fromUser).toMatchObject({ amountGrosze: 999, amountSource: "manual", expiresAtSource: "manual" });
    expect(fromUser.expiresAt).toEqual(warsawEndOfDay(2026, 11, 30));
  });

  it("uses the printed text when the code carries nothing", () => {
    const facts = deriveVoucher({ ...base, text: "Bon 12,50 zł ważny do 30.11.2026, 25 szt." });
    expect(facts).toMatchObject({
      amountGrosze: 1250,
      amountSource: "text",
      expiresAtSource: "text",
      containerCount: 25,
    });
  });

  it("ignores implausible values the user sent", () => {
    const facts = deriveVoucher({ ...base, manual: { amountGrosze: 0, containerCount: -3 } });
    expect(facts).toMatchObject({ amountGrosze: null, containerCount: null });
  });
});

describe("status", () => {
  const active = { expiresAt: warsawEndOfDay(2026, 11, 4), usedAt: null };

  it("derives the status from the dates, so nothing has to be swept", () => {
    expect(voucherStatus(active, NOW)).toBe("active");
    expect(voucherStatus({ ...active, usedAt: NOW }, NOW)).toBe("used");
    expect(voucherStatus({ expiresAt: warsawEndOfDay(2026, 10, 27), usedAt: null }, NOW)).toBe("expired");
    // The last day counts: a bon expiring today is still active this morning.
    expect(voucherStatus({ expiresAt: warsawEndOfDay(2026, 10, 28), usedAt: null }, NOW)).toBe("active");
    expect(voucherStatus({ expiresAt: null, usedAt: null }, NOW)).toBe("active");
  });

  it("counts calendar days to expiry", () => {
    expect(daysUntilExpiry(warsawEndOfDay(2026, 10, 28), NOW)).toBe(0);
    expect(daysUntilExpiry(warsawEndOfDay(2026, 10, 31), NOW)).toBe(3);
    expect(daysUntilExpiry(warsawEndOfDay(2026, 10, 26), NOW)).toBe(-2);
  });

  it("flags only active vouchers as expiring soon", () => {
    expect(isExpiringSoon(active, NOW)).toBe(true);
    expect(isExpiringSoon({ expiresAt: warsawEndOfDay(2026, 12, 1), usedAt: null }, NOW)).toBe(false);
    expect(isExpiringSoon({ ...active, usedAt: NOW }, NOW)).toBe(false);
    expect(isExpiringSoon({ expiresAt: warsawEndOfDay(2026, 10, 1), usedAt: null }, NOW)).toBe(false);
    expect(isExpiringSoon({ expiresAt: warsawEndOfDay(2026, 12, 1), usedAt: null }, NOW, 60)).toBe(true);
  });
});

describe("expiryFromDate", () => {
  it("accepts a local calendar date", () => {
    expect(expiryFromDate("2026-12-31")).toEqual(warsawEndOfDay(2026, 12, 31));
    expect(expiryFromDate("2026-02-30")).toBeNull();
    expect(expiryFromDate("31.12.2026")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  GENERIC_REPORT_ERROR,
  REPORT_PROBLEM_MESSAGES,
  redeemProblemMessage,
  reportProblemMessage,
} from "./problems";

describe("problem messages", () => {
  it("maps every anti-fraud code to Polish copy", () => {
    for (const code of ["TOO_FAR", "LOW_ACCURACY", "COOLDOWN", "DAILY_LIMIT", "IMPOSSIBLE_TRAVEL"] as const) {
      expect(reportProblemMessage({ code, status: 422 })).toBe(REPORT_PROBLEM_MESSAGES[code]);
    }
    expect(reportProblemMessage({ code: "TOO_FAR" })).toContain("za daleko");
  });

  it("falls back for unknown errors", () => {
    expect(reportProblemMessage({ code: "WHATEVER" })).toBe(GENERIC_REPORT_ERROR);
    expect(reportProblemMessage(new Error("network"))).toBe(GENERIC_REPORT_ERROR);
    expect(reportProblemMessage(undefined)).toBe(GENERIC_REPORT_ERROR);
    expect(redeemProblemMessage({ code: "INSUFFICIENT_POINTS" })).toContain("za mało");
  });
});

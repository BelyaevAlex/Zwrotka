/** Rejection codes returned by POST /v1/reports (anti-fraud 422, bot check, CSRF 403). */
export type ReportProblemCode =
  | "TOO_FAR"
  | "LOW_ACCURACY"
  | "COOLDOWN"
  | "DAILY_LIMIT"
  | "IMPOSSIBLE_TRAVEL"
  | "BOT_CHECK_FAILED"
  | "BOT_CHECK_UNAVAILABLE"
  | "CSRF_TOKEN_INVALID";

export const REPORT_PROBLEM_MESSAGES: Record<ReportProblemCode, string> = {
  TOO_FAR: "Jesteś za daleko od automatu. Podejdź bliżej (do 75 m) i spróbuj ponownie.",
  LOW_ACCURACY: "Lokalizacja jest zbyt niedokładna. Wyjdź na otwartą przestrzeń i spróbuj ponownie.",
  COOLDOWN: "Ten automat był już przez Ciebie zgłaszany przed chwilą. Spróbuj ponownie za kilka minut.",
  DAILY_LIMIT: "Osiągnięto dzienny limit zgłoszeń. Wróć jutro!",
  IMPOSSIBLE_TRAVEL:
    "Twoja lokalizacja zmieniła się zbyt szybko od ostatniego zgłoszenia. Spróbuj ponownie później.",
  BOT_CHECK_FAILED: "Weryfikacja zabezpieczająca nie powiodła się. Odśwież stronę i spróbuj ponownie.",
  BOT_CHECK_UNAVAILABLE: "Weryfikacja jest chwilowo niedostępna. Spróbuj ponownie za kilka sekund.",
  CSRF_TOKEN_INVALID: "Sesja wygasła. Odśwież stronę i spróbuj ponownie.",
};

export const GENERIC_REPORT_ERROR = "Nie udało się wysłać zgłoszenia. Sprawdź połączenie i spróbuj ponownie.";

function codeOf(problem: unknown): string | undefined {
  if (problem && typeof problem === "object" && "code" in problem) {
    const code = (problem as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

/** Maps an RFC 9457 problem body (or anything thrown) to a Polish message for the report screen. */
export function reportProblemMessage(problem: unknown): string {
  const code = codeOf(problem);
  if (code && code in REPORT_PROBLEM_MESSAGES) return REPORT_PROBLEM_MESSAGES[code as ReportProblemCode];
  return GENERIC_REPORT_ERROR;
}

/** Messages for reward redemption failures (409 / 422). */
export function redeemProblemMessage(problem: unknown): string {
  const code = codeOf(problem);
  if (code === "INSUFFICIENT_POINTS") return "Masz za mało punktów na tę nagrodę.";
  if (code === "OUT_OF_STOCK") return "Ta nagroda jest chwilowo niedostępna.";
  return "Nie udało się odebrać nagrody. Spróbuj ponownie.";
}

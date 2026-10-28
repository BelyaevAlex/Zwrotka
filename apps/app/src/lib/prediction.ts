import type { DisplayStatus, Prediction } from "@bottlemap/contracts";

function horizonPhrase(min: number): string {
  if (min === 60) return "w ciągu godziny";
  if (min % 60 === 0) return `w ciągu ${min / 60} godz.`;
  return `w ciągu ${min} min`;
}

/**
 * Honest prediction copy (spec refill-prediction "Honest UI"): nothing when the basis is
 * `insufficient_data` or the relevant probability is missing.
 */
export function predictionText(prediction: Prediction | undefined, status: DisplayStatus): string | null {
  if (!prediction || prediction.basis === "insufficient_data") return null;
  const when = horizonPhrase(prediction.horizonMin);
  if (status === "FULL" && prediction.pEmptied != null) {
    return `Prawdopodobnie opróżniony ${when} (${Math.round(prediction.pEmptied * 100)}%)`;
  }
  if (prediction.pAvailable != null) {
    return `Prawdopodobnie przyjmie opakowania ${when} (${Math.round(prediction.pAvailable * 100)}%)`;
  }
  return null;
}

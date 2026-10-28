/**
 * Public API tiers shown on the landing page and in the developer portal.
 * Provisional values: final limits and pricing are an open question in the design
 * (who the public API is for and what tiers it has).
 */
export const API_TIERS = [
  {
    id: "free",
    name: "Free",
    price: "0 zł",
    description: "Dla projektów hobbystycznych, badaczy i prototypów.",
    perMinute: 60,
    perDay: "10 000",
    webhooks: "1 subskrypcja",
  },
  {
    id: "partner",
    name: "Partner",
    price: "Indywidualnie",
    description: "Dla miast, operatorów i aplikacji z dużym ruchem.",
    perMinute: 600,
    perDay: "bez limitu dziennego",
    webhooks: "do 10 subskrypcji",
  },
] as const;

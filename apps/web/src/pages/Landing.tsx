import {
  Badge,
  Button,
  Card,
  FeatureList,
  FeatureRow,
  IconArrowRight,
  IconCheck,
  LimitsTable,
  PricingCard,
  SectionHeading,
  Stat,
  StatRow,
} from "@bottlemap/ui";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { CodeBlock } from "../components/CodeBlock";
import { PredictionPreview } from "../components/PredictionPreview";
import { StatusPreview } from "../components/StatusPreview";
import { API_TIERS } from "../lib/apiTiers";

const STEPS = [
  {
    title: "Wrzuć opakowanie",
    text: "Butelki PET, puszki i (w części automatów) szkło z logo systemu kaucyjnego. Nie zgniataj ich — automat musi odczytać kod.",
  },
  {
    title: "Odbierz potwierdzenie",
    text: "Automat liczy opakowania i drukuje bon albo dopisuje kaucję do aplikacji. Bon zrealizujesz przy kasie.",
  },
  {
    title: "Daj znać innym",
    text: "Jednym dotknięciem zgłoś, czy automat działa, jest pełny, zepsuty albo jest kolejka. Za potwierdzone zgłoszenia dostajesz punkty.",
  },
];

const REPORT_TYPES = [
  { label: "Działa — automat przyjmuje opakowania" },
  { label: "Pełny — trzeba poczekać na opróżnienie" },
  { label: "Awaria — automat nie działa" },
  { label: "Kolejka — kilka osób czeka" },
  { label: "Opcjonalne zdjęcie (bez metadanych EXIF)", badge: <Badge tone="new">Nowe</Badge> },
  { label: "Punkty i ranking dzielnic" },
];

const CURL = `curl https://api.bottlemap.pl/v1/stores/nearby?lat=52.2297&lng=21.0122 \\
  -H "X-Api-Key: bm_live_…"`;

export function Landing() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.({ behavior: "smooth" });
  }, [hash]);

  return (
    <>
      <section className="web-section web-hero">
        <Badge tone="soon">Wkrótce w App Store i Google Play</Badge>
        <SectionHeading
          as="h1"
          align="center"
          title="Sprawdź butelkomat, zanim wyjdziesz z domu"
          description="BottleMap pokazuje na mapie butelkomaty w sklepach Żabka i to, czy teraz działają, są pełne albo zepsute. Status łączy zgłoszenia użytkowników z danymi z automatów i zawsze mówi, jak bardzo jest pewny."
        />
        <div className="web-row">
          <Button size="lg" pill href="/#jak-dziala" rightIcon={<IconArrowRight />}>
            Jak to działa
          </Button>
          <Button size="lg" pill variant="secondary" href="/developers">
            Publiczne API
          </Button>
        </div>
        <StatRow className="web-stats">
          <Stat value="78%" label="osób trafiło na pełny automat" />
          <Stat value="69%" label="trafiło na zepsuty" />
          <Stat value="10 tys.+" label="sklepów na mapie" />
        </StatRow>
      </section>

      <section className="web-section" id="jak-dziala">
        <FeatureRow
          title="Mapa butelkomatów w okolicy"
          description="Najbliższe sklepy z czasem dojścia pieszo, filtry „działa teraz”, „puszki”, „szkło” i „otwarte 24h”. Jednym dotknięciem przekażesz trasę do swojej aplikacji z nawigacją."
          visual={
            <Card variant="glass" padding="md">
              <FeatureList
                columns={1}
                items={[
                  { label: "Działa teraz" },
                  { label: "Przyjmuje puszki" },
                  { label: "Przyjmuje szkło" },
                  { label: "Otwarte 24h" },
                ]}
              />
            </Card>
          }
        />
        <FeatureRow
          reverse
          title="Status na żywo — z procentem pewności"
          description="Każdy automat ma status, procent pewności i informację, kiedy ostatnio go potwierdzono. Świeże zgłoszenia od zaufanych osób ważą więcej niż stare. Gdy danych brakuje, piszemy wprost: „brak danych”."
          visual={<StatusPreview />}
        />
        <FeatureRow
          title="Zgłoszenia, które naprawdę pomagają"
          description="Zgłoszenie można wysłać tylko spod sklepu, a punkty przyznajemy dopiero, gdy potwierdzi je ktoś inny albo dane z automatu. Dzięki temu mapa jest wiarygodna."
          visual={
            <Card variant="glass" padding="md">
              <FeatureList columns={1} items={REPORT_TYPES} />
            </Card>
          }
        />
        <FeatureRow
          reverse
          title="Prognoza: czy pełny automat zaraz się zwolni?"
          description="Na podstawie historii każdego automatu przewidujemy, czy zostanie opróżniony w ciągu godziny. Jeśli danych jest za mało, prognozy nie pokazujemy."
          visual={<PredictionPreview />}
        />
      </section>

      <section className="web-section" id="jak-dziala-butelkomat">
        <SectionHeading
          align="center"
          title="Jak działa butelkomat?"
          description="Od 1 października 2025 r. kaucję za butelki i puszki odzyskasz w automatach w sklepach."
        />
        <ol className="web-steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Card variant="solid" padding="md">
                <span className="web-step-no">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section className="web-section" id="api">
        <FeatureRow
          title="Publiczne API dla miast, operatorów i badaczy"
          description="REST /v1 opisane w OpenAPI 3.1: sklepy, statusy, historia 24h, prognozy i zbiorczy feed statusów. Klucze API, limity zapytań i podpisane webhooki przy zmianie statusu."
          visual={<CodeBlock label="Najbliższe butelkomaty" code={CURL} />}
        />
        <div className="web-pricing">
          {API_TIERS.map((tier) => (
            <PricingCard
              key={tier.id}
              name={tier.name}
              description={tier.description}
              price={tier.price}
              period={tier.id === "free" ? "/mies." : undefined}
              variant={tier.id === "partner" ? "highlight" : "default"}
              cta={
                <Button
                  variant="white"
                  href={tier.id === "free" ? "/developers/keys" : "/developers#kontakt"}
                  rightIcon={<IconArrowRight size={16} />}
                >
                  {tier.id === "free" ? "Utwórz klucz" : "Porozmawiajmy"}
                </Button>
              }
            >
              <LimitsTable
                highlight={tier.id === "partner"}
                rows={[
                  { label: "Zapytania na minutę", value: String(tier.perMinute) },
                  { label: "Zapytania dziennie", value: tier.perDay },
                  { label: "Webhooki", value: tier.webhooks },
                ]}
              />
            </PricingCard>
          ))}
        </div>
        <p className="web-muted web-center">
          <IconCheck size={14} /> Limity są wstępne i mogą się zmienić przed publicznym startem API.
        </p>
      </section>
    </>
  );
}

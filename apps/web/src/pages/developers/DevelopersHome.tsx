import { Button, Card, IconArrowRight, LimitsTable, SectionHeading } from "@bottlemap/ui";
import { CodeBlock } from "../../components/CodeBlock";
import { API_BASE_URL } from "../../lib/api";
import { API_TIERS } from "../../lib/apiTiers";
import { SIGNATURE_HEADER, VERIFY_NODE_EXAMPLE, VERIFY_PYTHON_EXAMPLE } from "../../lib/webhookSignature";

const QUICKSTART = `curl "${API_BASE_URL}/v1/stores/nearby?lat=52.2297&lng=21.0122&limit=5" \\
  -H "X-Api-Key: $BOTTLEMAP_API_KEY"`;

const FEED = `curl -i "${API_BASE_URL}/v1/status-feed" \\
  -H "X-Api-Key: $BOTTLEMAP_API_KEY" \\
  -H 'If-None-Match: "c0ffee"'
# HTTP/2 304  — feed się nie zmienił; odpytuj co 30–60 s`;

const RATE_LIMITED = `HTTP/2 429
Retry-After: 12
RateLimit-Limit: 60
RateLimit-Remaining: 0
RateLimit-Reset: 12
Content-Type: application/problem+json

{ "type": "https://api.bottlemap.pl/problems/rate-limited", "title": "Too Many Requests",
  "status": 429, "code": "RATE_LIMITED" }`;

export function DevelopersHome() {
  return (
    <div className="web-doc">
      <section className="web-section web-section--tight">
        <SectionHeading
          as="h1"
          title="BottleMap API dla deweloperów"
          description="Publiczne REST API w wersji /v1: sklepy, statusy butelkomatów z procentem pewności, historia 24h, prognozy opróżnienia i zbiorczy feed statusów. Kontrakt jest opisany w OpenAPI 3.1."
        />
        <div className="web-row">
          <Button href="/developers/docs" rightIcon={<IconArrowRight size={16} />}>
            Dokumentacja referencyjna
          </Button>
          <Button variant="secondary" href="/developers/keys">
            Zarządzaj kluczami
          </Button>
        </div>
        <CodeBlock label="Szybki start" code={QUICKSTART} />
      </section>

      <section className="web-section web-section--tight" id="uwierzytelnianie">
        <SectionHeading title="Uwierzytelnianie" />
        <p>
          Publiczne endpointy wymagają klucza API w nagłówku <code>X-Api-Key</code>. Klucze przechowujemy
          wyłącznie w postaci skrótu, więc sekret zobaczysz tylko raz — przy tworzeniu albo rotacji. Klucz
          można w każdej chwili zrotować lub unieważnić w <a href="/developers/keys">panelu kluczy</a>.
        </p>
        <p>
          Endpointy <code>/v1/developer/*</code> (zarządzanie kluczami i webhookami) przyjmują token
          dewelopera w nagłówku <code>Authorization: Bearer …</code>. Token otrzymasz od zespołu BottleMap
          razem z kontem dewelopera. Brak lub zły klucz kończy się odpowiedzią <code>401</code> w formacie{" "}
          <code>application/problem+json</code>.
        </p>
      </section>

      <section className="web-section web-section--tight" id="limity">
        <SectionHeading
          title="Limity zapytań"
          description="Limity liczymy per klucz (token bucket). Wartości są wstępne."
        />
        <div className="web-grid-2">
          {API_TIERS.map((tier) => (
            <Card key={tier.id} variant="solid" padding="md">
              <h3>{tier.name}</h3>
              <LimitsTable
                rows={[
                  { label: "Na minutę", value: String(tier.perMinute) },
                  { label: "Dziennie", value: tier.perDay },
                  { label: "Webhooki", value: tier.webhooks },
                ]}
              />
            </Card>
          ))}
        </div>
        <p>
          Po przekroczeniu limitu API zwraca <code>429</code> z nagłówkami <code>Retry-After</code> i{" "}
          <code>RateLimit-*</code>. Odczekaj podany czas przed kolejną próbą.
        </p>
        <CodeBlock label="Przekroczony limit" code={RATE_LIMITED} />
        <p>
          Do śledzenia wielu automatów używaj <code>/v1/status-feed</code> z nagłówkiem{" "}
          <code>If-None-Match</code> zamiast odpytywać każdy automat osobno. Feed jest cache’owany w CDN przez
          15–30 s.
        </p>
        <CodeBlock code={FEED} />
      </section>

      <section className="web-section web-section--tight" id="webhooki">
        <SectionHeading
          title="Webhooki"
          description="Zdarzenia machine.status_changed i machine.prediction_changed wysyłamy metodą POST na Twój adres HTTPS."
        />
        <p>
          Każda dostawa jest podpisana HMAC-SHA256 sekretem subskrypcji (pokazujemy go raz, przy tworzeniu).
          Nagłówek <code>{SIGNATURE_HEADER}</code> ma postać <code>t=&lt;unix&gt;,v1=&lt;hex&gt;</code>, a
          podpisywany tekst to <code>{"${t}.${surowe body}"}</code>. Odrzucaj podpisy starsze niż 5 minut i
          porównuj je w stałym czasie.
        </p>
        <CodeBlock label="Weryfikacja podpisu — Node.js" code={VERIFY_NODE_EXAMPLE} />
        <CodeBlock label="Weryfikacja podpisu — Python" code={VERIFY_PYTHON_EXAMPLE} />
        <p>
          Jeśli Twój serwer odpowie kodem innym niż 2xx, ponawiamy dostawę z rosnącym odstępem przez
          maksymalnie 24 h, a potem przenosimy ją do kolejki nieudanych dostaw. Historię dostaw każdej
          subskrypcji zobaczysz w <a href="/developers/keys">panelu</a>. Zdarzenie może dotrzeć więcej niż raz
          — deduplikuj po polu <code>id</code>.
        </p>
      </section>

      <section className="web-section web-section--tight" id="wersjonowanie">
        <SectionHeading title="Wersjonowanie i błędy" />
        <p>
          Wersja jest w ścieżce (<code>/v1</code>). Zmiany niekompatybilne trafiają do nowej wersji głównej.
          Wycofywane endpointy przez co najmniej 6 miesięcy zwracają nagłówki <code>Deprecation</code> i{" "}
          <code>Sunset</code>. Błędy mają format RFC 9457 (<code>application/problem+json</code>) ze stałym{" "}
          <code>type</code> i polem <code>code</code>, np. <code>VALIDATION_ERROR</code>.
        </p>
        <p>
          Część pól pochodzi z danych partnera. Udostępniamy je w API tylko wtedy, gdy pozwala na to umowa,
          dlatego niektóre pola (np. <code>fillPct</code>) mogą być pominięte w odpowiedziach publicznych.
        </p>
      </section>

      <section className="web-section web-section--tight" id="kontakt">
        <SectionHeading
          title="Plan Partner"
          description="Potrzebujesz wyższych limitów albo większej liczby webhooków? Napisz do nas: api@bottlemap.pl."
        />
      </section>
    </div>
  );
}

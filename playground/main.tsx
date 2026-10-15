import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import {
  Badge,
  Button,
  Card,
  DiscordCard,
  FeatureList,
  FeatureRow,
  IconArrowRight,
  IconButton,
  IconCompass,
  IconCreditCard,
  IconDiscord,
  IconLogIn,
  IconPlus,
  IconServer,
  IconSettings,
  LimitsTable,
  LogoMarquee,
  Navbar,
  PricingCard,
  RangeSlider,
  SectionHeading,
  Stat,
  StatRow,
  Switch,
} from "../src";

const Logo = () => (
  <>
    <svg width="28" height="19" viewBox="0 0 349 235" fill="#0485F7" aria-hidden="true">
      <path d="M151 181.262L209.11 56.6444C223.698 25.3607 260.884 11.826 292.168 26.4138L348.812 52.8274L290.702 177.445C276.114 208.729 238.928 222.263 207.644 207.675L151 181.262Z" />
      <path d="M0 181.262L58.11 56.6444C72.6979 25.3607 109.884 11.826 141.168 26.4138L197.812 52.8274L139.702 177.445C125.114 208.729 87.928 222.263 56.6442 207.675L0 181.262Z" />
    </svg>
    Shardy.bot
  </>
);

const SERVER_STEPS = [1, 2, 3, 5, 10, 25];
const PRICE = 5.99;
const usd = (n: number) => `${n.toFixed(2).replace(".", ",")} USD`;

function ModulesPanel() {
  const [mods, setMods] = useState({ Powitania: true, Weryfikacja: false, Automoderacja: true, Tickety: false });
  return (
    <Card variant="glass" padding="sm">
      <div className="pg-mock">
        {Object.entries(mods).map(([name, on]) => (
          <Card key={name} variant="inset" padding="sm" className="pg-mock-row">
            <div>
              <b>{name}</b>
              <br />
              <span>{on ? "Włączony" : "Wyłączony"}</span>
            </div>
            <Switch aria-label={name} checked={on} onCheckedChange={(v) => setMods((m) => ({ ...m, [name]: v }))} />
          </Card>
        ))}
      </div>
    </Card>
  );
}

function App() {
  const [servers, setServers] = useState(1);
  const count = SERVER_STEPS[servers];

  return (
    <div className="bm-root" style={{ minHeight: "100vh" }}>
      <Navbar
        sticky
        brand={<Logo />}
        links={[
          { label: "Funkcje", href: "#funkcje", icon: <IconCompass />, hasMenu: true },
          { label: "Serwery", href: "#serwery", icon: <IconServer /> },
          { label: "Cennik", href: "#cennik", icon: <IconCreditCard /> },
        ]}
        actions={
          <>
            <IconButton aria-label="Discord" icon={<IconDiscord />} href="https://dc.shardy.bot" />
            <Button leftIcon={<IconLogIn />}>Zaloguj się</Button>
            <IconButton aria-label="Ustawienia" icon={<IconSettings size={20} />} />
          </>
        }
      />

      <main className="pg-container">
        <section className="pg-section" style={{ alignItems: "center" }}>
          <SectionHeading
            as="h1"
            align="center"
            title="Bot Discord dla serwerów gier"
            description="Status serwera na żywo, publiczna strona, głosy i ranking. Do tego tickety, weryfikacja i moderacja."
          />
          <div className="pg-row">
            <Button size="lg" pill leftIcon={<IconPlus />}>
              Dodaj na Discorda
            </Button>
            <Button size="lg" pill variant="secondary" rightIcon={<IconArrowRight />}>
              Zobacz, co potrafi
            </Button>
          </div>
          <LogoMarquee
            label="Działa z Twoją grą"
            items={["Minecraft", "FiveM", "RedM", "Rust", "CS2", "Garry’s Mod", "ARK", "Valheim"].map((g) => (
              <span className="pg-wordmark">{g}</span>
            ))}
          />
        </section>

        <section className="pg-section" id="funkcje">
          <FeatureRow
            title="Jeden bot, tysiąc twarzy"
            description="Inna nazwa, avatar i banner na każdym serwerze. Członkowie widzą Waszego bota, nie naszego."
            visual={<ModulesPanel />}
          />
        </section>

        <section className="pg-section" id="cennik">
          <SectionHeading align="center" title="Cennik" description="Plan wybierasz osobno dla każdego serwera." />
          <div className="pg-pricing">
            <div className="pg-plan">
              <PricingCard
                name="Free"
                description="Na start i do sprawdzenia, jak działa."
                price="0 USD"
                period="/mies."
                cta={
                  <Button variant="white" rightIcon={<IconArrowRight size={16} />}>
                    Zacznij za darmo
                  </Button>
                }
              >
                <Card variant="inset" padding="md">
                  <StatRow>
                    <Stat value="5" label="własnych komend" />
                    <Stat value="1" label="kategoria ticketów" />
                    <Stat value="11" label="reguł automodu" />
                  </StatRow>
                </Card>
              </PricingCard>
              <div className="pg-plan-details">
                <FeatureList
                  items={[
                    { label: "Powitania i pożegnania" },
                    { label: "11 reguł automoderacji" },
                    { label: "Strona serwera i ranking", badge: <Badge tone="new">Nowe</Badge> },
                    { label: "Własny awatar i baner", included: false },
                    { label: "Status serwerów gier", included: false },
                    { label: "YouTube, Twitch i RSS", included: false },
                  ]}
                />
                <LimitsTable rows={[{ label: "Własne komendy", value: "5" }, { label: "Tickety", value: "1 kategoria" }]} />
              </div>
            </div>

            <div className="pg-plan">
              <PricingCard
                variant="highlight"
                name="Pro"
                description="Twój własny bot, bez ograniczeń. 7 dni za darmo."
                price={usd(PRICE * count)}
                period="/mies."
                cta={
                  <Button variant="white" rightIcon={<IconArrowRight size={16} />}>
                    Wypróbuj za darmo
                  </Button>
                }
              >
                <Card variant="inset" padding="md" style={{ background: "rgba(0,0,0,.25)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14, font: "600 15px Inter", color: "#fff" }}>
                    <span>
                      {count} {count === 1 ? "serwer" : count < 5 ? "serwery" : "serwerów"}{" "}
                      <span style={{ fontWeight: 400, color: "#aeb6d6" }}>× {usd(PRICE)}</span>
                    </span>
                  </div>
                  <RangeSlider label="Liczba serwerów" steps={SERVER_STEPS} value={servers} onChange={setServers} />
                </Card>
              </PricingCard>
              <div className="pg-plan-details">
                <FeatureList
                  items={[
                    { label: "Wszystko z planu Free" },
                    { label: "Własny awatar i baner" },
                    { label: "Status serwerów gier" },
                    { label: "YouTube, Twitch i RSS" },
                    { label: "Nagrody Minecraft" },
                    { label: "Logi audytu", badge: <Badge tone="soon">Wkrótce</Badge> },
                  ]}
                />
                <LimitsTable highlight rows={[{ label: "Własne komendy", value: "100" }, { label: "Tickety", value: "25 kategorii" }]} />
              </div>
            </div>
          </div>
        </section>

        <section className="pg-section">
          <DiscordCard
            title="Dołącz do społeczności"
            description="Pomoc, nowości i pomysły na kolejne moduły."
            href="https://dc.shardy.bot"
          />
        </section>

        <section className="pg-section">
          <SectionHeading title="Komponenty" description="Wszystkie warianty w jednym miejscu." />
          <div>
            <div className="pg-label">Button</div>
            <div className="pg-row">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="white" rightIcon={<IconArrowRight size={16} />}>
                White
              </Button>
              <Button variant="discord" leftIcon={<IconDiscord />}>
                Discord
              </Button>
              <Button size="sm">Small</Button>
              <Button size="lg">Large</Button>
              <Button disabled>Disabled</Button>
            </div>
          </div>
          <div>
            <div className="pg-label">IconButton · Badge · Switch</div>
            <div className="pg-row">
              <IconButton aria-label="Ustawienia" icon={<IconSettings />} />
              <IconButton aria-label="Discord" variant="ghost" icon={<IconDiscord />} />
              <Badge tone="new">Nowe</Badge>
              <Badge tone="pro">Pro</Badge>
              <Badge tone="soon">Wkrótce</Badge>
              <Badge>Free</Badge>
              <Switch aria-label="Demo" defaultChecked />
              <Switch aria-label="Demo 2" />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

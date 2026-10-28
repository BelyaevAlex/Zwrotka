import { Button, SectionHeading } from "@bottlemap/ui";
import { useCallback, useMemo, useState } from "react";
import { KeysPanel } from "../../components/KeysPanel";
import { TokenForm } from "../../components/TokenForm";
import { WebhooksPanel } from "../../components/WebhooksPanel";
import { createDeveloperClient } from "../../lib/api";
import { loadToken, saveToken } from "../../lib/token";

export function ApiKeysPage() {
  const [token, setToken] = useState<string | null>(() => loadToken());
  const client = useMemo(() => (token ? createDeveloperClient(token) : null), [token]);

  const signIn = (value: string) => {
    saveToken(value);
    setToken(value);
  };
  const signOut = useCallback(() => {
    saveToken(null);
    setToken(null);
  }, []);

  return (
    <div className="web-doc">
      <section className="web-section web-section--tight">
        <SectionHeading
          as="h1"
          title="Klucze API i webhooki"
          description="Twórz, rotuj i unieważniaj klucze oraz zarządzaj subskrypcjami webhooków."
        />
        {client ? (
          <>
            <div className="web-row">
              <span className="web-muted">Zalogowano tokenem dewelopera.</span>
              <Button size="sm" variant="ghost" onClick={signOut}>
                Wyloguj
              </Button>
            </div>
            <KeysPanel client={client} />
            <WebhooksPanel client={client} />
          </>
        ) : (
          <TokenForm onSubmit={signIn} />
        )}
      </section>
    </div>
  );
}

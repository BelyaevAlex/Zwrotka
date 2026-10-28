import { Button, Dialog, Icon } from "@bottlemap/ui-app";
import { isIos, isStandalone } from "../pwa/push";

const SHOWN_KEY = "bm.installGuideShown";

/** iOS in a browser tab: Web Push needs the app on the home screen (design P6). */
export function shouldOfferInstallGuide(): boolean {
  try {
    if (!isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints) || isStandalone())
      return false;
    if (localStorage.getItem(SHOWN_KEY)) return false;
    localStorage.setItem(SHOWN_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function InstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      title="Dodaj do ekranu początkowego"
      onClose={onClose}
      actions={
        <Button block onClick={onClose}>
          Rozumiem
        </Button>
      }
    >
      <p style={{ marginTop: 0 }}>
        Na iPhonie powiadomienia działają tylko w aplikacji dodanej do ekranu początkowego.
      </p>
      <ol style={{ paddingLeft: 20, margin: 0, display: "grid", gap: 8 }}>
        <li>
          Dotknij <Icon name="share" size={16} title="Udostępnij" /> <strong>Udostępnij</strong> na pasku
          Safari.
        </li>
        <li>
          Wybierz <Icon name="plusSquare" size={16} /> <strong>Do ekranu początkowego</strong>.
        </li>
        <li>Otwórz BottleMap z ekranu początkowego i włącz powiadomienia w Koncie.</li>
      </ol>
    </Dialog>
  );
}

import { Landing } from "@bottlemap/landing";
import { config } from "../config";

/** App root: the Zwrotka home page. Its buttons lead to sign-in (/zaloguj), then into the app. */
export default function LandingScreen() {
  return (
    <Landing
      appHref="/zaloguj"
      developersHref={config.webUrl ? `${config.webUrl}/developers` : undefined}
    />
  );
}

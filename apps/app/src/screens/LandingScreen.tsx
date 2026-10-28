import { Landing } from "@bottlemap/landing";
import { config } from "../config";

/** App root: the Zwrotka home page. Its download buttons open the map inside this app. */
export default function LandingScreen() {
  return (
    <Landing appHref="/mapa" developersHref={config.webUrl ? `${config.webUrl}/developers` : undefined} />
  );
}

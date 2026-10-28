import { Landing as ZwrotkaLanding } from "@bottlemap/landing";
import { APP_URL } from "../lib/appUrl";

/** Site root: the shared Zwrotka home page, with the developer portal on this origin. */
export function Landing() {
  return <ZwrotkaLanding appHref={APP_URL} developersHref="/developers" />;
}

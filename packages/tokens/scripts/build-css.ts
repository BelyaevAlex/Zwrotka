import { mkdirSync, writeFileSync } from "node:fs";
import { buildLegacyCss, buildThemeCss } from "../src/index";

mkdirSync("dist", { recursive: true });
writeFileSync("dist/theme.css", buildThemeCss());
writeFileSync("dist/legacy.css", buildLegacyCss());
console.log("tokens: wrote dist/theme.css, dist/legacy.css");

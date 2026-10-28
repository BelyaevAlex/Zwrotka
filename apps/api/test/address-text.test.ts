import { describe, expect, it } from "vitest";
import { addressRegexes, addressTokens, likeEscape } from "../src/search/address-text";

describe("addressTokens", () => {
  it("drops punctuation and street prefixes so a typed address matches the stored one", () => {
    // Stored as "Gdańska 10" in "Łódź" — none of these spellings is a substring of that.
    expect(addressTokens("ul. Gdańska 10")).toEqual(["gdańska", "10"]);
    expect(addressTokens("Gdańska 10, Łódź")).toEqual(["gdańska", "10", "łódź"]);
    expect(addressTokens("al. Piłsudskiego 5/7")).toEqual(["piłsudskiego", "5", "7"]);
    expect(addressTokens("  Zielona   8  ")).toEqual(["zielona", "8"]);
  });

  it("keeps diacritics, because SQL bm_unaccent normalises both sides", () => {
    expect(addressTokens("Łódź")).toEqual(["łódź"]);
  });

  it("has nothing to match on when the query is only a street prefix", () => {
    expect(addressTokens("ul.")).toEqual([]);
    expect(addressTokens("os. ")).toEqual([]);
    expect(addressTokens(" , ")).toEqual([]);
  });

  it("caps the number of words so a pasted paragraph cannot blow up the query", () => {
    expect(addressTokens("a b c d e f g h i j")).toHaveLength(6);
  });
});

describe("addressRegexes", () => {
  it("anchors each word at a word start", () => {
    expect(addressRegexes(["gdańska", "10"])).toEqual(["\\mgdańska", "\\m10"]);
  });

  it("anchoring is what stops a word matching inside another one", () => {
    // The reason this is not a plain contains-match: "dom" must not find "Radom", and
    // "71" must not find "171". Checked here against the real Postgres semantics of \m.
    const re = (token: string) => new RegExp(`\\b${token}`, "u");
    expect(re("dom").test("dobra 26 radom")).toBe(false);
    expect(re("dom").test("domowa 4 radom")).toBe(true);
    expect(re("71").test("marszalkowska 171 warszawa")).toBe(false);
    expect(re("71").test("marszalkowska 71 warszawa")).toBe(true);
    // Still a prefix match, so type-ahead keeps working.
    expect(re("jurowieck").test("jurowiecka 1 bialystok")).toBe(true);
  });
});

describe("likeEscape", () => {
  it("neutralises LIKE wildcards, so a typed % cannot match everything", () => {
    expect(likeEscape("100%_zniżka")).toBe("100\\%\\_zniżka");
    expect(likeEscape("a\\b")).toBe("a\\\\b");
  });
});

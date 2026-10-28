/**
 * Turning what a person types into something an address column can be matched against.
 * Shared by the store search (modules/catalog) and the geocoder (modules/geocoding) so both
 * accept the same spellings.
 */

/** Escapes LIKE wildcards in user input. */
export const likeEscape = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Street-type words people type but stored addresses never contain ("ul. Gdańska 10"). */
const STREET_PREFIXES = new Set(["ul", "ulica", "al", "aleja", "aleje", "os", "osiedle", "pl", "plac"]);

/** Most words a Polish address needs; caps the query so a pasted paragraph cannot blow it up. */
const MAX_TOKENS = 6;

/**
 * Splits a typed address into the words that must all appear in the stored one. Punctuation is
 * dropped and street-type words removed, so "ul. Gdańska 10, Łódź", "Gdańska 10 Łódź" and
 * "Łódź Gdańska 10" all reach the address stored as "Gdańska 10" in "Łódź" — a single substring
 * match reaches none of them.
 *
 * Diacritics are deliberately left in place: both sides of the comparison go through SQL
 * `bm_unaccent` (migration 0600), so "Gdanska" and "Gdańska" meet there rather than here, and
 * there is only one normalisation rule to keep in step with the index.
 */
export function addressTokens(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0 && !STREET_PREFIXES.has(t))
    .slice(0, MAX_TOKENS);
}

/**
 * Posix patterns matching each token at the start of a word (`\m`), for `… ~* pattern`.
 *
 * Use the case-insensitive operator (`~*`, not `~`): tokens are lower-cased here, while the
 * text being searched keeps the register's own capitalisation ("Piotrkowska 112 Łódź").
 *
 * Word-anchored rather than "contains" for two reasons. It is correct: "dom" must not match
 * "Radom", and "71" must not match "171". And it is fast: a chain of ANDed regex conditions is
 * served by the GIN trigram index (a bitmap AND of ~13 ms on 8.6 M rows), whereas matching a
 * list of patterns with `ilike all (…)` cannot use the index at all and scans the table.
 *
 * Still a prefix match, so type-ahead works: `\mjurowieck` matches "Jurowiecka".
 *
 * `addressTokens` splits on everything that is not a letter or digit, so a token can never
 * carry a regex metacharacter and needs no escaping.
 */
export function addressRegexes(tokens: readonly string[]): string[] {
  return tokens.map((t) => `\\m${t}`);
}

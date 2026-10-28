-- Address search has to tolerate input written without Polish diacritics ("Gdanska" for
-- "Gdańska", "Lodz" for "Łódź"), which is how people type on a phone keyboard.
create extension if not exists unaccent;

-- unaccent() is STABLE, not IMMUTABLE (its dictionary can be reloaded), so it cannot be
-- indexed directly. This wrapper pins the default dictionary, which makes it safe to index.
create or replace function bm_unaccent(text)
  returns text
  language sql
  immutable
  parallel safe
  strict
as $$ select public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- Trigram index over the normalised searchable text, matching the ILIKE/word_similarity
-- predicates in CatalogRepository.searchStores.
create index if not exists stores_search_trgm_idx
  on stores using gin (bm_unaccent(address || ' ' || city) gin_trgm_ops)
  where active;

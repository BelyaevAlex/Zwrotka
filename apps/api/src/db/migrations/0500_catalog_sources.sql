-- Catalog sources (change import-bottle-machines-osm): locations come from the Żabka API or OSM.
alter table stores
  add column source text not null default 'zabka' check (source in ('zabka', 'osm')),
  add column chain text,
  -- false when the source has no usable opening hours: the API reports the location as open
  -- with no closing time instead of inventing hours.
  add column hours_known boolean not null default true;

create index stores_source_active_idx on stores (source) where active;

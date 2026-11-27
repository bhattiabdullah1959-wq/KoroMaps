-- Michi schema v1 — PostgreSQL 18 + PostGIS 3.6
-- One database. No accounts: a device is the principal.
-- Access control is enforced in the data layer (see replica/architecture.md, step 3),
-- not with RLS, because there is no multi-tenant user model and the API uses a
-- single pooled role.
--
-- Privacy rules encoded here:
--   * reports store a rounded point (≈100 m), never the raw GPS fix
--   * speed samples carry no device id and live only 30 days
--   * trip geometry is nullable and written only when history is enabled
--   * "delete all my data" cascades from devices

create extension if not exists postgis;
create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- ---------------------------------------------------------------------------
-- Regions and configuration
-- ---------------------------------------------------------------------------

create table regions (
  id                        text primary key,              -- 'au-vic'
  name                      text not null,
  country_code              char(2) not null,
  bbox                      geometry(Polygon, 4326) not null,
  timezone                  text not null,                 -- IANA, e.g. 'Australia/Melbourne'
  units_default             text not null default 'kmh' check (units_default in ('kmh', 'mph')),
  police_reports_enabled    boolean not null default false,
  camera_alerts_enabled     boolean not null default false,
  average_speed_enabled     boolean not null default false,
  school_zone_alerts_enabled boolean not null default false,
  legal_note                text,
  pack_version              text,
  pack_built_at             timestamptz,
  pack_size_bytes           bigint,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint bbox_is_polygon check (GeometryType(bbox) = 'POLYGON')
);

comment on column regions.police_reports_enabled is
  'Operator must confirm reporting police is lawful in this region. Off for regions where camera-warning apps are banned (e.g. FR).';

-- ---------------------------------------------------------------------------
-- Devices (the principal — no accounts, no email, no login)
-- ---------------------------------------------------------------------------

create table devices (
  id            uuid primary key default gen_random_uuid(),
  token_hash    bytea not null unique,          -- sha256 of the bearer token, never the token
  region_id     text references regions(id) on delete set null,
  units         text not null default 'kmh' check (units in ('kmh', 'mph')),
  accent        text not null default 'teal',
  settings      jsonb not null default '{}',
  banned_at     timestamptz,
  ban_reason    text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create index devices_region on devices (region_id);
create index devices_active on devices (last_seen_at) where banned_at is null;

-- ---------------------------------------------------------------------------
-- Map reference data (imported from the OSM extract, not authored here)
-- ---------------------------------------------------------------------------

create table road_segments (
  id                   bigint primary key,                   -- OSM way id
  region_id            text not null references regions(id) on delete cascade,
  geom                 geometry(LineString, 4326) not null,
  highway              text not null,
  name                 text,
  ref                  text,
  maxspeed_kph         smallint check (maxspeed_kph between 5 and 160),
  maxspeed_conditional jsonb,
  oneway               boolean not null default false,
  surface              text,
  lanes                smallint,
  updated_at           timestamptz not null default now()
);

create index road_segments_geom on road_segments using gist (geom);
create index road_segments_region_highway on road_segments (region_id, highway);
create index road_segments_name_trgm on road_segments using gin (name gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

create type report_type as enum (
  'crash', 'hazard', 'police', 'closure', 'traffic',
  'camera', 'school_zone', 'stopped_vehicle', 'pothole', 'roadwork'
);

create table reports (
  id              uuid primary key default gen_random_uuid(),
  region_id       text not null references regions(id) on delete cascade,
  type            report_type not null,
  subtype         text,
  geom            geometry(Point, 4326) not null,           -- rounded before insert
  bearing         smallint check (bearing between 0 and 359),
  road_segment_id bigint references road_segments(id) on delete set null,
  source          text not null default 'crowd' check (source in ('crowd', 'seed', 'official')),
  client_id       uuid,                                    -- idempotency key from the client
  device_id       uuid references devices(id) on delete set null,
  status          text not null default 'active'
                    check (status in ('active', 'expired', 'removed', 'hidden')),
  confirm_count   integer not null default 0 check (confirm_count >= 0),
  dismiss_count   integer not null default 0 check (dismiss_count >= 0),
  confidence      numeric(3,2) not null default 0.50 check (confidence between 0 and 1),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  last_vote_at    timestamptz,
  constraint report_expires_after_creation check (expires_at > created_at),
  constraint police_needs_no_subtype check (type <> 'police' or subtype is null)
);

create unique index reports_client_idempotency on reports (device_id, client_id)
  where client_id is not null;
create index reports_active_geom on reports using gist (geom) where status = 'active';
create index reports_expiry on reports (expires_at) where status = 'active';
create index reports_region_created on reports (region_id, created_at desc);
create index reports_device_recent on reports (device_id, created_at desc);

create table report_votes (
  report_id  uuid not null references reports(id) on delete cascade,
  device_id  uuid not null references devices(id) on delete cascade,
  vote       smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (report_id, device_id)
);

create index report_votes_device on report_votes (device_id);

-- Duplicate suppression: one active report of a type per ~150 m per 10 minutes.
-- Enforced in the data layer with a PostGIS ST_DWithin check inside the insert
-- transaction, because a partial GiST exclusion constraint on rounded geom
-- would also block legitimate opposite-direction reports.

-- ---------------------------------------------------------------------------
-- Cameras, average-speed sections, school zones
-- ---------------------------------------------------------------------------

create type camera_kind as enum ('fixed', 'red_light', 'speed_red_light', 'average_speed', 'mobile_zone');

create table cameras (
  id               uuid primary key default gen_random_uuid(),
  region_id        text not null references regions(id) on delete cascade,
  kind             camera_kind not null,
  geom             geometry(Point, 4326),
  section_geom     geometry(LineString, 4326),
  speed_limit_kph  smallint check (speed_limit_kph between 5 and 160),
  direction_deg    smallint check (direction_deg between 0 and 359),
  road_segment_id  bigint references road_segments(id) on delete set null,
  source           text not null,          -- 'vic-approved-mobile', 'vic-fixed', 'osm', 'crowd'
  source_url       text,
  licence          text,                   -- 'CC BY 4.0', 'ODbL-1.0', 'crowd'; null until verified
  licence_status   text not null default 'unverified'
                     check (licence_status in ('verified', 'unverified')),
  source_updated_at date,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint camera_has_location check (
    (kind <> 'average_speed' and geom is not null and section_geom is null)
    or (kind = 'average_speed' and section_geom is not null)
  ),
  constraint camera_has_provenance check (source_url is not null or source = 'crowd' or licence_status = 'unverified'),
  constraint camera_licence_verified check (licence_status = 'unverified' or licence is not null)
);

comment on column cameras.licence_status is
  'Rows imported before the Victorian licence is confirmed stay unverified and are labelled as such in the app; verified rows need licence + source_url.';

create index cameras_geom on cameras using gist (geom) where active;
create index cameras_section_geom on cameras using gist (section_geom) where active;
create index cameras_region_kind on cameras (region_id, kind) where active;

create table school_zones (
  id              uuid primary key default gen_random_uuid(),
  region_id       text not null references regions(id) on delete cascade,
  name            text not null,
  geom            geometry(Polygon, 4326) not null,
  speed_limit_kph smallint not null check (speed_limit_kph between 5 and 60),
  timezone        text not null,
  source          text not null default 'osm',
  licence         text not null default 'ODbL-1.0',
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index school_zones_geom on school_zones using gist (geom) where active;

create table school_zone_windows (
  id              bigserial primary key,
  school_zone_id  uuid not null references school_zones(id) on delete cascade,
  iso_dow         smallint not null check (iso_dow between 1 and 7),   -- 1 = Monday
  starts_at       time not null,
  ends_at         time not null,
  school_days_only boolean not null default true,
  constraint window_ordered check (ends_at > starts_at)
);

create index school_zone_windows_zone on school_zone_windows (school_zone_id, iso_dow);

-- ---------------------------------------------------------------------------
-- Places the driver keeps (device-scoped, never shared)
-- ---------------------------------------------------------------------------

create table saved_places (
  id         uuid primary key default gen_random_uuid(),
  device_id  uuid not null references devices(id) on delete cascade,
  label      text not null,
  kind       text not null default 'custom' check (kind in ('home', 'work', 'custom')),
  address    text,
  geom       geometry(Point, 4326) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index saved_places_one_home on saved_places (device_id) where kind = 'home';
create unique index saved_places_one_work on saved_places (device_id) where kind = 'work';
create index saved_places_device on saved_places (device_id, created_at);

create table recent_searches (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references devices(id) on delete cascade,
  query       text not null,
  label       text,
  geom        geometry(Point, 4326),
  used_at     timestamptz not null default now()
);

create index recent_searches_device on recent_searches (device_id, used_at desc);

-- ---------------------------------------------------------------------------
-- Trips and trip sharing
-- ---------------------------------------------------------------------------

create table trips (
  id               uuid primary key default gen_random_uuid(),
  device_id        uuid not null references devices(id) on delete cascade,
  region_id        text references regions(id) on delete set null,
  destination_label text,
  started_at       timestamptz not null,
  ended_at         timestamptz,
  distance_m       integer check (distance_m >= 0),
  duration_s       integer check (duration_s >= 0),
  avg_speed_kph    numeric(5,1) check (avg_speed_kph >= 0),
  max_speed_kph    numeric(5,1) check (max_speed_kph >= 0),
  route_geom       geometry(LineString, 4326),        -- null unless history enabled
  share_token_hash bytea,
  share_expires_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint trip_ends_after_start check (ended_at is null or ended_at >= started_at),
  constraint share_has_expiry check (share_token_hash is null or share_expires_at is not null)
);

create unique index trips_share_token on trips (share_token_hash) where share_token_hash is not null;
create index trips_device on trips (device_id, started_at desc);
create index trips_open on trips (device_id) where ended_at is null;

-- ---------------------------------------------------------------------------
-- Opt-in, anonymised speed samples (traffic input)
-- ---------------------------------------------------------------------------

create table speed_samples (
  id              bigserial primary key,
  region_id       text not null references regions(id) on delete cascade,
  road_segment_id bigint references road_segments(id) on delete cascade,
  speed_kph       smallint not null check (speed_kph between 0 and 200),
  heading_bucket  smallint not null check (heading_bucket between 0 and 7),
  observed_15min  timestamptz not null,
  created_at      timestamptz not null default now()
);

create index speed_samples_segment_time on speed_samples (road_segment_id, observed_15min desc);
create index speed_samples_retention on speed_samples (created_at);

comment on table speed_samples is
  'No device id. Bucketed to 15 minutes and 8 headings. Retention 30 days, enforced by the cleanup job.';

-- ---------------------------------------------------------------------------
-- KIRA bridge (optional, off by default)
-- ---------------------------------------------------------------------------

create table kira_pairings (
  id                uuid primary key default gen_random_uuid(),
  device_id         uuid not null unique references devices(id) on delete cascade,
  kira_instance_id  text not null,
  kira_base_url     text not null,
  kira_public_key   text,                              -- pinned key for mutual auth
  token_hash        bytea not null,                    -- scoped token, stored hashed
  can_start_navigation boolean not null default false,
  can_read_eta         boolean not null default false,
  can_read_location    boolean not null default false,
  dashboard_widget     boolean not null default false,
  trip_events          boolean not null default false,
  last_seen_at      timestamptz,
  created_at        timestamptz not null default now(),
  revoked_at        timestamptz,
  constraint kira_https_or_wireguard check (
    kira_base_url ~ '^https://' or kira_base_url ~ '^http://(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'
  )
);

create index kira_pairings_live on kira_pairings (device_id) where revoked_at is null;

-- Audit log: everything Michi sends to KIRA, and everything KIRA asks for.
create table kira_shares (
  id            bigserial primary key,
  pairing_id    uuid not null references kira_pairings(id) on delete cascade,
  direction     text not null check (direction in ('to_kira', 'from_kira')),
  kind          text not null,     -- 'eta', 'location', 'trip_event', 'navigation_request'
  summary       jsonb not null,    -- no coordinates for location: {trip_id, precision:'coarse'}
  created_at    timestamptz not null default now()
);

create index kira_shares_pairing on kira_shares (pairing_id, created_at desc);

-- One-time pairing codes, short lived.
create table kira_pairing_codes (
  code_hash   bytea primary key,
  device_id   uuid not null references devices(id) on delete cascade,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Data-source provenance, shown in the app's About screen
-- ---------------------------------------------------------------------------

create table data_sources (
  id            text primary key,          -- 'osm', 'vic-camera-fixed', 'vic-traffic'
  name          text not null,
  url           text not null,
  licence       text not null,
  attribution   text not null,
  updated_at    timestamptz,
  note          text
);

-- ---------------------------------------------------------------------------
-- Retention and cleanup (run by the worker, see architecture step 3)
-- ---------------------------------------------------------------------------
-- delete from reports where status = 'active' and expires_at < now();   every 60 s
-- delete from speed_samples where created_at < now() - interval '30 days';  daily
-- delete from recent_searches where used_at < now() - interval '90 days';   daily
-- delete from trips where device_id is null;                                daily
-- anonymise: set device_id = null on reports older than 30 days;            daily

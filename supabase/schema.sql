-- ClearGuard MVP schema (Phase 1 / Phase 3).
-- Apply with the Supabase SQL editor or `supabase db push`.
-- Server routes authenticate with the Supabase secret key (formerly service
-- role); the browser only ever sees the publishable key (formerly anon).

create table if not exists checks (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  vault_owner text not null,
  origin_url text,
  risk text not null,
  decision text not null,
  findings jsonb not null default '[]'::jsonb,
  tx_base64 text not null
);

create table if not exists vaults (
  owner text primary key,
  vault_pda text not null,
  mint text not null,
  created_at timestamptz not null default now()
);

create table if not exists agent_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  prompt_source text,
  attempted_amount bigint,
  attempted_recipient text,
  precheck_decision text,
  onchain_result text,
  signature text
);

create table if not exists site_verification_cache (
  host text primary key,
  links jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table checks enable row level security;
alter table vaults enable row level security;
alter table agent_runs enable row level security;
alter table site_verification_cache enable row level security;

-- Server routes use the secret key, which bypasses RLS. Add read-only policies
-- for the dashboard later if a browser client needs direct access.

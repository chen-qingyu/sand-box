import type { Db } from './client'

export interface Migration {
  version: string
  sql: string
}

export const MIGRATIONS: Migration[] = [
  {
    version: '0001_init',
    sql: `
create table if not exists users (
  id uuid primary key,
  username text not null unique,
  display_name text not null,
  password_hash text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists user_roles (
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('viewer', 'operator', 'data_admin', 'sys_admin')),
  primary key (user_id, role)
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  csrf_token text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text,
  user_agent text
);
create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists mission_revisions (
  id uuid primary key,
  mission_id text not null,
  revision text not null,
  title text not null,
  data_class text not null check (data_class in ('demo', 'approved')),
  model_class text not null check (model_class in ('demo', 'validated')),
  payload jsonb not null,
  checksum text not null,
  status text not null check (status in ('draft', 'validated', 'approved', 'published', 'retired')),
  created_by text,
  created_by_name text,
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  approved_by text,
  approved_by_name text,
  approved_at timestamptz,
  approval_ref text,
  approval_scope text,
  valid_until timestamptz,
  published_by text,
  published_at timestamptz,
  retired_by text,
  retired_at timestamptz,
  retire_reason text,
  unique (mission_id, revision),
  check (approved_by is null or created_by is null or approved_by <> created_by)
);
create unique index if not exists mission_revisions_one_published
  on mission_revisions(mission_id) where status = 'published';
create index if not exists mission_revisions_status_idx on mission_revisions(status);

create table if not exists model_artifacts (
  revision_id uuid not null references mission_revisions(id) on delete cascade,
  model_version text not null,
  checksum text not null,
  payload jsonb not null,
  computed_at timestamptz not null default now(),
  compute_ms double precision not null default 0,
  primary key (revision_id, model_version)
);

create table if not exists reports (
  id text primary key,
  mission_id text not null,
  revision_id uuid not null references mission_revisions(id),
  model_version text not null,
  snapshot jsonb not null,
  sha256 text not null,
  created_by text,
  created_by_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists reports_created_idx on reports(created_at desc);

create table if not exists audit_log (
  id bigserial primary key,
  ts text not null,
  actor_id text,
  actor_name text not null,
  action text not null,
  target_type text,
  target_id text,
  outcome text not null check (outcome in ('success', 'failure')),
  request_id text,
  details jsonb not null default '{}'::jsonb,
  prev_hash text not null,
  hash text not null
);
create index if not exists audit_log_ts_idx on audit_log(ts desc);
`,
  },
]

export async function migrate(db: Db): Promise<string[]> {
  await db.exec(`
    create table if not exists schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    );
  `)
  const applied = new Set(
    (await db.query<{ version: string }>('select version from schema_migrations order by version')).rows.map(
      (row) => row.version,
    ),
  )
  const newlyApplied: string[] = []
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql)
      await tx.query('insert into schema_migrations(version) values ($1)', [migration.version])
    })
    newlyApplied.push(migration.version)
  }
  return newlyApplied
}

export async function pendingMigrations(db: Db): Promise<string[]> {
  const exists = await db.query<{ present: boolean }>(
    "select to_regclass('schema_migrations') is not null as present",
  )
  if (!exists.rows[0]?.present) return MIGRATIONS.map((m) => m.version)
  const applied = new Set(
    (await db.query<{ version: string }>('select version from schema_migrations')).rows.map((r) => r.version),
  )
  return MIGRATIONS.map((m) => m.version).filter((version) => !applied.has(version))
}

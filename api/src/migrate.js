import 'dotenv/config';
import { pool } from './db.js';
const sql = `
CREATE TABLE IF NOT EXISTS organizations (
 id UUID PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'starter',
 monthly_execution_limit INTEGER NOT NULL DEFAULT 1000, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('owner','builder','operator','auditor','admin')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_org_idx ON users(organization_id);
CREATE TABLE IF NOT EXISTS refresh_tokens (
 id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS agents (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', system_prompt TEXT NOT NULL DEFAULT '',
 provider TEXT NOT NULL DEFAULT 'auto', model TEXT NOT NULL DEFAULT 'configured-default',
 max_steps INTEGER NOT NULL DEFAULT 8 CHECK(max_steps BETWEEN 1 AND 20),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused')),
 created_by UUID REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agents_org_idx ON agents(organization_id,created_at DESC);
CREATE TABLE IF NOT EXISTS prompt_versions (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE, version INTEGER NOT NULL,
 content TEXT NOT NULL, change_note TEXT NOT NULL DEFAULT '', created_by UUID REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(agent_id,version)
);
CREATE TABLE IF NOT EXISTS tools (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 name TEXT NOT NULL, description TEXT NOT NULL, schema JSONB NOT NULL DEFAULT '{}'::jsonb,
 endpoint TEXT, enabled BOOLEAN NOT NULL DEFAULT false, requires_approval BOOLEAN NOT NULL DEFAULT true,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(organization_id,name)
);
CREATE TABLE IF NOT EXISTS knowledge_sources (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 filename TEXT NOT NULL, content_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
 chunk_count INTEGER NOT NULL DEFAULT 0, error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS executions (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 agent_id UUID REFERENCES agents(id) ON DELETE SET NULL, user_id UUID REFERENCES users(id),
 status TEXT NOT NULL, input TEXT NOT NULL, output TEXT, provider TEXT, model TEXT,
 prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0,
 estimated_cost NUMERIC(12,6) NOT NULL DEFAULT 0, steps JSONB NOT NULL DEFAULT '[]'::jsonb,
 error TEXT, idempotency_key TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(organization_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS executions_org_idx ON executions(organization_id,created_at DESC);
CREATE TABLE IF NOT EXISTS approvals (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 execution_id UUID NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
 action JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 decided_by UUID REFERENCES users(id), decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_events (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 actor_id UUID REFERENCES users(id), action TEXT NOT NULL, resource_type TEXT NOT NULL,
 resource_id TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS provider_secrets (
 id UUID PRIMARY KEY, organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 provider TEXT NOT NULL, encrypted_secret TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(organization_id,provider)
);
`;
try {
  // Create only the dedicated AgentSphere schema; never migrate into public.
  await pool.query('CREATE SCHEMA IF NOT EXISTS agentsphere');
  await pool.query(sql);
  console.log('AgentSphere database schema ready in schema: agentsphere');
}
finally { await pool.end(); }

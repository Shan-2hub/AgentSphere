import pg from 'pg';
const { Pool } = pg;

// Every AgentSphere connection is restricted to its own schema first.
// public is retained only for PostgreSQL built-in extension/type lookup.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: '-c search_path=agentsphere,public',
  max: 12,
  idleTimeoutMillis: 30000
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

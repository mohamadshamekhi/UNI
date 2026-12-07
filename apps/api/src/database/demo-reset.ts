/* eslint-disable no-console */
// Removes the demo university so db:seed:demo can build it again: every row of the tenant, the demo
// users (mobiles 0912555xxxx) with their sessions and OTPs, and their rate-limit keys in Redis.
// Run: pnpm --filter @uni/api db:seed:demo:reset   (drops, then seeds again)
// Development only: needs DATABASE_OWNER_URL as a superuser (foreign keys are skipped while deleting).

import { Redis } from 'ioredis';
import pg from 'pg';

const SLUG = process.env.DEMO_SLUG ?? 'demo';
const DEMO_MOBILES = '+98912555%';

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('demo data is for development only');
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL is required');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('set local session_replication_role = replica');
    const t = await client.query<{ id: string }>('select id from tenants where slug = $1', [SLUG]);
    const tid = t.rows[0]?.id;
    if (tid) {
      const tables = await client.query<{ table_name: string }>(
        `select c.table_name from information_schema.columns c
           join information_schema.tables t using (table_schema, table_name)
          where c.table_schema = 'public' and c.column_name = 'tenant_id' and t.table_type = 'BASE TABLE'`,
      );
      for (const { table_name } of tables.rows) await client.query(`delete from "${table_name}" where tenant_id = $1`, [tid]);
      await client.query('delete from tenants where id = $1', [tid]);
    }
    const users = `select id from users where mobile like $1`;
    await client.query(`delete from sessions where user_id in (${users})`, [DEMO_MOBILES]);
    await client.query(`delete from platform_admins where user_id in (${users})`, [DEMO_MOBILES]);
    await client.query('delete from otp_challenges where mobile like $1', [DEMO_MOBILES]);
    await client.query('delete from users where mobile like $1', [DEMO_MOBILES]);
    await client.query('commit');
    console.log(tid ? `tenant «${SLUG}» removed` : `tenant «${SLUG}» did not exist`);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    await client.end();
  }

  if (process.env.REDIS_URL) {
    const redis = new Redis(process.env.REDIS_URL);
    const keys: string[] = [];
    for await (const batch of redis.scanStream({ match: '*98912555*', count: 500 })) keys.push(...(batch as string[]));
    if (keys.length) await redis.del(...keys);
    await redis.quit();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

/* eslint-disable no-console */
// Wipes ALL local data so the system can be tested from zero: every table except the migration
// ledger, the Redis database and the file bucket. db:reset then re-creates only the platform admin.
// Development only, and only with CONFIRM_RESET=yes:
//   CONFIRM_RESET=yes pnpm --filter @uni/api db:reset

import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { Redis } from 'ioredis';
import pg from 'pg';

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('db:reset is for development only');
  if (process.env.CONFIRM_RESET !== 'yes') throw new Error('this deletes every local record and file; run again with CONFIRM_RESET=yes');
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL is required');

  // 1. database: every table but schema_migrations, in one TRUNCATE (triggers off for the audit guard)
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ t: string }>(
      `select quote_ident(tablename) as t from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`,
    );
    await client.query('begin');
    await client.query('set local session_replication_role = replica');
    await client.query(`truncate ${rows.map((r) => r.t).join(', ')} restart identity cascade`);
    await client.query('commit');
    console.log(`database: ${rows.length} tables emptied`);
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }

  // 2. redis: OTP gaps, rate limits, queues of this database index only
  if (process.env.REDIS_URL) {
    const redis = new Redis(process.env.REDIS_URL);
    await redis.flushdb();
    await redis.quit();
    console.log('redis: flushed');
  }

  // 3. files: every object in the bucket
  const { S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET } = process.env;
  if (S3_ENDPOINT && S3_ACCESS_KEY && S3_SECRET_KEY && S3_BUCKET) {
    const s3 = new S3Client({ endpoint: S3_ENDPOINT, region: S3_REGION ?? 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY } });
    let removed = 0;
    let token: string | undefined;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, ContinuationToken: token }));
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: S3_BUCKET, Delete: { Objects: keys, Quiet: true } }));
      removed += keys.length;
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    console.log(`files: ${removed} objects removed`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

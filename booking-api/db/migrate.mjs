import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const directory=fileURLToPath(new URL('./migrations/',import.meta.url));
export async function migrate(client) {
  // The lock and migrations use one dedicated connection. Do not use a pool's
  // independent query calls here. No credentials or SQL data are logged.
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(78611402)');
    await client.query(`CREATE SCHEMA IF NOT EXISTS defstar;
      CREATE TABLE IF NOT EXISTS defstar.schema_migrations(version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());
      REVOKE ALL ON SCHEMA defstar FROM PUBLIC; REVOKE ALL ON defstar.schema_migrations FROM PUBLIC;`);
    for(const name of (await readdir(directory)).filter(s=>/^\d+_[a-z_]+\.sql$/.test(s)).sort()) {
      const sql=await readFile(path.join(directory,name),'utf8');const checksum=createHash('sha256').update(sql).digest('hex');
      const result=await client.query('SELECT checksum FROM defstar.schema_migrations WHERE version=$1',[name]);
      if(result.rows.length) {if(result.rows[0].checksum!==checksum)throw new Error('Migration checksum mismatch');continue;}
      await client.query(sql);await client.query('INSERT INTO defstar.schema_migrations(version,checksum) VALUES($1,$2)',[name,checksum]);
    }
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
}
export async function migrateFromEnvironment() {
  if(!process.env.DATABASE_URL)throw new Error('Database connection not configured');
  const {Client}=await import('pg');const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,statement_timeout:30000,application_name:'defstar-schema-migration'});
  try{await client.connect();await migrate(client);}finally{await client.end().catch(()=>{});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{await migrateFromEnvironment();console.log('DefStar reservation schema ready');}catch(error){console.error('DefStar schema migration failed; check database configuration and migration status.');process.exitCode=1;}
}

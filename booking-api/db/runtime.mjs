import {Pool} from 'pg';
import {migrate} from './migrate.mjs';

// Reuse a small private-network pool. Schema migration uses a dedicated
// connection and runs before local inventory is advertised as verified.
export async function initializeReservationDatabase(connectionString){
  if(!connectionString)throw Error('Database connection not configured');
  const pool=new Pool({connectionString,max:4,connectionTimeoutMillis:5000,
    idleTimeoutMillis:30000,statement_timeout:30000,application_name:'defstar-reservation-api'});
  pool.on('error',()=>console.error('DefStar database pool connection interrupted'));
  let client;
  try{
    client=await pool.connect();
    await migrate(client);
    client.release();client=null;
    return pool;
  }catch(e){
    if(client)client.release(true);
    await pool.end().catch(()=>{});
    throw e;
  }
}

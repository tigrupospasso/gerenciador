import pg from 'pg';
export function createPool(env=process.env){
  const options={connectionString:env.DATABASE_URL,max:5,connectionTimeoutMillis:15000,idleTimeoutMillis:30000};
  if(env.DATABASE_SSL==='true'){
    const url=new URL(env.DATABASE_URL);
    for(const key of ['sslmode','sslrootcert','sslcert','sslkey','ssl'])url.searchParams.delete(key);
    options.connectionString=url.toString();
    options.ssl={rejectUnauthorized:true};
    if(env.DATABASE_CA_BASE64)options.ssl.ca=Buffer.from(env.DATABASE_CA_BASE64,'base64').toString('utf8');
  }
  return new pg.Pool(options);
}

import {createPool} from './db.mjs';
import {PgUsers,credentials,email} from './users.mjs';
if(process.env.STORE!=='postgres')throw Error('A recuperação requer PostgreSQL.');
const pool=createPool();
try{
  const users=new PgUsers(pool);await users.init();
  const address=email(process.env.ADMIN_EMAIL),c=credentials(process.env.ADMIN_PASSWORD);
  const existing=await users.byEmail(address);
  if(existing){await users.update(existing.id,{name:existing.name,email:address,role:'admin',active:true});await users.password(existing.id,c);}
  else await users.create({name:'Administrador TI',email:address,role:'admin',active:true},c);
  console.log('Administrador recuperado com o e-mail e senha do .env. Entre novamente no painel.');
}finally{await pool.end();}

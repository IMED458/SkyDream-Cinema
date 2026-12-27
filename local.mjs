import {createLocal} from './server/local.js';
const port=8787,app=await createLocal(undefined,port);
app.server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port '+port+' is busy. Stop the other server and retry.':e.message);process.exit(1)});
app.server.listen(port,'127.0.0.1',async()=>{
  console.log(`Sky Dream Cinema\nSite    http://127.0.0.1:${port}/\nAdmin   http://127.0.0.1:${port}/admin/`);
  if(!await app.env.DB.prepare('SELECT id FROM users LIMIT 1').first())console.log('First set-up code: '+app.env.SETUP_CODE);
  console.log('Press Ctrl+C to stop.');
});
for(const s of ['SIGINT','SIGTERM'])process.once(s,()=>{app.close();process.exit()});

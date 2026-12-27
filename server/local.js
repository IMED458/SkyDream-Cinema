// Site, panel and API on one local address, with the same server code as production.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {extname,join,sep} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createDB} from './sqlite.js';
import {cinemaApi} from './service.js';

const root=join(import.meta.dirname,'..');
const PUBLIC=/^(?:(?:index|404)\.html|(?:app|view|icons|config)\.js|style\.css|(?:assets|admin|core)\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)$/;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp'};

export async function staticFile(path){
  let name=path.slice(1);
  if(name===''||name.endsWith('/'))name+='index.html';
  if(PUBLIC.test(name)&&mime[extname(name)])try{
    const file=await realpath(join(root,name));
    if(file.startsWith(await realpath(root)+sep))return new Response(await readFile(file),{headers:{'content-type':mime[extname(name)]}});
  }catch(e){if(!['ENOENT','ENOTDIR','EISDIR'].includes(e.code))throw e}
  return new Response(await readFile(join(root,'404.html')),{status:404,headers:{'content-type':mime['.html']}});
}
export async function createLocal(dir=join(root,'.local-data'),port=8787){
  await mkdir(dir,{recursive:true,mode:0o700});
  const secretFile=join(dir,'secrets.json');
  if(!existsSync(secretFile))await writeFile(secretFile,JSON.stringify({PASSWORD_PEPPER:randomBytes(32).toString('base64url'),SETUP_CODE:randomBytes(12).toString('hex')}),{mode:0o600});
  const hosts=['127.0.0.1:'+port,'localhost:'+port];
  const env={DB:createDB(join(dir,'cinema.sqlite')),ALLOWED_ORIGINS:hosts.map(h=>'http://'+h).join(),...JSON.parse(await readFile(secretFile,'utf8'))};
  async function route(request){
    const url=new URL(request.url);
    if(!hosts.includes(url.host))return new Response('Bad host',{status:400});
    if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/media/'))return cinemaApi(request,env);
    if(url.pathname==='/admin')return new Response(null,{status:301,headers:{location:'/admin/'}});
    return staticFile(url.pathname);
  }
  const server=createServer(async(req,res)=>{
    try{
      const body=['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req);
      const response=await route(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body,duplex:'half'}));
      res.writeHead(response.status,{'cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',...Object.fromEntries(response.headers)});
      if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
    }catch{if(res.headersSent)res.destroy();else{res.writeHead(400);res.end()}}
  });
  return {route,env,server,close:()=>env.DB.close()};
}

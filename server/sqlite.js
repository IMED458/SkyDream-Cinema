// The small part of the D1 interface the server uses, on top of node:sqlite.
// For local runs and tests only.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

const folder=join(import.meta.dirname,'migrations');
export function createDB(filename=':memory:'){
  const db=new DatabaseSync(filename);
  const execute=Symbol('execute');
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  db.exec('PRAGMA busy_timeout=3000');
  const files=readdirSync(folder).filter(f=>f.endsWith('.sql')).sort();
  atomic(()=>{
    for(let i=db.prepare('PRAGMA user_version').get().user_version;i<files.length;i++){
      db.exec(readFileSync(join(folder,files[i]),'utf8'));db.exec('PRAGMA user_version='+(i+1));
    }
  });
  const wrap=(stmt,values=[])=>{
    const read=()=>({success:true,results:stmt.all(...values).map(r=>({...r})),meta:{changes:0}});
    const write=()=>({success:true,results:[],meta:{changes:stmt.run(...values).changes}});
    return {
      bind:(...params)=>wrap(stmt,params),
      async first(){const row=stmt.get(...values);return row?{...row}:null},
      all:async()=>read(),run:async()=>write(),
      [execute]:()=>stmt.columns().length?read():write()
    };
  };
  return {
    prepare:sql=>wrap(db.prepare(sql)),
    // Synchronous, so other requests cannot interleave.
    batch:async list=>atomic(()=>list.map(s=>s[execute]())),
    close:()=>db.close()
  };
}

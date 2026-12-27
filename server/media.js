// Pictures live in the same database as everything else, split into rows that
// stay below the D1 row limit.
import {Buffer} from 'node:buffer';
const PART=600*1024;
export function mediaStore(db){
  return {
    async put(key,bytes,type){
      const rows=[];
      for(let at=0,part=0;at<bytes.length;at+=PART,part++){
        const data=Buffer.from(bytes.subarray(at,at+PART)).toString('base64');
        rows.push(db.prepare('INSERT INTO media(key,part,type,data) VALUES(?,?,?,?)').bind(key,part,type,data));
      }
      await db.batch(rows);
    },
    async get(key){
      const {results}=await db.prepare('SELECT type,data FROM media WHERE key=? ORDER BY part').bind(key).all();
      if(!results.length)return null;
      return {type:results[0].type,body:Buffer.concat(results.map(r=>Buffer.from(r.data,'base64')))};
    }
  };
}

export const common = {'cache-control':'private, no-store','x-content-type-options':'nosniff'};
export const json = (payload,status=200)=>Response.json(payload,{status,headers:common});
export const fail = (error,status=400,extra={})=>json({error,...extra},status);

// Reads at most `limit` bytes. Returns null when the body is larger.
export async function bytesOf(request,limit){
  if(Number(request.headers.get('content-length'))>limit)return null;
  const reader=request.body?.getReader();if(!reader)return new Uint8Array();
  const buffers=[];let size=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    if((size+=value.byteLength)>limit){await reader.cancel();return null}
    buffers.push(value);
  }
  const out=new Uint8Array(size);let pos=0;
  for(const part of buffers){out.set(part,pos);pos+=part.length}
  return out;
}
export async function jsonBody(request,limit=8192){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return null;
  const bytes=await bytesOf(request,limit);
  if(!bytes)return null;
  try{
    const value=JSON.parse(new TextDecoder().decode(bytes));
    return value&&typeof value==='object'&&!Array.isArray(value)?value:null;
  }catch{return null}
}

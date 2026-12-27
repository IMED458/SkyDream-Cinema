import {cinemaApi} from './service.js';
export default {
  fetch:(request,env)=>cinemaApi(request,env,request.headers.get('cf-connecting-ip')||'unknown')
};

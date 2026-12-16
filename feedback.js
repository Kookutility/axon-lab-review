export const MAX_COMMENT=800;
const endpoint='https://axon-lab-opinions-f7464.hxrlab.chatgpt.site';
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const encode=s=>new TextEncoder().encode(s);
export async function sealOpinion(item,text,id,receiver,rating){
 const comment=text.trim().replace(/\r\n?/g,'\n');
 if(rating!==undefined&&(item.kind==='scene'||!Number.isInteger(rating)||rating<1||rating>5))throw Error('RATING');
 if((!comment&&!rating)||comment.length>MAX_COMMENT||/[\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(comment))throw Error('COMMENT');
 const data={id,target:item.id,sha256:item.sha256,type:item.kind==='scene'?'scene':'model',comment};
 if(rating)data.rating=rating;
 const raw=encode(JSON.stringify(data));
 if(raw.length>3350)throw Error('COMMENT');
 const pub=await crypto.subtle.importKey('jwk',receiver,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),label=encode('axon-opinion-v1/'+id);
 const box=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:label},aes,raw);
 const key=await crypto.subtle.encrypt({name:'RSA-OAEP',label},pub,await crypto.subtle.exportKey('raw',aes));
 return {id,v:1,box:b64(box),key:b64(key),iv:b64(iv)};
}
async function send(path,opts={}){
 const result=await fetch(path,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),...opts});
 if(!result.ok)throw Error(result.status===429?'RATE':'UNAVAILABLE');
 return result.json();
}
export async function submitOpinion(item,text,id,rating){
 const key=await send('./opinion-key.json');
 const request=await sealOpinion(item,text,id,key,rating);
 const result=await send(endpoint+'/opinion',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
 if(result.id!==id||!['queued','saved'].includes(result.state))throw Error('UNAVAILABLE');
 return result.state;
}
export async function isSaved(id){
 const res=await send(endpoint+'/receipt/'+id);
 return res.id===id&&res.state==='saved';
}

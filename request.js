// The browser never receives a PIN verifier. Bind a short-lived proof to one
// exact request, then encrypt both together under a new random AES-GCM key.
const DOMAIN = 'AXON-Kookutility-private-request-v1';
const encode = value => new TextEncoder().encode(value);
const base64url = raw => btoa(String.fromCharCode(...new Uint8Array(raw)))
  .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random = size => crypto.getRandomValues(new Uint8Array(size));

export async function sealRequest({text,scale,pin,consent},published,now=Date.now()){
  if(consent!==true||!['s','m','l'].includes(scale)||typeof text!=='string'||!text.trim()||
     text.length>250||/\p{Cs}/u.test(text)||typeof pin!=='string'||!pin||text.includes(pin))throw Error('INPUT');
  const spki=Uint8Array.from(atob(published.spki),c=>c.charCodeAt(0));
  const subtle=crypto.subtle;
  const rsa=await subtle.importKey('spki',spki,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  if(rsa.algorithm.modulusLength!==3072)throw Error('KEY');
  const credential=await subtle.importKey('raw',encode(pin),'PBKDF2',false,['deriveKey']);
  const signing=await subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,
    salt:await subtle.digest('SHA-256',spki)},credential,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
  const message=[DOMAIN,base64url(random(24)),now,consent,scale,text.trim()];
  const mac=await subtle.sign('HMAC',signing,encode(JSON.stringify(message)));
  const raw=random(32),iv=random(12);
  const aes=await subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const wrapped=await subtle.encrypt({name:'RSA-OAEP',label:encode(DOMAIN)},rsa,raw);
  raw.fill(0);
  const plaintext=encode(JSON.stringify([...message,base64url(mac)]));
  if(plaintext.length>960)throw Error('INPUT');
  const padded=new Uint8Array(960).fill(32);padded.set(plaintext);
  const sealed=await subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(DOMAIN),tagLength:128},aes,padded);
  const url=new URL('https://github.com/Kookutility/axon-lab-review/issues/new');
  url.searchParams.set('title','AXON sealed request v1');
  url.searchParams.set('body',['AXON1',base64url(wrapped),base64url(iv),base64url(sealed)].join('.'));
  return url.href;
}

if(typeof document!=='undefined'){
  const el=id=>document.getElementById(id);
  const button=el('seal'),draft=el('draft'),status=el('status');
  const reset=()=>{draft.hidden=true;draft.removeAttribute('href');status.textContent=''};
  const fields=['scale','text','pin','consent'].map(el);
  for(const field of fields)field.addEventListener('input',reset);
  window.addEventListener('pagehide',()=>{el('pin').value='';el('text').value='';el('consent').checked=false;reset()});
  if(window.top!==window.self||!window.isSecureContext||!crypto.subtle){
    status.textContent='안전한 연결에서 이 페이지를 직접 열어 주세요.';
  }else{
    button.disabled=false;
    button.onclick=async()=>{
      reset();
      const data={scale:el('scale').value,text:el('text').value,pin:el('pin').value,consent:el('consent').checked};
      el('pin').value='';
      if(!data.consent||!data.text.trim()||!data.pin||data.text.includes(data.pin)){
        status.textContent='요청과 PIN을 따로 입력하고 전송에 동의해 주세요.';return;
      }
      button.disabled=true;fields.forEach(f=>f.disabled=true);
      try{
        const response=await fetch('./request-key.json',{cache:'no-store',credentials:'omit',redirect:'error'});
        if(!response.ok)throw Error();
        draft.href=await sealRequest(data,await response.json());
        draft.hidden=false;el('text').value='';el('consent').checked=false;
        status.textContent='아직 제출되지 않았습니다. 아래 링크에서 GitHub 이슈 작성을 완료해 주세요.';
      }catch{status.textContent='암호화에 실패했습니다. 요청을 줄이거나 잠시 후 다시 시도해 주세요.'}
      finally{data.pin='';button.disabled=false;fields.forEach(f=>f.disabled=false)}
    };
  }
}

const http=require('http'),WebSocket=require('ws');
const KEY=process.env.GEMINI_KEY,MODEL=process.env.GEMINI_MODEL,TOKEN=process.env.YEMOT_TOKEN;
const Y='https://www.call2all.co.il/ym/api/';
function wav(pcm,rate){const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
function up(p){const n=p.length>>1,o=Buffer.alloc(n*4);for(let i=0;i<n;i++){const a=p.readInt16LE(i*2),b=i+1<n?p.readInt16LE(i*2+2):a;o.writeInt16LE(a,i*4);o.writeInt16LE((a+b)>>1,i*4+2);}return o;}
function down(p){const n=Math.floor(p.length/6),o=Buffer.alloc(n*2);for(let i=0;i<n;i++){let s=0;for(let k=0;k<3;k++)s+=p.readInt16LE((i*3+k)*2);o.writeInt16LE((s/3)|0,i*2);}return o;}
function ask(pcm){return new Promise((res,rej)=>{
 const ws=new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key='+KEY);
 const out=[];const t=setTimeout(()=>{ws.close();rej(new Error('timeout'));},50000);
 ws.on('open',()=>ws.send(JSON.stringify({setup:{model:'models/'+MODEL,generationConfig:{responseModalities:['AUDIO']},systemInstruction:{parts:[{text:''+(process.env.GEMINI_PROMPT||'ענה בעברית, בקצרה ובבהירות, בשפה מדוברת.')}]}}})));
 ws.on('message',d=>{const m=JSON.parse(d.toString());
  if(m.setupComplete){ws.send(JSON.stringify({realtimeInput:{audio:{data:pcm.toString('base64'),mimeType:'audio/pcm;rate=16000'}}}));ws.send(JSON.stringify({realtimeInput:{audioStreamEnd:true}}));}
  const sc=m.serverContent;
  if(sc){((sc.modelTurn||{}).parts||[]).forEach(p=>{if(p.inlineData)out.push(Buffer.from(p.inlineData.data,'base64'));});
   if(sc.turnComplete){clearTimeout(t);ws.close();res(Buffer.concat(out));}}});
 ws.on('error',e=>{clearTimeout(t);rej(e);});});}
const REC=(id,p,tx)=>'read=t-'+tx+'=rec,no,record,/ai,'+p+id+',no,yes,no';
async function transcribe(b){const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key='+KEY,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{inlineData:{mimeType:'audio/wav',data:b.toString('base64')}},{text:process.env.STT_PROMPT||'תמלל את ההקלטה במדויק, בשפה שנאמרה. החזר רק את הטקסט המתומלל.'}]}]})});const j=await r.json();const t=(((j.candidates||[])[0]||{}).content||{}).parts;return t?t.map(p=>p.text||'').join(' ').trim():'';}
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),q=Object.fromEntries(u.searchParams);
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Content-Type','text/plain; charset=utf-8');
 if(u.pathname==='/')return res.end('ok');
 const id=(q.ApiCallId||'x').replace(/[^\w]/g,'');
 const stt=u.pathname==='/stt',P=stt?'s':'q',TX=stt?'הקלט את הדברים לתמלול, ובסיום הקש סולמית':'שאל את שאלתך, ובסיום הקש סולמית';
 if(!q.rec)return res.end(REC(id,P,TX));
 try{
  const r=await fetch(Y+'DownloadFile?token='+TOKEN+'&path='+encodeURIComponent('ivr2:/ai/'+P+id+'.wav'));
  const b=Buffer.from(await r.arrayBuffer());
  if(stt){const t=(await transcribe(b)).replace(/[^\u0590-\u05FFa-zA-Z0-9 ,]/g,' ').slice(0,1500)||'לא זוהה דיבור';console.log('stt',t);return res.end('id_list_message=t-'+t+'&'+REC(id,P,TX));}
  const pcm8=b.subarray(b.indexOf('data')+8);
  const ans=down(await ask(up(pcm8)));
  const fd=new FormData();fd.append('token',TOKEN);fd.append('path','ivr2:/ai/a'+id+'.wav');
  fd.append('upload',new Blob([wav(ans,8000)]),'a'+id+'.wav');
  const up2=await (await fetch(Y+'UploadFile',{method:'POST',body:fd})).text();
  console.log('upload',up2);
  res.end('id_list_message=f-/ai/a'+id+'&'+REC(id,P,TX));
 }catch(e){console.log(e);res.end('id_list_message=t-אירעה שגיאה, נסו שוב&'+REC(id,P,TX));}
}).listen(process.env.PORT||3000);
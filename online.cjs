'use strict';
const {spawn}=require('node:child_process');
const {createServer}=require('./backend/server.cjs');
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');
const exe=path.join(__dirname,'deploy/cloudflared.exe');
if(crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex')!=='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264')throw Error('Sai phiên bản cloudflared');
const host='127.0.0.1';
const file=path.join(__dirname,'data/online-url.txt');
async function start(){
  const existing=await fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).catch(()=>null);
  const local=existing?.ok?null:createServer().listen(3000,host);
  const tunnel=spawn(exe,['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:3001'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let online,log='';
  function output(data){
    log=(log+data).slice(-5000);
    const url=log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
    if(!online&&url){
      online=createServer({origin:url,tunnel:true});
      online.on('error',e=>{console.error(e.message);tunnel.kill()});
      online.listen(3001,host,()=>{
        fs.writeFileSync(file,url);
        console.log('Website: '+url);
      });
    }
    if(/ERR|Registered tunnel/.test(data.toString()))console.log(data.toString().slice(-450));
  }
  tunnel.stdout.on('data',output);
  tunnel.stderr.on('data',output);
  tunnel.on('exit',code=>{
    if(!online)console.error(log.slice(-600));
    if(online?.listening){online.close();fs.writeFileSync(file,'')}
    local?.close();
    process.exitCode=code||0;
  });
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>tunnel.kill());
}
start();

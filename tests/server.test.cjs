const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createServer}=require('../backend/server.cjs');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');

test('HTTP accounts, private workspaces and restart',async t=>{
  const dir=fs.mkdtempSync(path.join(__dirname,'test-db-'));
  let server,origin;
  async function start(){
    server=createServer({dir}).listen(0,'127.0.0.1');
    await once(server,'listening');
    origin='http://127.0.0.1:'+server.address().port;
  }
  const close=()=>new Promise(resolve=>server.close(resolve));
  t.after(async()=>{
    if(server?.listening)await close();
    fs.rmSync(dir,{recursive:true,force:true});
  });
  await start();
  function client(){
    let cookie='',id='';
    return async (route,data,status=200,source=origin)=>{
      const res=await fetch(origin+'/api/'+route,{
        method:!data?'GET':route==='workspace'?'PUT':'POST',
        headers:{Origin:source,Cookie:cookie,'Content-Type':'application/json','X-Account-Id':id},
        body:data?JSON.stringify(data):undefined
      });
      const result=await res.json();
      assert.equal(res.status,status,route+' '+(result.error||''));
      if(res.headers.has('set-cookie')){
        assert.match(res.headers.get('set-cookie'),/HttpOnly/);
        cookie=res.headers.get('set-cookie').split(';')[0];id=result.id||'';
      }
      return result;
    };
  }
  const admin=client(),operator=client(),second=client();
  for(const file of ['/data/setup.key','/ga.sqlite','/backend/server.cjs','/legacy/index.html'])
    assert.equal((await fetch(origin+file)).status,404);
  assert.match(await (await fetch(origin)).text(),/accounts.js/);
  await admin('workspace',null,401);
  const details={username:'admin',name:'Quản trị',password:randomUUID()};
  await admin('setup',details,403);
  const key=fs.readFileSync(path.join(dir,'setup.key'),'utf8');
  await admin('setup',{...details,key},403,'https://invalid.example');
  assert.equal((await admin('setup',{...details,key})).role,'admin');
  await second('setup',{...details,key},403);
  assert.equal(fs.existsSync(path.join(dir,'setup.key')),false);
  const credentials={name:'Ban tổ chức',username:'operator',password:randomUUID(),role:'admin'};
  const user=await admin('users',credentials);
  assert.equal(user.role,'operator');assert.ok(!('password' in user));
  await admin('users',{...credentials,username:'OPERATOR'},409);
  await operator('login',credentials);
  await operator('workspace');
  await operator('login-history',null,403);
  await operator('users/reset',{id:user.id,password:randomUUID()},403);
  const password=credentials.password;
  await operator('password',{old:password,password:randomUUID()},403);
  await admin('password',{old:details.password,password:randomUUID()});
  await operator('users',null,403);
  await operator('users',credentials,403);
  await second('login',{...credentials,password});
  const history=await admin('login-history');
  assert.deepEqual(history.items.map(row=>row.username),['operator','operator']);
  assert.equal((await admin('login-history?before='+history.items[0].id)).items.length,1);
  assert.ok(user.createdAt);
  const original=await operator('workspace');
  const tour=original.state.tournaments[0];
  tour.name='Giải kiểm thử';
  tour.teams=['A','B'].map((name,i)=>({id:name,name,owner:name,birds:[{id:'b'+i,ring:String(i),weight:2050+i*30}]}));
  tour.matches=[{id:'m',a:'b0',b:'b1',result:null}];
  tour.teams[1].name=' a ';
  await operator('workspace',original,422);
  tour.teams[1].name='B';tour.teams[1].owner='A';
  await operator('workspace',original,422);
  tour.teams[1].owner='B';tour.teams[1].birds[0].weight++;
  await operator('workspace',original,422);
  tour.teams[1].birds[0].weight--;
  assert.equal((await operator('workspace',original)).revision,1);
  await second('workspace',original,409);
  assert.equal((await admin('workspace')).revision,0);
  await close();await start();
  assert.equal((await second('workspace')).state.tournaments[0].name,tour.name);
  await operator('users/kick',{id:user.id},403);
  await admin('users/kick',{id:user.id});
  await operator('workspace',null,401);
  await second('workspace',null,401);
  await second('login',{...credentials,password});
  await admin('users/status',{id:user.id,enabled:false});
  await operator('workspace',null,401);
  await second('login',{...credentials,password},401);
  await admin('users/status',{id:user.id,enabled:true});
  await second('login',{...credentials,password});
  const replacement=randomUUID();
  await admin('users/reset',{id:user.id,password:replacement});
  await second('workspace',null,401);
  await second('login',credentials,401);
  await second('login',{...credentials,password:replacement});
  assert.equal((await second('workspace')).revision,1);
  await admin('logout',{});
  await admin('users',null,401);
});

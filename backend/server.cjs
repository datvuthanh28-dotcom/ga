'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const {DatabaseSync}=require('node:sqlite');
const {initial,validate}=require('./workspace.cjs');
const derive=promisify(crypto.scrypt);
const random=()=>crypto.randomBytes(32).toString('hex');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const ttl=12*3600;
const files=new Set(['index.html','app.js','accounts.js','access-ui.js','rules.js','styles.css']);
function ensure(ok,status,message){
  if(!ok) throw Object.assign(Error(message),{status});
}
async function hash(password,salt=random()){
  ensure(typeof password==='string' && password.length>=10 && password.length<=128,400,'Mật khẩu cần 10–128 ký tự.');
  const derived=await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return salt+'.'+derived.toString('hex');
}
async function verify(password,encoded){
  const candidate=await hash(password,encoded.split('.')[0]);
  return crypto.timingSafeEqual(Buffer.from(candidate),Buffer.from(encoded));
}
function publicUser(user){
  if(!user) return null;
  const {id,name,username,role,enabled,createdAt,lastLogin}=user;
  return {id,name,username,role,enabled:!!enabled,createdAt,lastLogin};
}
async function body(req){
  ensure(req.headers['content-type']?.split(';')[0]==='application/json',415,'Cần gửi JSON.');
  const chunks=[];let bytes=0;
  for await(const chunk of req){
    bytes+=chunk.length;
    ensure(bytes<=10*1024*1024,413,'Dữ liệu vượt 10 MB.');
    chunks.push(chunk);
  }
  let data;
  try{data=JSON.parse(Buffer.concat(chunks))}catch{}
  ensure(data && typeof data==='object' && !Array.isArray(data),400,'JSON không hợp lệ.');
  return data;
}

function createServer({dir=path.resolve(__dirname,'../data'),origin='',tunnel=false}={}){
  if(tunnel&&!origin.startsWith('https://'))throw Error('HTTPS required');
  const secure=origin.startsWith('https://');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(dir,'ga.sqlite'));
  db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
  const get=(sql,...params)=>db.prepare(sql).get(...params);
  const run=(sql,...params)=>db.prepare(sql).run(...params);
  // Upgrade existing databases without discarding accounts or workspaces.
  if(!db.prepare("PRAGMA table_info(users)").all().some(c=>c.name==='createdAt')){
    db.exec('ALTER TABLE users ADD COLUMN createdAt INTEGER');
  }
  run('UPDATE users SET mustChangePassword=0 WHERE mustChangePassword<>0');
  const configured=()=>!!get("SELECT 1 FROM users WHERE role='admin'");
  const setupFile=path.join(dir,'setup.key');
  if(!configured()&&!fs.existsSync(setupFile)) fs.writeFileSync(setupFile,random(),{flag:'wx',mode:0o600});
  const attempts=new Map();
  function throttle(key,max){
    const now=Date.now();
    let window=attempts.get(key);
    if(!window || window.end<=now){
      for(const [k,v] of attempts) if(v.end<=now) attempts.delete(k);
      window={end:now+60000,count:0};attempts.set(key,window);
    }
    ensure(++window.count<=max,429,'Thử lại sau một phút.');
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  async function handle(req,res){
    const route=req.url.split('?')[0],method=req.method;
    const send=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value))};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','same-origin');
    if(!route.startsWith('/api/')){
      const file=route==='/'?'index.html':route.slice(1);
      ensure(method==='GET'&&files.has(file),404,'Không tìm thấy.');
      const type={'.js':'text/javascript','.html':'text/html','.css':'text/css'}[path.extname(file)];
      res.setHeader('Content-Type',type+'; charset=utf-8');
      return res.end(fs.readFileSync(path.join(__dirname,'../frontend',file)));
    }
    const expected=origin||'http://'+req.headers.host;
    ensure(origin || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host),403,'Host không hợp lệ.');
    if(method!=='GET') ensure(req.headers.origin===expected,403,'Nguồn truy cập không hợp lệ.');
    const cookie=req.headers.cookie?.match(/(?:^|;\s*)ga_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
    const token=digest(cookie);
    function session(){
      return get('SELECT u.* FROM users u JOIN sessions s ON u.id=s.userId WHERE s.tokenHash=? AND s.expires>? AND u.enabled=1',token,Date.now());
    }
    const setCookie=value=>res.setHeader('Set-Cookie','ga_session='+value+'; HttpOnly; Path=/; SameSite=Strict; Max-Age='+(value?ttl:0)+(secure?'; Secure':''));
    function signIn(id){
      const value=random();
      run('DELETE FROM sessions WHERE tokenHash=? OR expires<=?',token,Date.now());
      run('INSERT INTO sessions VALUES(?,?,?)',digest(value),id,Date.now()+ttl*1000);
      setCookie(value);
      send(publicUser(get('SELECT * FROM users WHERE id=?',id)));
    }
    const action=method+' '+route;
    if(action==='GET /api/health')return send({ok:!!get('SELECT 1')});
    if(action==='GET /api/session')return send({configured:tunnel||configured(),account:publicUser(session())});
    if(tunnel&&action==='POST /api/setup')return ensure(false,403,'Chỉ khởi tạo trên máy chủ.');
    const data=method==='GET'?{}:await body(req);
    if(action==='POST /api/logout'){
      run('DELETE FROM sessions WHERE tokenHash=?',token);setCookie('');return send({ok:true});
    }
    const username=String(data.username||'').trim().toLowerCase();
    const ip=(tunnel?req.headers['cf-connecting-ip']:origin && req.headers['x-real-ip']) || req.socket.remoteAddress;
    if(action==='POST /api/login'){
      throttle('ip:'+ip,40);throttle('login:'+ip+':'+username.slice(0,32),8);
      const user=get('SELECT * FROM users WHERE username=?',username);
      const ok=await verify(data.password,user?.password||random()+'.'+'0'.repeat(128));
      ensure(ok&&user&&get('SELECT 1 FROM users WHERE id=? AND enabled=1 AND password=?',user.id,user.password),401,'Sai thông tin đăng nhập hoặc tài khoản đã bị khoá.');
      const loggedAt=Date.now();
      transaction(()=>{
        run('UPDATE users SET lastLogin=? WHERE id=?',loggedAt,user.id);
        run('INSERT INTO login_history(userId,loggedAt) VALUES(?,?)',user.id,loggedAt);
      });
      return signIn(user.id);
    }
    const user=session();
    function requireUser(){
      ensure(user && session()?.id===user.id,401,'Phiên đã hết hạn. Vui lòng đăng nhập lại.');
      ensure(req.headers['x-account-id']===user.id,409,'Tài khoản đã đổi. Hãy tải lại trang.');
    }
    function requireAdmin(){
      requireUser();
      ensure(user.role==='admin',403,'Chỉ quản trị có quyền thực hiện thao tác này.');
    }
    const setup=action==='POST /api/setup';
    if(setup||action==='POST /api/users'){
      if(setup){
        throttle('setup:'+ip,10);
        ensure(!configured() && data.key===fs.readFileSync(setupFile,'utf8').trim(),403,'Mã khởi tạo sai hoặc đã sử dụng.');
      }else requireAdmin();
      const name=typeof data.name==='string'?data.name.trim():'';
      ensure(/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)&&name&&name.length<=60,400,'Tên hiển thị tối đa 60 ký tự. Tên đăng nhập dài 3–32 ký tự, dùng chữ Latin, số, dấu chấm, gạch ngang hoặc gạch dưới.');
      const password=await hash(data.password),id=crypto.randomUUID();
      if(!setup) requireAdmin();
      ensure(!setup||!configured(),409,'Đã có quản trị.');
      ensure(!get('SELECT 1 FROM users WHERE username=?',username),409,'Tên đăng nhập đã tồn tại.');
      transaction(()=>{
        run('INSERT INTO users(id,username,name,role,password,mustChangePassword,createdAt) VALUES(?,?,?,?,?,0,?)',id,username,name,setup?'admin':'operator',password,Date.now());
        run('INSERT INTO workspaces VALUES(?,0,?)',id,JSON.stringify(initial()));
      });
      if(setup){fs.unlinkSync(setupFile);return signIn(id)}
      return send(publicUser(get('SELECT * FROM users WHERE id=?',id)));
    }
    requireUser();
    if(action==='POST /api/password'){
      requireAdmin();
      throttle('password:'+user.id,8);
      ensure(await verify(data.old,user.password),400,'Mật khẩu hiện tại chưa đúng.');
      ensure(data.old!==data.password,400,'Chọn mật khẩu mới khác mật khẩu cũ.');
      const password=await hash(data.password);
      requireAdmin();
      transaction(()=>{
        run('UPDATE users SET password=?,mustChangePassword=0 WHERE id=?',password,user.id);
        run('DELETE FROM sessions WHERE userId=?',user.id);
      });
      return signIn(user.id);
    }
    if(action==='GET /api/login-history'){
      requireAdmin();
      const before=new URL(req.url,'http://localhost').searchParams.get('before');
      const cursor=before===null?Number.MAX_SAFE_INTEGER:Number(before);
      ensure(Number.isSafeInteger(cursor)&&cursor>0,400,'Trang không hợp lệ.');
      const rows=db.prepare(`SELECT h.id,h.loggedAt,u.name,u.username FROM login_history h
        JOIN users u ON u.id=h.userId WHERE h.id<? ORDER BY h.id DESC LIMIT 51`).all(cursor);
      return send({items:rows.slice(0,50),next:rows.length>50?rows[49].id:null});
    }
    if(action==='GET /api/users'){
      requireAdmin();return send(db.prepare('SELECT * FROM users ORDER BY rowid').all().map(publicUser));
    }
    if(action==='POST /api/users/kick'){
      requireAdmin();
      ensure(typeof data.id==='string'&&get("SELECT 1 FROM users WHERE id=? AND role='operator'",data.id),404,'Không tìm thấy tài khoản khách.');
      run('DELETE FROM sessions WHERE userId=?',data.id);
      return send({ok:true});
    }
    if(action==='POST /api/users/reset'||action==='POST /api/users/status'){
      requireAdmin();
      ensure(typeof data.id==='string'&&get("SELECT 1 FROM users WHERE id=? AND role='operator'",data.id),404,'Không tìm thấy người dùng.');
      const reset=route.endsWith('/reset');
      const password=reset?await hash(data.password):null;
      ensure(reset||typeof data.enabled==='boolean',400,'Thiếu trạng thái.');
      requireAdmin();
      transaction(()=>{
        if(reset)run('UPDATE users SET password=?,mustChangePassword=0 WHERE id=?',password,data.id);
        else run('UPDATE users SET enabled=? WHERE id=?',Number(data.enabled),data.id);
        run('DELETE FROM sessions WHERE userId=?',data.id);
      });
      return send(publicUser(get('SELECT * FROM users WHERE id=?',data.id)));
    }
    if(action==='GET /api/workspace'){
      const row=get('SELECT * FROM workspaces WHERE userId=?',user.id);
      return send({revision:row.revision,state:JSON.parse(row.document)});
    }
    if(action==='PUT /api/workspace'){
      ensure(Number.isSafeInteger(data.revision),400,'Thiếu phiên bản.');
      const state=validate(data.state);
      const result=run('UPDATE workspaces SET document=?,revision=revision+1 WHERE userId=? AND revision=?',JSON.stringify(state),user.id,data.revision);
      ensure(result.changes,409,'Máy khác vừa cập nhật. Hãy tải lại trang trước khi sửa tiếp.');
      return send({revision:data.revision+1,state});
    }
    ensure(false,404,'Không tìm thấy API.');
  }
  const server=http.createServer((req,res)=>handle(req,res).catch(e=>{
    if(!e.status)console.error(e.code||e.name);
    res.writeHead(e.status||500,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify({error:e.status?e.message:'Máy chủ gặp lỗi.'}));
  }));
  server.on('close',()=>db.close());
  return server;
}
module.exports={createServer};
if(require.main===module){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3000);
  const origin=process.env.PUBLIC_ORIGIN||'';
  if(host!=='127.0.0.1'&&!/^https:\/\/[^/]+$/.test(origin)) throw Error('Cần PUBLIC_ORIGIN dạng https://ten-mien khi chạy sau proxy.');
  const server=createServer({origin});
  server.listen(port,host,()=>console.log('Đấu Trường '+(origin||'http://'+host+':'+port)));
  process.on('SIGTERM',()=>server.close());
}

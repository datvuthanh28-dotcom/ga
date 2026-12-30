const {DatabaseSync,backup}=require('node:sqlite');
const path=require('node:path');
const fs=require('node:fs');
const dir=path.resolve(__dirname,'../data');
const db=new DatabaseSync(path.join(dir,'ga.sqlite'),{readOnly:true});
const out=path.join(dir,'backups','ga-'+Date.now()+'.sqlite');
fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
backup(db,out).then(()=>console.log(out)).finally(()=>db.close());

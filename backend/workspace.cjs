const {randomUUID}=require('node:crypto');
const {key,clean,pairReason,migrate}=require('../frontend/rules.js');

function initial(){
  const id=randomUUID();
  return migrate({version:1,currentId:id,tournaments:[{id,name:'Giải đầu tiên',
    date:new Date().toISOString().slice(0,10),location:'',birdsPerTeam:1,status:'upcoming',
    teams:[],matches:[],activity:[]}]});
}

function check(ok,message='Dữ liệu giải không hợp lệ.'){
  if(!ok) throw Object.assign(Error(message),{status:422});
}
function unique(set,value,message){
  check(!set.has(value),message);
  set.add(value);
}
function id(value){
  check(typeof value==='string' && /^[a-zA-Z0-9_:-]{1,120}$/.test(value));
  return value;
}
function label(value,max){
  check(typeof value==='string' && clean(value).length && value.length<=max);
  return clean(value);
}

function validate(data){
  check(data?.version===1 && Array.isArray(data.tournaments) && data.tournaments.length);
  const ids=new Set();
  for(const t of data.tournaments){
    unique(ids,id(t?.id));
    t.name=label(t.name,200);
    check(typeof t.location==='string' && typeof t.date==='string' && /^\d{4}-\d\d-\d\d$/.test(t.date));
    check(['active','upcoming','finished'].includes(t.status));
    check([t.teams,t.matches,t.activity].every(Array.isArray));
    for(const event of t.activity) check(typeof event?.text==='string' && typeof event.icon==='string' && Number.isFinite(event.time));
    const names=new Set(),teams=new Set(),rings=new Set(),birds=new Map(),used=new Set(),matches=new Set();
    for(const team of t.teams){
      unique(teams,id(team?.id));
      team.name=label(team.name,60);
      team.owner=label(team.owner,60);
      if(team.ownerId) id(team.ownerId);
      unique(names,key(team.name),'Tên đội đã có trong giải.');
      check(['','sage','blue','purple','rose','sand'].includes(team.color||''));
      check(Array.isArray(team.birds) && team.birds.length);
      for(const bird of team.birds){
        check(!birds.has(id(bird?.id)));
        bird.ring=label(bird.ring,30);
        unique(rings,key(bird.ring),'Số vòng chân đã có trong giải.');
        check(Number.isInteger(bird.weight) && bird.weight>0 && bird.weight<=10000,'Cân nặng không hợp lệ.');
        birds.set(bird.id,{...bird,team});
      }
    }
    for(const m of t.matches){
      unique(matches,id(m?.id));
      const reason=pairReason(birds.get(m.a),birds.get(m.b));
      check(!reason,reason?.text);
      unique(used,m.a);unique(used,m.b);
      check([null,'a','b','draw','cancel'].includes(m.result));
    }
    // Derive the owner registry from team records, never trust a submitted registry.
    t.owners=[];
    for(const team of t.teams) delete team.ownerId;
  }
  check(ids.has(data.currentId));
  return migrate(data);
}
module.exports={initial,validate};

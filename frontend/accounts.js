(function(root){
  'use strict';
  let account=null,configured=true,users=[];
  async function request(path,data,method=data?'POST':'GET'){
    const headers={};
    if(account) headers['X-Account-Id']=account.id;
    if(data) headers['Content-Type']='application/json';
    let response,result;
    try{
      response=await fetch('/api/'+path,{method,headers,body:JSON.stringify(data),cache:'no-store'});
      result=await response.json();
    }catch{throw Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.')}
    if(!response.ok){
      if(response.status===401 && account) expire();
      throw Error(result.error||'Máy chủ từ chối yêu cầu.');
    }
    return result;
  }
  function expire(){
    account=null;users=[];
    window.dispatchEvent(new Event('session-expired'));
  }
  async function authorize(path,data){
    account=await request(path,data);
    configured=true;
    return account;
  }
  async function update(path,data){
    const saved=await request(path,data);
    users=users.filter(u=>u.id!==saved.id).concat(saved);
    return saved;
  }
  class AccountStore {
    async init(){
      const session=await request('session');
      configured=session.configured;account=session.account;
    }
    current(){return account}
    configured(){return configured}
    requireAdmin(){if(account?.role!=='admin') throw Error('Chỉ quản trị có quyền này.')}
    async refresh(){this.requireAdmin();users=await request('users')}
    list(){this.requireAdmin();return users}
    bootstrap(data){return authorize('setup',data)}
    login(username,password){return authorize('login',{username,password})}
    history(before){this.requireAdmin();return request('login-history'+(before?'?before='+before:''))}
    changePassword(old,password){this.requireAdmin();return authorize('password',{old,password})}
    create(data){return update('users',data)}
    setEnabled(id,enabled){return update('users/status',{id,enabled})}
    kick(id){this.requireAdmin();return request('users/kick',{id})}
    resetPassword(id,password){return update('users/reset',{id,password})}
    async logout(){await request('logout',{});account=null;users=[]}
  }
  root.TournamentAccounts={AccountStore,request};
})(globalThis);

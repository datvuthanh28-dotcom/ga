(function(root){
  'use strict';
  const $=selector=>document.querySelector(selector);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=(name)=>root.icon?.(name)||'';
  let store, callbacks, message='';
  const button=(label,action,classes='',extra='')=>`<button type="button" class="btn ${classes}" data-auth-action="${action}" ${extra}>${label}</button>`;
  function current(){try{return store?.current()||null;}catch{return null;}}
  function allowed(){const account=current();return !!account;}
  function error(text){const el=$('#auth-error')||$('#account-form-error');if(el){el.textContent=text;el.hidden=false;el.focus();}else root.toast?.(text,true);}
  function passwordField(id,label,autocomplete='new-password'){return `<div class="field"><label for="${id}">${label}</label><div class="password-input"><input id="${id}" name="${id}" type="password" minlength="10" maxlength="128" autocomplete="${autocomplete}" required><button type="button" data-auth-action="reveal-password" data-target="${id}" aria-label="Hiện ${label.toLowerCase()}" aria-pressed="false">${icon('eye')}</button></div></div>`;}
  function gate(){
    const account=current();let setup=false;
    try{setup=!store.configured();}catch(e){message=e.message;}
    $('.app-shell').hidden=true;$('#access-root').hidden=false;
    const title=setup?'Thiết lập quản trị':'Chào mừng trở lại';
    $('#access-root').innerHTML=`<div class="access-layout"><aside class="access-story"><a class="access-brand" href="#">${icon('feather')}<span>ĐẤU TRƯỜNG<small>TOURNAMENT MANAGER</small></span></a><div class="access-story-body"><p class="access-eyebrow">MỖI GIẢI ĐẤU, MỘT KHỞI ĐẦU CHỈN CHU</p><h1>Giải đấu trong tầm tay.<br> Quyền truy cập<br><em>do anh quyết định.</em></h1><p>Đăng ký đội, ghép cặp và theo dõi kết quả trong cùng một không gian.</p><div class="access-steps"><span><b>01</b> Quản trị cấp tài khoản</span><span><b>02</b> Người dùng đăng nhập</span><span><b>03</b> Bắt đầu quản lý giải</span></div></div><div class="access-story-foot">${icon('shield')}Khác đội · Khác chủ · Chênh tối đa 30 g</div></aside><section class="access-main"><div class="access-top"><span class="badge orange">Đấu Trường</span><span>Truy cập theo tài khoản được cấp</span></div><div class="access-form-wrap"><span class="access-lock">${icon('lock')}</span><p class="access-eyebrow">${setup?'LẦN ĐẦU SỬ DỤNG':'ĐĂNG NHẬP KHÔNG GIAN CỦA ANH'}</p><h2>${title}</h2><p class="access-description">${setup?'Nhập mã trong file data/setup.key trên máy chủ để tạo quản trị viên đầu tiên.':'Dùng tên đăng nhập và mật khẩu quản trị đã cấp. Không có đăng ký tự do.'}</p><form id="${setup?'setup-account-form':'login-form'}" novalidate><div id="auth-error" class="access-error" role="alert" tabindex="-1" ${message?'':'hidden'}>${esc(message)}</div><div class="field"><label for="login-username">Tên đăng nhập</label><input id="login-username" name="username" type="text" autocomplete="username" required minlength="3" maxlength="32" placeholder="${setup?'Ví dụ: quantri':'Tên đăng nhập được cấp'}" autocapitalize="none" spellcheck="false"></div>${setup?'<div class="field"><label for="setup-key">Mã khởi tạo</label><input type="password" id="setup-key" autocomplete="off" required></div><div class="field"><label for="account-display-name">Tên hiển thị</label><input id="account-display-name" name="displayName" autocomplete="name" maxlength="60" required placeholder="Tên của anh hoặc ban tổ chức"></div>':''}${passwordField('login-password',setup?'Mật khẩu quản trị':'Mật khẩu',setup?'new-password':'current-password')}${setup?passwordField('confirm-password','Nhập lại mật khẩu'):''}<p class="access-password-hint">${setup?'Mật khẩu từ 10 đến 128 ký tự.':'Tài khoản hoặc mật khẩu chưa được cấp? Liên hệ người quản trị.'}</p><button type="submit" class="btn primary access-submit">${setup?'Tạo tài khoản quản trị':'Đăng nhập'} ${icon('arrow')}</button></form><div class="access-approval-note">${icon('shield')}<span>Chỉ tài khoản do quản trị cấp mới được sử dụng.<small>Dữ liệu được lưu trên máy chủ.</small></span></div></div><p class="access-bottom">Đấu Trường · Chuyên nghiệp từ từng trận đấu.</p></section></div>`;
    message='';
  }
  function decorateShell(){const a=current();if(!a)return;$('#accounts-nav').hidden=a.role!=='admin';const profile=$('#profile-button');profile.innerHTML=`<span class="profile-avatar">${esc(initials(a.name))}</span><span>${esc(a.name)}<small>${a.role==='admin'?'Quản trị hệ thống':'Tài khoản được cấp'}</small></span>${icon('chevrons')}`;$('.small-avatar').textContent=initials(a.name);$('.small-avatar').title=a.name;}
  function initials(name){return String(name).split(/\s+/).slice(-2).map(s=>s[0]||'').join('').toUpperCase();}
  async function enter(account){await callbacks.onLogin(account);$('#access-root').hidden=true;$('#access-root').innerHTML='';$('.app-shell').hidden=false;decorateShell();}
  function clearScreen(text=''){$('#app-dialog').open&&root.closeDialog(true);callbacks.onLogout();message=text;gate();}
  function roleBadge(a){return a.role==='admin'?'<span class="badge orange">Quản trị</span>':'<span class="badge">Người dùng</span>';}
  function date(time){return time?new Date(time).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Chưa đăng nhập';}
  function renderAccounts(){
    if(current()?.role!=='admin'){callbacks.onHome();return;}
    const accounts=store.list(),operators=accounts.filter(a=>a.role!=='admin');
    $('#breadcrumb-current').textContent='Quản lý tài khoản';
    $('#page-content').innerHTML=`<div class="page-heading"><div><p class="eyebrow">QUYỀN TRUY CẬP</p><div class="heading-title"><h1>Tài khoản được cấp</h1><span class="badge orange">Chỉ quản trị</span></div><div class="heading-meta">Anh tạo tài khoản và cấp mật khẩu. Người dùng không tự đăng ký.</div></div>${button(icon('plus')+' Cấp tài khoản','new-account','primary')}</div><div class="metric-grid account-metrics"><div class="metric-card"><div class="metric-top">Tài khoản người dùng ${icon('users')}</div><div class="metric-value">${operators.length}<small>tài khoản</small></div><div class="metric-foot">Được quản trị cấp quyền</div></div><div class="metric-card"><div class="metric-top">Đang được sử dụng ${icon('checkCircle')}</div><div class="metric-value">${operators.filter(a=>a.enabled).length}<small>tài khoản</small></div><div class="metric-foot">Có thể đăng nhập</div></div><div class="metric-card"><div class="metric-top">Đã khoá ${icon('lock')}</div><div class="metric-value">${operators.filter(a=>!a.enabled).length}<small>tài khoản</small></div><div class="metric-foot">Giữ lại dữ liệu, ngừng truy cập</div></div></div><div class="alert account-info">${icon('shield')}<div><strong>Quản trị giữ quyền cấp và thu hồi truy cập</strong>Mỗi tài khoản có không gian giải riêng trên máy chủ. Chủ gà trong giải là thông tin đăng ký, không phải tài khoản đăng nhập.</div></div><section class="panel"><div class="panel-header"><div><h2>Danh sách tài khoản <span class="panel-title-count">${accounts.length}</span></h2><p>Mật khẩu đã cấp không được hiển thị lại; dùng Đặt lại mật khẩu khi cần.</p></div>${button('Lịch sử đăng nhập','login-history','small')}</div><div class="table-scroll"><table class="accounts-table"><thead><tr><th>NGƯỜI DÙNG</th><th>TÊN ĐĂNG NHẬP</th><th>VAI TRÒ</th><th>TRẠNG THÁI</th><th>ĐĂNG NHẬP GẦN NHẤT</th><th>THAO TÁC</th></tr></thead><tbody>${accounts.map(a=>`<tr><td><div class="team-cell"><span class="team-avatar ${a.role==='admin'?'':'blue'}">${esc(initials(a.name))}</span><span>${esc(a.name)}<small>${a.createdAt?'Cấp ngày '+new Date(a.createdAt).toLocaleDateString('vi-VN'):''}</small></span></div></td><td><span class="account-username">${esc(a.username)}</span></td><td>${roleBadge(a)}</td><td><span class="badge ${a.enabled?'green':'red'}">${a.enabled?'Đang hoạt động':'Đã khoá'}</span></td><td class="subtle">${date(a.lastLogin)}</td><td>${a.role==='admin'?'<span class="subtle">Tài khoản của anh</span>':`<div class="account-row-actions">${button('Đặt lại mật khẩu','reset-account','small',`data-account-id="${a.id}"`)}${button(a.enabled?'Khoá':'Mở khoá','toggle-account',`small ${a.enabled?'danger':''}`,`data-account-id="${a.id}"`)}</div>`}</td></tr>`).join('')}</tbody></table></div>${operators.length?'':`<div class="accounts-empty">${icon('key')}<p>Chưa có tài khoản người dùng. Cấp tài khoản đầu tiên để bắt đầu.</p>${button('Cấp tài khoản','new-account','primary')}</div>`}</section>`;
  }
  async function historyDialog(before){
    const {items,next}=await store.history(before);
    if(!current()||current().role!=='admin')return;
    const rows=items.map(row=>`<tr><td>${esc(row.name)}<br><small>${esc(row.username)}</small></td><td>${new Date(row.loggedAt).toLocaleString('vi-VN')}</td></tr>`).join('');
    const body=rows?`<div class="table-scroll"><table><thead><tr><th>Tài khoản</th><th>Thời gian</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p>Chưa có lượt đăng nhập nào.</p>';
    const controls=(before?button('Mới nhất','login-history','small'):'')+(next?button('Xem cũ hơn','login-history','small','data-before="'+next+'"'):'');
    root.openDialog('Lịch sử đăng nhập','Các lần đăng nhập thành công theo giờ trên thiết bị của anh.',body,controls+button('Đóng','close-account-form','primary'));
  }
  function openProfile(){const a=current();if(!a)return;root.openDialog('Tài khoản của anh','Thông tin truy cập được quản trị cấp.',`<div class="profile-details"><span class="profile-avatar">${esc(initials(a.name))}</span><div><strong>${esc(a.name)}</strong><p>${esc(a.username)} · ${a.role==='admin'?'Quản trị hệ thống':'Người dùng'}</p></div></div><div class="alert" style="margin:20px 0 0">${icon('shield')}<span>${a.role==='admin'?'Anh được cấp, khoá và đặt lại mật khẩu cho người dùng.':'Anh có thể quản lý giải của mình. Liên hệ quản trị để đổi mật khẩu.'}</span></div>`,`${a.role==='admin'?button('Đổi mật khẩu','change-password'):''}${button('Đăng xuất','logout','primary')}`);}
  function accountForm(id){store.requireAdmin();const a=id?store.list().find(a=>a.id===id):null;if(id&&(!a||a.role==='admin'))throw Error('Không thể đặt lại tài khoản này.');root.openDialog(a?'Đặt lại mật khẩu':'Cấp tài khoản sử dụng',a?'Người dùng sẽ phải đăng nhập lại bằng mật khẩu mới.':'Tạo tài khoản rồi giao tên đăng nhập và mật khẩu cho người được sử dụng.',`<div id="account-form-error" class="access-error" role="alert" tabindex="-1" hidden></div>${a?`<div class="signed-in-as">${icon('users')}<strong>${esc(a.name)}</strong> · ${esc(a.username)}</div>`:`<div class="field"><label for="user-display-name">Tên hiển thị *</label><input id="user-display-name" name="displayName" required maxlength="60" placeholder="Ví dụ: Ban tổ chức Bình Minh"></div><div class="field"><label for="user-username">Tên đăng nhập *</label><input id="user-username" name="username" required minlength="3" maxlength="32" autocapitalize="none" autocomplete="off" placeholder="Ví dụ: binhminh"></div>`}${passwordField('issued-password',a?'Mật khẩu mới *':'Mật khẩu được cấp *')}<div class="generated-password-action">${button(icon('key')+' Tạo mật khẩu ngẫu nhiên','generate-password','small')}</div>${passwordField('issued-confirm','Nhập lại mật khẩu *')}<p class="modal-hint">Người dùng đăng nhập trực tiếp bằng mật khẩu này. Chỉ quản trị được thay đổi mật khẩu.</p>`,`${button('Huỷ','close-account-form')}<button type="submit" class="btn primary">${icon('check')}${a?'Lưu mật khẩu mới':'Tạo & cấp tài khoản'}</button>`,a?'reset-account-form':'create-account-form');$('#'+(a?'reset-account-form':'create-account-form')).dataset.accountId=id||'';$('#app-dialog').classList.add('access-dialog');}
  function changePasswordForm(){store.requireAdmin();root.openDialog('Đổi mật khẩu','Mật khẩu mới cần khác mật khẩu hiện tại.',`<div id="account-form-error" class="access-error" role="alert" tabindex="-1" hidden></div>${passwordField('current-password','Mật khẩu hiện tại','current-password')}${passwordField('personal-password','Mật khẩu mới')}${passwordField('personal-confirm','Nhập lại mật khẩu mới')}`,`${button('Huỷ','close-account-form')}<button type="submit" class="btn primary">Lưu mật khẩu</button>`,'personal-password-form');$('#app-dialog').classList.add('access-dialog');}
  function receipt(a,password){root.openDialog('Đã cấp quyền truy cập',`Tài khoản ${esc(a.username)} đã sẵn sàng.`,`<div class="receipt-check">${icon('checkCircle')}</div><div class="field"><label for="receipt-user">Tên đăng nhập</label><input id="receipt-user" readonly value="${esc(a.username)}"></div><div class="field"><label for="receipt-password">Mật khẩu vừa cấp</label><div class="password-input"><input id="receipt-password" type="password" readonly data-issued-secret value="${esc(password)}"><button type="button" data-auth-action="reveal-password" data-target="receipt-password" aria-label="Hiện mật khẩu vừa cấp" aria-pressed="false">${icon('eye')}</button></div></div><p class="modal-hint">Anh lưu thông tin này để giao cho người sử dụng. Đóng cửa sổ sẽ xoá mật khẩu khỏi phần hiển thị; danh sách tài khoản chỉ cho phép đặt lại mật khẩu.</p>`,`${button('Sao chép thông tin cấp','copy-account')}${button('Hoàn tất','close-account-form','primary')}`);$('#app-dialog').classList.add('access-dialog');}
  async function submit(event){
    const form=event.target,forms=['setup-account-form','login-form','create-account-form','reset-account-form','personal-password-form'];if(!forms.includes(form.id))return;
    event.preventDefault();if(form.dataset.busy)return;
    const submit=form.querySelector('[type="submit"]'),oldText=submit.innerHTML;form.dataset.busy='true';submit.disabled=true;submit.textContent='Đang xử lý…';
    try{
      const value=id=>$('#'+id)?.value||'';
      if(form.id==='setup-account-form'){if(value('login-password')!==value('confirm-password'))throw Error('Hai mật khẩu chưa khớp.');const a=await store.bootstrap({key:value('setup-key').trim(),username:value('login-username'),name:value('account-display-name'),password:value('login-password')});await enter(a);}
      else if(form.id==='login-form'){const a=await store.login(value('login-username'),value('login-password'));await enter(a);}
      else if(form.id==='personal-password-form'){if(value('personal-password')!==value('personal-confirm'))throw Error('Hai mật khẩu mới chưa khớp.');await store.changePassword(value('current-password'),value('personal-password'));root.closeDialog(true);decorateShell();root.toast('Đã đổi mật khẩu.');}
      else {const password=value('issued-password');if(password!==value('issued-confirm'))throw Error('Hai mật khẩu chưa khớp.');const a=form.id==='create-account-form'?await store.create({username:value('user-username'),name:value('user-display-name'),password}):await store.resetPassword(form.dataset.accountId,password);renderAccounts();receipt(a,password);}
    }catch(e){error(e.message||'Chưa thực hiện được. Thử lại.');}
    finally{delete form.dataset.busy;if(submit.isConnected){submit.disabled=false;submit.innerHTML=oldText;}}
  }
  async function action(event){
    const el=event.target.closest('[data-auth-action]');if(!el)return;event.preventDefault();
    try{switch(el.dataset.authAction){
      case 'reveal-password':{const input=$('#'+el.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';el.setAttribute('aria-pressed',String(show));el.setAttribute('aria-label',show?'Ẩn mật khẩu':'Hiện mật khẩu');break;}
      case 'logout':await store.logout();clearScreen();break;
      case 'login-history':await historyDialog(el.dataset.before);break;
      case 'new-account':accountForm();break;
      case 'reset-account':accountForm(el.dataset.accountId);break;
      case 'toggle-account':{
        const account=store.list().find(row=>row.id===el.dataset.accountId);
        if(!account)return;
        const id=`data-account-id="${account.id}"`;
        const note=account.enabled
          ? 'Đăng xuất phiên cho phép khách đăng nhập lại. Khoá tài khoản chặn đăng nhập cho đến khi anh mở khoá.'
          : 'Người dùng có thể đăng nhập lại bằng mật khẩu đã được cấp.';
        const kick=account.enabled?button('Đăng xuất phiên','confirm-kick-account','small',id):'';
        const status=button(account.enabled?'Khoá tài khoản':'Mở khoá','confirm-toggle-account','primary',`${id} data-enabled="${!account.enabled}"`);
        root.openDialog(account.enabled?'Quản lý truy cập':'Mở khoá tài khoản?','',`<p class="account-confirm-copy">${note}</p>`,button('Huỷ','close-account-form')+kick+status);
        break;
      }
      case 'confirm-kick-account':
        await store.kick(el.dataset.accountId);
        root.closeDialog(true);
        root.toast('Đã đăng xuất tất cả phiên của khách.');
        break;
      case 'confirm-toggle-account':await store.setEnabled(el.dataset.accountId,el.dataset.enabled==='true');root.closeDialog(true);renderAccounts();root.toast('Đã cập nhật quyền truy cập.');break;
      case 'change-password':changePasswordForm();break;
      case 'close-account-form':root.closeDialog(true);break;
      case 'generate-password':{const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_',random=crypto.getRandomValues(new Uint8Array(16)),password=Array.from(random,b=>alphabet[b%alphabet.length]).join('');$('#issued-password').value=password;$('#issued-confirm').value=password;root.toast('Đã điền mật khẩu ngẫu nhiên. Bấm biểu tượng mắt để xem.');break;}
      case 'copy-account':{const text=`Tên đăng nhập: ${$('#receipt-user').value}\nMật khẩu: ${$('#receipt-password').value}`;try{await navigator.clipboard.writeText(text);root.toast('Đã sao chép thông tin cấp tài khoản.');}catch{root.toast('Trình duyệt chưa cho sao chép. Dùng nút hiện mật khẩu để ghi lại.',true);}break;}
    }}catch(e){error(e.message);}
  }
  async function start(handlers){callbacks=handlers;try{store=new root.TournamentAccounts.AccountStore();await store.init();const account=current();if(account)await enter(account);else gate();}catch(e){$('.app-shell').hidden=true;$('#access-root').hidden=false;$('#access-root').innerHTML=`<div class="access-storage-error"><h1>Chưa mở được không gian</h1><p>${esc(e.message||'Bộ nhớ trình duyệt chưa khả dụng. Hãy cho phép lưu dữ liệu rồi tải lại.')}</p></div>`;}}
  document.addEventListener('submit',submit);
  document.addEventListener('click',action);
  // Application handlers cannot run while the login gate is displayed.
  document.addEventListener('click',event=>{if(allowed())return;if(event.target.closest('.app-shell')||event.target.closest('#app-dialog')){event.preventDefault();event.stopImmediatePropagation();}},true);
  window.addEventListener('session-expired',()=>clearScreen('Phiên đã kết thúc. Vui lòng đăng nhập lại.'));
  async function showAccounts(){
    try{
      await store.refresh();
      if($('#accounts-nav').classList.contains('active')) renderAccounts();
    }catch(e){error(e.message)}
  }
  document.addEventListener('close',event=>{if(event.target.id==='app-dialog'){event.target.querySelectorAll('[data-issued-secret],#issued-password,#issued-confirm,#current-password,#personal-password,#personal-confirm').forEach(input=>input.value='');event.target.classList.remove('access-dialog');}},true);
  root.AuthUI={start,current,allowed,decorateShell,renderAccounts:showAccounts,openProfile,isAdmin:()=>current()?.role==='admin'};
})(globalThis);


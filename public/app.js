(function(){
'use strict';

/* ============ API helper ============ */
async function api(path, opts){
  opts = opts || {};
  const cfg = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if(opts.body !== undefined){
    cfg.headers['Content-Type'] = 'application/json';
    cfg.body = JSON.stringify(opts.body);
  }
  if(opts.form){ cfg.body = opts.form; } // FormData (upload)
  const res = await fetch('/api' + path, cfg);
  let json = {};
  try{ json = await res.json(); }catch(e){}
  if(!res.ok){ throw new Error(json.error || ('Erro ' + res.status)); }
  return json;
}
async function apiUpload(path, formData){
  const res = await fetch('/api' + path, { method:'POST', body: formData, credentials:'same-origin' });
  let json = {};
  try{ json = await res.json(); }catch(e){}
  if(!res.ok){ throw new Error(json.error || ('Erro ' + res.status)); }
  return json;
}

/* ============ Utils ============ */
function uid(){ return 'id-' + Math.random().toString(36).slice(2,10); }
function formatBRL(v){ return (Number(v)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); }
function formatDateBR(iso){ if(!iso) return '—'; const p=iso.split('-'); if(p.length<3) return iso; return p[2]+'/'+p[1]+'/'+p[0]; }
function normalize(s){ return (s||'').toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(); }
function escapeHtml(s){ return (s||'').toString().replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

/* ============ Compressao de imagem (client-side) ============ */
function readFileAsDataURL(file){
  return new Promise(function(resolve,reject){
    const r = new FileReader(); r.onload=function(){resolve(r.result);}; r.onerror=reject; r.readAsDataURL(file);
  });
}
function compressToBlob(file, maxDim, quality){
  return readFileAsDataURL(file).then(function(dataUrl){
    return new Promise(function(resolve,reject){
      const img = new Image();
      img.onload = function(){
        var w=img.width, h=img.height;
        if(w>h){ if(w>maxDim){ h=Math.round(h*maxDim/w); w=maxDim; } }
        else { if(h>maxDim){ w=Math.round(w*maxDim/h); h=maxDim; } }
        const c=document.createElement('canvas'); c.width=w; c.height=h;
        c.getContext('2d').drawImage(img,0,0,w,h);
        c.toBlob(function(blob){ resolve(blob); }, 'image/jpeg', quality);
      };
      img.onerror=reject; img.src=dataUrl;
    });
  });
}

/* ============ Estado ============ */
var STATE = {
  screen:'loading',
  currentUser:null,
  loginError:'', setupError:'',
  vehicles:[], entries:[], users:[],
  tab:'veiculos',
  editingVehicleId:null, editingEntryId:null,
  stagingFiles:[],           // {blob, url} novas fotos a enviar
  existingPhotos:[],         // fotos ja salvas (ao editar) {id,url}
  removedPhotoIds:[],
  filtroVeiculoLancamentos:'',
  buscaResumo:'', anoMensal:new Date().getFullYear(),
  configMsg:'', configErr:'', novoUsuarioMsg:'', novoUsuarioErr:'', resetUserId:null,
  confirmDeleteVehicleId:null, confirmDeleteText:'',
  lightbox:null,
  busy:false
};

/* ============ Carregamento de dados ============ */
async function loadAll(){
  const [vRes, eRes] = await Promise.all([ api('/vehicles'), api('/entries') ]);
  STATE.vehicles = vRes.vehicles;
  STATE.entries = eRes.entries;
}
async function loadUsers(){ const r = await api('/users'); STATE.users = r.users; }

/* ============ Init ============ */
async function init(){
  try{
    const st = await api('/status');
    if(st.user){
      STATE.currentUser = st.user;
      await loadAll();
      STATE.screen = 'app';
    } else if(st.hasUsers){
      STATE.screen = 'login';
    } else {
      STATE.screen = 'setup';
    }
  }catch(e){
    STATE.screen = 'login';
    STATE.loginError = 'Nao foi possivel conectar ao servidor.';
  }
  render();
}

/* ============ Calculos ============ */
function vehicleTotal(id){ const v = STATE.vehicles.find(function(x){return x.id===id;}); return v ? v.total : 0; }
function grandTotal(){ return STATE.entries.reduce(function(s,e){return s+(Number(e.valor)||0);},0); }
function monthTotal(y,m){ return STATE.entries.filter(function(e){ if(!e.data) return false; var p=e.data.split('-'); return Number(p[0])===y && Number(p[1])===m; }).reduce(function(s,e){return s+(Number(e.valor)||0);},0); }
function yearTotal(y){ return STATE.entries.filter(function(e){ if(!e.data) return false; return Number(e.data.split('-')[0])===y; }).reduce(function(s,e){return s+(Number(e.valor)||0);},0); }
function getVehicle(id){ return STATE.vehicles.find(function(v){return v.id===id;}); }
function isSuper(){ return STATE.currentUser && STATE.currentUser.papel === 'super'; }

/* ============ Render raiz ============ */
function render(){
  var root = document.getElementById('root');
  if(STATE.screen==='loading'){ root.innerHTML = '<div class="loading-screen">Carregando painel…</div>'; return; }
  if(STATE.screen==='setup'){ root.innerHTML = renderSetup(); wireSetup(); return; }
  if(STATE.screen==='login'){ root.innerHTML = renderLogin(); wireLogin(); return; }
  root.innerHTML = renderApp() + renderLightbox() + renderConfirmDelete();
  wireApp();
}

/* ============ Setup ============ */
function renderSetup(){
  return '<div class="auth-screen"><div class="auth-card">'+
    '<div class="auth-badge">OF</div><h1 class="auth-title">Painel da Oficina</h1>'+
    '<p class="auth-sub">Primeiro acesso. Crie a conta do administrador. Depois voce pode adicionar outras pessoas.</p>'+
    (STATE.setupError?'<div class="auth-error">'+escapeHtml(STATE.setupError)+'</div>':'')+
    '<form id="f-setup">'+
      '<div class="field"><label>Seu nome</label><input name="nome" placeholder="Ex: Ana Souza" required></div>'+
      '<div class="field"><label>Usuário (login)</label><input name="usuario" placeholder="Ex: ana" required autocapitalize="none"></div>'+
      '<div class="field"><label>Senha</label><input type="password" name="senha" placeholder="Mínimo 4 caracteres" required autocomplete="new-password"></div>'+
      '<div class="field"><label>Confirmar senha</label><input type="password" name="confirmar" required autocomplete="new-password"></div>'+
      '<button class="btn btn-primary" type="submit">Criar conta e entrar</button>'+
    '</form>'+
  '</div></div>';
}
function wireSetup(){
  document.getElementById('f-setup').addEventListener('submit', async function(e){
    e.preventDefault();
    var fd=new FormData(e.target);
    var senha=fd.get('senha'), conf=fd.get('confirmar');
    if(senha.length<4){ STATE.setupError='A senha precisa ter ao menos 4 caracteres.'; render(); return; }
    if(senha!==conf){ STATE.setupError='As senhas não coincidem.'; render(); return; }
    try{
      var r = await api('/setup',{method:'POST',body:{nome:fd.get('nome'),usuario:fd.get('usuario'),senha:senha}});
      STATE.currentUser=r.user; STATE.setupError='';
      await loadAll(); STATE.screen='app'; render();
    }catch(err){ STATE.setupError=err.message; render(); }
  });
}

/* ============ Login ============ */
function renderLogin(){
  return '<div class="auth-screen"><div class="auth-card">'+
    '<div class="auth-badge">OF</div><h1 class="auth-title">Painel da Oficina</h1>'+
    '<p class="auth-sub">Entre com seu usuário e senha pessoais.</p>'+
    (STATE.loginError?'<div class="auth-error">'+escapeHtml(STATE.loginError)+'</div>':'')+
    '<form id="f-login">'+
      '<div class="field"><label>Usuário</label><input name="usuario" placeholder="Seu usuário" required autofocus autocapitalize="none"></div>'+
      '<div class="field"><label>Senha</label><input type="password" name="senha" placeholder="Sua senha" required autocomplete="current-password"></div>'+
      '<button class="btn btn-primary" type="submit">Entrar</button>'+
    '</form>'+
    '<p class="auth-footnote">Esqueceu a senha? Peça para outra pessoa com acesso redefinir em Configurações → Usuários.</p>'+
  '</div></div>';
}
function wireLogin(){
  document.getElementById('f-login').addEventListener('submit', async function(e){
    e.preventDefault();
    var fd=new FormData(e.target);
    try{
      var r = await api('/login',{method:'POST',body:{usuario:fd.get('usuario'),senha:fd.get('senha')}});
      STATE.currentUser=r.user; STATE.loginError='';
      await loadAll(); STATE.screen='app'; render();
    }catch(err){ STATE.loginError=err.message; render(); }
  });
}

/* ============ App shell ============ */
function renderApp(){
  var nav=[{id:'veiculos',label:'Veículos',icon:'🚗'},{id:'lancamentos',label:'Lançamentos',icon:'🧾'},{id:'resumo',label:'Resumo',icon:'📊'}];
  return '<div class="app"><aside class="sidebar">'+
    '<div class="brand"><div class="brand-mark">OF</div><div class="brand-text">Oficina<span>Controle de frota</span></div></div>'+
    '<div class="user-chip">👤 <strong>'+escapeHtml(STATE.currentUser?STATE.currentUser.nome:'')+'</strong></div>'+
    nav.map(function(n){return '<button class="nav-item '+(STATE.tab===n.id?'active':'')+'" data-nav="'+n.id+'"><span class="nav-icon">'+n.icon+'</span><span class="nav-label">'+n.label+'</span></button>';}).join('')+
    '<div class="sidebar-footer">'+
      '<button class="nav-item '+(STATE.tab==='config'?'active':'')+'" data-nav="config"><span class="nav-icon">⚙️</span><span class="nav-label">Configurações</span></button>'+
      '<button class="nav-item" data-action="sair"><span class="nav-icon">↩</span><span class="nav-label">Sair</span></button>'+
    '</div></aside><main class="main">'+
      (STATE.tab==='veiculos'?renderVeiculos():'')+
      (STATE.tab==='lancamentos'?renderLancamentos():'')+
      (STATE.tab==='resumo'?renderResumo():'')+
      (STATE.tab==='config'?renderConfig():'')+
    '</main></div>';
}

/* ---------- Veiculos ---------- */
function renderVeiculos(){
  var editing = STATE.editingVehicleId ? getVehicle(STATE.editingVehicleId) : null;
  var vs = STATE.vehicles;
  return '<div class="page-header"><div><h1 class="page-title">Veículos</h1><p class="page-sub">Cadastre cada carro da frota com placa e cidade.</p></div></div>'+
    '<div class="panel"><h2 class="panel-title">'+(editing?'Editar veículo':'Adicionar veículo')+'</h2>'+
    '<form id="f-veiculo"><input type="hidden" name="id" value="'+(editing?editing.id:'')+'">'+
    '<div class="grid-form">'+
      '<div class="field" style="margin-bottom:0;"><label>Placa</label><input name="placa" placeholder="ABC1D23" required value="'+(editing?escapeHtml(editing.placa):'')+'" style="text-transform:uppercase;"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Cidade</label><input name="cidade" placeholder="Recife - PE" required value="'+(editing?escapeHtml(editing.cidade):'')+'"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Modelo/Apelido (opcional)</label><input name="apelido" placeholder="Ex: Onix da Ana" value="'+(editing?escapeHtml(editing.apelido||''):'')+'"></div>'+
      '<div style="display:flex;gap:8px;"><button class="btn btn-primary" type="submit" style="width:auto;padding:11px 20px;">'+(editing?'Salvar':'Adicionar')+'</button>'+
      (editing?'<button type="button" class="btn btn-ghost" data-action="cancelar-veiculo">Cancelar</button>':'')+'</div>'+
    '</div></form></div>'+
    '<div class="panel"><h2 class="panel-title">'+vs.length+' '+(vs.length===1?'veículo cadastrado':'veículos cadastrados')+'</h2>'+
    (vs.length===0?'<div class="empty-state"><strong>Nenhum veículo ainda</strong>Adicione o primeiro veículo no formulário acima.</div>':
      '<div class="plate-grid">'+vs.map(function(v){
        return '<div class="plate-card"><div class="plate-visual" data-action="ver-manutencoes" data-id="'+v.id+'" title="Ver manutenções">'+
          '<div class="plate-stripe"></div><div class="plate-number">'+escapeHtml(v.placa)+'</div><div class="plate-city">'+escapeHtml(v.cidade)+'</div></div>'+
          '<div class="plate-meta"><div class="plate-apelido">'+(v.apelido?escapeHtml(v.apelido):'<span style="color:var(--text-faint)">Sem apelido</span>')+'</div>'+
          '<div class="plate-total-label">Total gasto</div><div class="plate-total">'+formatBRL(v.total)+'</div>'+
          '<div class="plate-actions">'+
            '<button class="btn btn-ghost btn-sm" data-action="ver-manutencoes" data-id="'+v.id+'">Manutenções</button>'+
            '<button class="btn btn-ghost btn-sm" data-action="editar-veiculo" data-id="'+v.id+'">Editar</button>'+
            (isSuper()?'<button class="btn btn-danger btn-sm" data-action="pedir-excluir-veiculo" data-id="'+v.id+'">Excluir</button>':'')+
          '</div></div></div>';
      }).join('')+'</div>')+
    '</div>';
}

/* ---------- Lancamentos ---------- */
function renderLancamentos(){
  var editing = STATE.editingEntryId ? STATE.entries.find(function(e){return e.id===STATE.editingEntryId;}) : null;
  var vs = STATE.vehicles;
  if(vs.length===0){
    return '<div class="page-header"><div><h1 class="page-title">Lançamentos</h1><p class="page-sub">Registre cada manutenção realizada.</p></div></div>'+
      '<div class="panel"><div class="empty-state"><strong>Cadastre um veículo primeiro</strong>Vá até a aba Veículos e adicione ao menos um carro.</div></div>';
  }
  var entries = STATE.entries.slice();
  if(STATE.filtroVeiculoLancamentos){ entries = entries.filter(function(e){return e.vehicleId===STATE.filtroVeiculoLancamentos;}); }
  var filtroV = STATE.filtroVeiculoLancamentos ? getVehicle(STATE.filtroVeiculoLancamentos) : null;

  var thumbs = STATE.existingPhotos.map(function(p){
    return '<div class="photo-thumb"><img src="'+p.url+'"><button type="button" class="remove-photo" data-action="remover-foto-existente" data-id="'+p.id+'">✕</button></div>';
  }).concat(STATE.stagingFiles.map(function(f,i){
    return '<div class="photo-thumb"><img src="'+f.url+'"><button type="button" class="remove-photo" data-action="remover-foto-staging" data-index="'+i+'">✕</button></div>';
  })).join('');

  return '<div class="page-header"><div><h1 class="page-title">Lançamentos</h1><p class="page-sub">Registre cada manutenção e anexe a foto da nota fiscal.</p></div></div>'+
    '<div class="panel"><h2 class="panel-title">'+(editing?'Editar lançamento':'Nova manutenção')+'</h2>'+
    '<form id="f-lancamento"><input type="hidden" name="id" value="'+(editing?editing.id:'')+'">'+
    '<div class="grid-form">'+
      '<div class="field" style="margin-bottom:0;"><label>Veículo (placa)</label><select name="vehicleId" required>'+
        '<option value="" disabled '+(!editing?'selected':'')+'>Selecione</option>'+
        vs.map(function(v){return '<option value="'+v.id+'" '+(editing&&editing.vehicleId===v.id?'selected':'')+'>'+escapeHtml(v.placa)+' — '+escapeHtml(v.cidade)+'</option>';}).join('')+
      '</select></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Data</label><input type="date" name="data" required value="'+(editing?editing.data:'')+'"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Serviço realizado</label><input name="servico" placeholder="Troca de óleo" required value="'+(editing?escapeHtml(editing.servico):'')+'"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Itens/Peças</label><input name="itens" placeholder="Óleo 5W30, filtro" value="'+(editing?escapeHtml(editing.itens||''):'')+'"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Valor total (R$)</label><input type="number" name="valor" step="0.01" min="0" placeholder="0,00" required value="'+(editing?editing.valor:'')+'"></div>'+
    '</div>'+
    '<div class="field" style="margin-top:14px;margin-bottom:0;"><label>Foto(s) da nota fiscal / recibo (opcional)</label>'+
      '<label class="file-label"><span>📎 Escolher foto(s)</span><input type="file" id="input-fotos" accept="image/*" multiple></label>'+
      '<div class="photo-upload-row" id="preview-row">'+thumbs+'</div>'+
    '</div>'+
    '<div style="display:flex;gap:8px;margin-top:16px;"><button class="btn btn-primary" type="submit" style="width:auto;padding:11px 20px;">'+(editing?'Salvar':'Adicionar')+'</button>'+
    (editing?'<button type="button" class="btn btn-ghost" data-action="cancelar-lancamento">Cancelar</button>':'')+'</div>'+
    '</form></div>'+
    '<div class="panel"><h2 class="panel-title"><span>'+entries.length+' '+(entries.length===1?'lançamento':'lançamentos')+(filtroV?' — '+escapeHtml(filtroV.placa):'')+'</span>'+
      '<select id="filtro-veiculo" style="background:var(--panel-alt);border:1px solid var(--border);color:var(--text);border-radius:7px;padding:7px 10px;font-size:12.5px;">'+
        '<option value="">Todos os veículos</option>'+
        vs.map(function(v){return '<option value="'+v.id+'" '+(STATE.filtroVeiculoLancamentos===v.id?'selected':'')+'>'+escapeHtml(v.placa)+' — '+escapeHtml(v.cidade)+'</option>';}).join('')+
      '</select></h2>'+
    (entries.length===0?'<div class="empty-state"><strong>Nenhuma manutenção encontrada</strong>Use o formulário acima ou troque o filtro de veículo.</div>':
      '<table><thead><tr><th>Placa</th><th>Cidade</th><th>Data</th><th>Serviço</th><th>Itens</th><th class="text-right">Valor</th><th>Nota</th><th></th></tr></thead><tbody>'+
      entries.map(function(e){
        var v=getVehicle(e.vehicleId); var fc=e.fotoCount||0;
        return '<tr><td class="mono">'+(v?escapeHtml(v.placa):'—')+'</td>'+
          '<td><span class="tag-cidade">'+(v?escapeHtml(v.cidade):'—')+'</span></td>'+
          '<td class="mono">'+formatDateBR(e.data)+'</td><td>'+escapeHtml(e.servico)+'</td>'+
          '<td class="text-muted">'+escapeHtml(e.itens||'—')+'</td>'+
          '<td class="text-right mono">'+formatBRL(e.valor)+'</td>'+
          '<td>'+(fc>0?'<button class="icon-btn has-photos" data-action="ver-fotos" data-id="'+e.id+'" title="Ver fotos">📷 '+fc+'</button>':'<span style="color:var(--text-faint);font-size:12px;">—</span>')+'</td>'+
          '<td><div class="row-actions"><button class="icon-btn" data-action="editar-lancamento" data-id="'+e.id+'" title="Editar">✎</button>'+
          '<button class="icon-btn danger" data-action="excluir-lancamento" data-id="'+e.id+'" title="Excluir">✕</button></div></td></tr>';
      }).join('')+'</tbody></table>')+
    '</div>';
}

/* ---------- Resumo ---------- */
function renderResumo(){
  var q=normalize(STATE.buscaResumo);
  var vs=STATE.vehicles.filter(function(v){ if(!q) return true; return normalize(v.placa).indexOf(q)>-1||normalize(v.cidade).indexOf(q)>-1||normalize(v.apelido||'').indexOf(q)>-1; });
  var ft=vs.reduce(function(s,v){return s+v.total;},0);
  var meses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  var ano=STATE.anoMensal;
  var mv=meses.map(function(_,i){return monthTotal(ano,i+1);});
  var maxM=Math.max.apply(null,[1].concat(mv));
  var totalAno=mv.reduce(function(a,b){return a+b;},0);
  var anoAtual=new Date().getFullYear(); var anos=[]; for(var o=-2;o<=3;o++) anos.push(anoAtual+o);
  var av=anos.map(function(a){return yearTotal(a);}); var maxA=Math.max.apply(null,[1].concat(av));

  return '<div class="page-header"><div><h1 class="page-title">Resumo</h1><p class="page-sub">Pesquise por placa, cidade ou apelido e acompanhe os totais.</p></div></div>'+
    '<div class="stat-row">'+
      '<div class="stat-card"><div class="stat-label">Total geral</div><div class="stat-value">'+formatBRL(grandTotal())+'</div></div>'+
      '<div class="stat-card"><div class="stat-label">Veículos cadastrados</div><div class="stat-value">'+STATE.vehicles.length+'</div></div>'+
      '<div class="stat-card"><div class="stat-label">Lançamentos</div><div class="stat-value">'+STATE.entries.length+'</div></div>'+
    '</div>'+
    '<div class="panel"><h2 class="panel-title">Buscar por cidade, placa ou apelido</h2>'+
      '<div class="search-box"><span class="search-icon">🔎</span><input id="busca-resumo" placeholder="Ex: Recife, ABC1D23, Onix da Ana…" value="'+escapeHtml(STATE.buscaResumo)+'"></div>'+
      (vs.length===0?'<div class="empty-state"><strong>Nenhum resultado</strong>Tente outra cidade, placa ou apelido.</div>':
        '<table><thead><tr><th>Placa</th><th>Cidade</th><th>Apelido</th><th class="text-right">Total gasto</th></tr></thead><tbody>'+
        vs.map(function(v){return '<tr><td class="mono">'+escapeHtml(v.placa)+'</td><td><span class="tag-cidade">'+escapeHtml(v.cidade)+'</span></td><td class="text-muted">'+escapeHtml(v.apelido||'—')+'</td><td class="text-right mono">'+formatBRL(v.total)+'</td></tr>';}).join('')+
        '</tbody></table><div style="display:flex;justify-content:space-between;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);font-size:13px;"><span class="text-muted">'+vs.length+' '+(vs.length===1?'veículo encontrado':'veículos encontrados')+'</span><span class="mono" style="font-weight:600;color:var(--amber);">'+formatBRL(ft)+'</span></div>')+
    '</div>'+
    '<div class="panel"><h2 class="panel-title">Gasto mensal</h2>'+
      '<div class="tabs-year"><button class="year-btn" data-action="ano-menos">‹</button><input type="number" id="ano-mensal" value="'+ano+'"><button class="year-btn" data-action="ano-mais">›</button><span class="text-muted" style="font-size:13px;">Total do ano: <strong class="mono" style="color:var(--amber);">'+formatBRL(totalAno)+'</strong></span></div>'+
      meses.map(function(m,i){return '<div class="bar-row"><div class="bar-label">'+m+'</div><div class="bar-track"><div class="bar-fill" style="width:'+(mv[i]/maxM*100).toFixed(1)+'%;"></div></div><div class="bar-value mono">'+formatBRL(mv[i])+'</div></div>';}).join('')+
    '</div>'+
    '<div class="panel"><h2 class="panel-title">Gasto anual</h2>'+
      anos.map(function(a,i){return '<div class="bar-row"><div class="bar-label">'+a+'</div><div class="bar-track"><div class="bar-fill" style="width:'+(av[i]/maxA*100).toFixed(1)+'%;"></div></div><div class="bar-value mono">'+formatBRL(av[i])+'</div></div>';}).join('')+
    '</div>';
}

/* ---------- Config ---------- */
function renderConfig(){
  var outros = STATE.users.filter(function(u){return u.id!==STATE.currentUser.id;});
  return '<div class="page-header"><div><h1 class="page-title">Configurações</h1><p class="page-sub">Gerencie sua senha e as pessoas com acesso.</p></div></div>'+
    '<div class="panel" style="max-width:460px;"><h2 class="panel-title">Meus dados</h2>'+
    (STATE.configErr?'<div class="auth-error">'+escapeHtml(STATE.configErr)+'</div>':'')+
    (STATE.configMsg?'<div class="auth-success">'+escapeHtml(STATE.configMsg)+'</div>':'')+
    '<p style="font-size:13px;color:var(--text-muted);margin-top:0;">Logado como <strong style="color:var(--text);">'+escapeHtml(STATE.currentUser.nome)+'</strong> (usuário: <span class="mono">'+escapeHtml(STATE.currentUser.usuario)+'</span>)</p>'+
    '<form id="f-senha"><div class="field"><label>Senha atual</label><input type="password" name="atual" required autocomplete="current-password"></div>'+
    '<div class="field"><label>Nova senha</label><input type="password" name="nova" required placeholder="Mínimo 4 caracteres" autocomplete="new-password"></div>'+
    '<div class="field"><label>Confirmar nova senha</label><input type="password" name="confirmar" required autocomplete="new-password"></div>'+
    '<button class="btn btn-primary" type="submit" style="width:auto;padding:11px 20px;">Alterar minha senha</button></form></div>'+
    '<div class="panel" style="max-width:560px;"><h2 class="panel-title">Usuários com acesso ('+STATE.users.length+')</h2>'+
    (STATE.novoUsuarioErr?'<div class="auth-error">'+escapeHtml(STATE.novoUsuarioErr)+'</div>':'')+
    (STATE.novoUsuarioMsg?'<div class="auth-success">'+escapeHtml(STATE.novoUsuarioMsg)+'</div>':'')+
    '<table><thead><tr><th>Nome</th><th>Usuário</th><th>Papel</th><th></th></tr></thead><tbody>'+
    '<tr><td>'+escapeHtml(STATE.currentUser.nome)+' <span class="tag-cidade">você</span></td><td class="mono">'+escapeHtml(STATE.currentUser.usuario)+'</td><td>'+papelBadge(STATE.currentUser.papel)+'</td><td></td></tr>'+
    outros.map(function(u){
      var acoes = '';
      if(isSuper()){
        acoes = '<div class="row-actions" style="flex-wrap:wrap;">'+
          '<button class="btn btn-ghost btn-sm" data-action="reset-senha" data-id="'+u.id+'">Redefinir senha</button>'+
          (u.papel==='super'
            ? '<button class="btn btn-ghost btn-sm" data-action="mudar-papel" data-id="'+u.id+'" data-papel="normal">Tornar normal</button>'
            : '<button class="btn btn-ghost btn-sm" data-action="mudar-papel" data-id="'+u.id+'" data-papel="super">Tornar super</button>')+
          '<button class="btn btn-danger btn-sm" data-action="remover-usuario" data-id="'+u.id+'">Remover</button></div>';
      } else {
        acoes = '<span style="color:var(--text-faint);font-size:12px;">—</span>';
      }
      return '<tr><td>'+escapeHtml(u.nome)+'</td><td class="mono">'+escapeHtml(u.usuario)+'</td><td>'+papelBadge(u.papel)+'</td><td>'+acoes+'</td></tr>'+
      (STATE.resetUserId===u.id?'<tr><td colspan="4"><div class="user-row-form"><form id="f-reset" data-id="'+u.id+'"><div class="grid-form">'+
        '<div class="field" style="margin-bottom:0;"><label>Nova senha para '+escapeHtml(u.nome)+'</label><input type="password" name="nova" required placeholder="Mínimo 4 caracteres"></div>'+
        '<div class="field" style="margin-bottom:0;"><label>Confirmar</label><input type="password" name="confirmar" required></div>'+
        '<div style="display:flex;gap:8px;"><button class="btn btn-primary" type="submit" style="width:auto;padding:9px 16px;">Salvar</button><button type="button" class="btn btn-ghost btn-sm" data-action="cancelar-reset">Cancelar</button></div>'+
        '</div></form></div></td></tr>':'');
    }).join('')+'</tbody></table>'+
    '<p style="font-size:12px;color:var(--text-faint);margin-top:10px;line-height:1.5;">'+
      '<strong style="color:var(--text-muted);">Super:</strong> pode apagar veículos, lançamentos e usuários. '+
      '<strong style="color:var(--text-muted);">Normal:</strong> cria e edita veículos, mas só apaga lançamentos.'+
    '</p>'+
    '<h3 style="font-family:var(--font-display);font-size:13px;text-transform:uppercase;letter-spacing:0.5px;margin:20px 0 10px;color:var(--text-muted);">Adicionar novo usuário</h3>'+
    '<form id="f-novo-usuario"><div class="grid-form">'+
      '<div class="field" style="margin-bottom:0;"><label>Nome</label><input name="nome" placeholder="Ex: Carlos" required></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Usuário</label><input name="usuario" placeholder="Ex: carlos" required autocapitalize="none"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Senha inicial</label><input type="password" name="senha" placeholder="Mínimo 4 caracteres" required></div>'+
      (isSuper()?'<div class="field" style="margin-bottom:0;"><label>Papel</label><select name="papel"><option value="normal" selected>Normal</option><option value="super">Super</option></select></div>':'')+
      '<div><button class="btn btn-primary" type="submit" style="width:auto;padding:11px 20px;">Adicionar</button></div>'+
    '</div></form></div>';
}

function papelBadge(papel){
  if(papel==='super') return '<span class="tag-cidade" style="border-color:var(--amber-dim);color:var(--amber);">super</span>';
  return '<span class="tag-cidade">normal</span>';
}

/* ---------- Modal confirmar exclusao de veiculo ---------- */
function renderConfirmDelete(){
  if(!STATE.confirmDeleteVehicleId) return '';
  var v = getVehicle(STATE.confirmDeleteVehicleId);
  if(!v) return '';
  var texto = STATE.confirmDeleteText || '';
  var ok = texto.trim().toUpperCase()==='CARRO';
  return '<div class="lightbox-overlay" id="modal-delete">'+
    '<div class="auth-card" style="max-width:420px;">'+
      '<h2 class="panel-title" style="color:var(--red);">⚠️ Excluir veículo</h2>'+
      '<p style="font-size:13.5px;color:var(--text-muted);line-height:1.6;margin-top:0;">Você está prestes a excluir o veículo '+
        '<strong style="color:var(--text);" class="mono">'+escapeHtml(v.placa)+'</strong>'+(v.apelido?' ('+escapeHtml(v.apelido)+')':'')+'.<br>'+
        'Isso apaga <strong>todos os lançamentos e fotos</strong> ligados a ele. Esta ação não pode ser desfeita.</p>'+
      '<div class="field"><label>Para confirmar, digite a palavra <strong style="color:var(--red);">CARRO</strong></label>'+
        '<input id="input-confirm-delete" placeholder="CARRO" value="'+escapeHtml(texto)+'" autocomplete="off" style="text-transform:uppercase;"></div>'+
      '<div style="display:flex;gap:8px;margin-top:8px;">'+
        '<button class="btn btn-danger" data-action="confirmar-excluir-veiculo" '+(ok?'':'disabled style="opacity:0.5;cursor:not-allowed;"')+' style="flex:1;">Excluir definitivamente</button>'+
        '<button class="btn btn-ghost" data-action="cancelar-excluir-veiculo">Cancelar</button>'+
      '</div>'+
    '</div></div>';
}

/* ---------- Lightbox ---------- */
function renderLightbox(){
  if(!STATE.lightbox) return '';
  var ph=STATE.lightbox.photos, i=STATE.lightbox.index;
  return '<div class="lightbox-overlay" id="lb"><button class="lightbox-close" data-action="fechar-lb">✕</button>'+
    (ph.length>1?'<button class="lightbox-nav lightbox-prev" data-action="lb-prev">‹</button>':'')+
    '<img class="lightbox-img" src="'+ph[i].url+'">'+
    (ph.length>1?'<button class="lightbox-nav lightbox-next" data-action="lb-next">›</button>':'')+
    '<div class="lightbox-counter">'+(i+1)+' / '+ph.length+'</div></div>';
}

/* ============ Wire ============ */
function wireApp(){
  document.querySelectorAll('[data-nav]').forEach(function(b){
    b.addEventListener('click',function(){
      STATE.tab=b.getAttribute('data-nav');
      STATE.editingVehicleId=null; STATE.editingEntryId=null;
      STATE.stagingFiles=[]; STATE.existingPhotos=[]; STATE.removedPhotoIds=[];
      STATE.configMsg=''; STATE.configErr=''; STATE.novoUsuarioMsg=''; STATE.novoUsuarioErr=''; STATE.resetUserId=null;
      if(STATE.tab==='config'){ loadUsers().then(render); return; }
      render();
    });
  });
  var sair=document.querySelector('[data-action="sair"]');
  if(sair) sair.addEventListener('click', async function(){ try{await api('/logout',{method:'POST'});}catch(e){} STATE.currentUser=null; STATE.screen='login'; STATE.loginError=''; render(); });

  /* Veiculos */
  var fv=document.getElementById('f-veiculo');
  if(fv) fv.addEventListener('submit', async function(e){
    e.preventDefault(); var fd=new FormData(e.target); var id=fd.get('id');
    var body={placa:fd.get('placa'),cidade:fd.get('cidade'),apelido:fd.get('apelido')};
    try{
      if(id){ await api('/vehicles/'+id,{method:'PUT',body:body}); } else { await api('/vehicles',{method:'POST',body:body}); }
      STATE.editingVehicleId=null; await loadAll(); render();
    }catch(err){ alert(err.message); }
  });
  document.querySelectorAll('[data-action="editar-veiculo"]').forEach(function(b){ b.addEventListener('click',function(){STATE.editingVehicleId=b.getAttribute('data-id');render();window.scrollTo(0,0);}); });
  document.querySelectorAll('[data-action="pedir-excluir-veiculo"]').forEach(function(b){ b.addEventListener('click',function(){ STATE.confirmDeleteVehicleId=b.getAttribute('data-id'); STATE.confirmDeleteText=''; render(); }); });
  var inputConfirm=document.getElementById('input-confirm-delete');
  if(inputConfirm){
    inputConfirm.focus();
    inputConfirm.addEventListener('input',function(){ STATE.confirmDeleteText=inputConfirm.value; render(); var el=document.getElementById('input-confirm-delete'); if(el){el.focus();el.selectionStart=el.selectionEnd=el.value.length;} });
  }
  var confirmarExcluir=document.querySelector('[data-action="confirmar-excluir-veiculo"]');
  if(confirmarExcluir) confirmarExcluir.addEventListener('click', async function(){
    if((STATE.confirmDeleteText||'').trim().toUpperCase()!=='CARRO') return;
    var id=STATE.confirmDeleteVehicleId;
    try{
      await api('/vehicles/'+id,{method:'DELETE',body:{confirmacao:STATE.confirmDeleteText}});
      STATE.confirmDeleteVehicleId=null; STATE.confirmDeleteText='';
      await loadAll(); render();
    }catch(err){ alert(err.message); }
  });
  var cancelExcluir=document.querySelector('[data-action="cancelar-excluir-veiculo"]');
  if(cancelExcluir) cancelExcluir.addEventListener('click',function(){ STATE.confirmDeleteVehicleId=null; STATE.confirmDeleteText=''; render(); });
  var modalDel=document.getElementById('modal-delete');
  if(modalDel) modalDel.addEventListener('click',function(e){ if(e.target===modalDel){ STATE.confirmDeleteVehicleId=null; STATE.confirmDeleteText=''; render(); } });
  document.querySelectorAll('[data-action="ver-manutencoes"]').forEach(function(b){ b.addEventListener('click',function(){ STATE.tab='lancamentos'; STATE.filtroVeiculoLancamentos=b.getAttribute('data-id'); STATE.editingEntryId=null; STATE.stagingFiles=[]; STATE.existingPhotos=[]; render(); }); });
  var cv=document.querySelector('[data-action="cancelar-veiculo"]'); if(cv) cv.addEventListener('click',function(){STATE.editingVehicleId=null;render();});

  /* Lancamentos - filtro */
  var fsel=document.getElementById('filtro-veiculo'); if(fsel) fsel.addEventListener('change',function(){STATE.filtroVeiculoLancamentos=fsel.value;render();});

  /* Fotos - escolher */
  var fin=document.getElementById('input-fotos');
  if(fin) fin.addEventListener('change', async function(e){
    var files=Array.prototype.slice.call(e.target.files||[]);
    for(var k=0;k<files.length;k++){
      try{ var blob=await compressToBlob(files[k],1280,0.72); STATE.stagingFiles.push({blob:blob,url:URL.createObjectURL(blob)}); }catch(err){}
    }
    render();
  });
  document.querySelectorAll('[data-action="remover-foto-staging"]').forEach(function(b){ b.addEventListener('click',function(){ STATE.stagingFiles.splice(parseInt(b.getAttribute('data-index')),1); render(); }); });
  document.querySelectorAll('[data-action="remover-foto-existente"]').forEach(function(b){ b.addEventListener('click',function(){ var id=b.getAttribute('data-id'); STATE.removedPhotoIds.push(id); STATE.existingPhotos=STATE.existingPhotos.filter(function(p){return p.id!==id;}); render(); }); });

  /* Lancamento - salvar */
  var fl=document.getElementById('f-lancamento');
  if(fl) fl.addEventListener('submit', async function(e){
    e.preventDefault();
    if(STATE.busy) return; STATE.busy=true;
    var fd=new FormData(e.target); var id=fd.get('id');
    var body={vehicleId:fd.get('vehicleId'),data:fd.get('data'),servico:fd.get('servico'),itens:fd.get('itens'),valor:fd.get('valor')};
    try{
      var entryId=id;
      if(id){ await api('/entries/'+id,{method:'PUT',body:body}); }
      else { var r=await api('/entries',{method:'POST',body:body}); entryId=r.id; }
      // remover fotos marcadas
      for(var k=0;k<STATE.removedPhotoIds.length;k++){ try{ await api('/photos/'+STATE.removedPhotoIds[k],{method:'DELETE'}); }catch(err){} }
      // enviar novas fotos
      if(STATE.stagingFiles.length>0){
        var form=new FormData();
        STATE.stagingFiles.forEach(function(f,idx){ form.append('fotos', f.blob, 'nota-'+idx+'.jpg'); });
        await apiUpload('/entries/'+entryId+'/photos', form);
      }
      STATE.editingEntryId=null; STATE.stagingFiles=[]; STATE.existingPhotos=[]; STATE.removedPhotoIds=[];
      await loadAll(); STATE.busy=false; render();
    }catch(err){ STATE.busy=false; alert(err.message); }
  });
  document.querySelectorAll('[data-action="editar-lancamento"]').forEach(function(b){
    b.addEventListener('click', async function(){
      var id=b.getAttribute('data-id'); STATE.editingEntryId=id; STATE.stagingFiles=[]; STATE.removedPhotoIds=[];
      try{ var r=await api('/entries/'+id+'/photos'); STATE.existingPhotos=r.photos; }catch(e){ STATE.existingPhotos=[]; }
      render(); window.scrollTo(0,0);
    });
  });
  document.querySelectorAll('[data-action="excluir-lancamento"]').forEach(function(b){ b.addEventListener('click', async function(){ if(!confirm('Excluir este lançamento?'))return; try{await api('/entries/'+b.getAttribute('data-id'),{method:'DELETE'}); await loadAll(); render();}catch(err){alert(err.message);} }); });
  document.querySelectorAll('[data-action="ver-fotos"]').forEach(function(b){
    b.addEventListener('click', async function(){
      try{ var r=await api('/entries/'+b.getAttribute('data-id')+'/photos'); if(r.photos.length===0){alert('Nenhuma foto anexada.');return;} STATE.lightbox={photos:r.photos,index:0}; render(); }catch(err){alert(err.message);}
    });
  });
  var cl=document.querySelector('[data-action="cancelar-lancamento"]'); if(cl) cl.addEventListener('click',function(){STATE.editingEntryId=null;STATE.stagingFiles=[];STATE.existingPhotos=[];STATE.removedPhotoIds=[];render();});

  /* Resumo */
  var br=document.getElementById('busca-resumo');
  if(br) br.addEventListener('input',function(){ STATE.buscaResumo=br.value; render(); var el=document.getElementById('busca-resumo'); if(el){el.focus();el.selectionStart=el.selectionEnd=el.value.length;} });
  var ai=document.getElementById('ano-mensal'); if(ai) ai.addEventListener('change',function(){var v=parseInt(ai.value);if(!isNaN(v))STATE.anoMensal=v;render();});
  var am=document.querySelector('[data-action="ano-menos"]'); if(am) am.addEventListener('click',function(){STATE.anoMensal-=1;render();});
  var ap=document.querySelector('[data-action="ano-mais"]'); if(ap) ap.addEventListener('click',function(){STATE.anoMensal+=1;render();});

  /* Config - minha senha */
  var fs=document.getElementById('f-senha');
  if(fs) fs.addEventListener('submit', async function(e){
    e.preventDefault(); var fd=new FormData(e.target);
    if(fd.get('nova')!==fd.get('confirmar')){ STATE.configErr='As senhas novas não coincidem.'; STATE.configMsg=''; render(); return; }
    try{ await api('/users/me/senha',{method:'POST',body:{atual:fd.get('atual'),nova:fd.get('nova')}}); STATE.configErr=''; STATE.configMsg='Senha alterada com sucesso.'; render(); }
    catch(err){ STATE.configErr=err.message; STATE.configMsg=''; render(); }
  });

  /* Config - novo usuario */
  var fnu=document.getElementById('f-novo-usuario');
  if(fnu) fnu.addEventListener('submit', async function(e){
    e.preventDefault(); var fd=new FormData(e.target);
    var body={nome:fd.get('nome'),usuario:fd.get('usuario'),senha:fd.get('senha')};
    if(fd.get('papel')) body.papel=fd.get('papel');
    try{ await api('/users',{method:'POST',body:body}); STATE.novoUsuarioErr=''; STATE.novoUsuarioMsg='Usuário "'+fd.get('nome')+'" adicionado.'; await loadUsers(); render(); }
    catch(err){ STATE.novoUsuarioErr=err.message; STATE.novoUsuarioMsg=''; render(); }
  });
  document.querySelectorAll('[data-action="reset-senha"]').forEach(function(b){ b.addEventListener('click',function(){STATE.resetUserId=b.getAttribute('data-id');render();}); });
  var cr=document.querySelector('[data-action="cancelar-reset"]'); if(cr) cr.addEventListener('click',function(){STATE.resetUserId=null;render();});
  var fr=document.getElementById('f-reset');
  if(fr) fr.addEventListener('submit', async function(e){
    e.preventDefault(); var uidv=e.target.getAttribute('data-id'); var fd=new FormData(e.target);
    if(fd.get('nova')!==fd.get('confirmar')){ STATE.novoUsuarioErr='As senhas não coincidem.'; render(); return; }
    try{ await api('/users/'+uidv+'/reset-senha',{method:'POST',body:{nova:fd.get('nova')}}); STATE.resetUserId=null; STATE.novoUsuarioErr=''; STATE.novoUsuarioMsg='Senha redefinida com sucesso.'; render(); }
    catch(err){ STATE.novoUsuarioErr=err.message; render(); }
  });
  document.querySelectorAll('[data-action="mudar-papel"]').forEach(function(b){ b.addEventListener('click', async function(){ var novoPapel=b.getAttribute('data-papel'); var txt=novoPapel==='super'?'Tornar este usuário SUPER (poderá apagar tudo)?':'Tornar este usuário NORMAL (só apaga lançamentos)?'; if(!confirm(txt))return; try{await api('/users/'+b.getAttribute('data-id')+'/papel',{method:'POST',body:{papel:novoPapel}}); await loadUsers(); render();}catch(err){alert(err.message);} }); });
  document.querySelectorAll('[data-action="remover-usuario"]').forEach(function(b){ b.addEventListener('click', async function(){ if(!confirm('Remover o acesso deste usuário?'))return; try{await api('/users/'+b.getAttribute('data-id'),{method:'DELETE'}); await loadUsers(); render();}catch(err){alert(err.message);} }); });

  /* Lightbox */
  var lb=document.getElementById('lb'); if(lb) lb.addEventListener('click',function(e){if(e.target===lb){STATE.lightbox=null;render();}});
  var lbc=document.querySelector('[data-action="fechar-lb"]'); if(lbc) lbc.addEventListener('click',function(){STATE.lightbox=null;render();});
  var lbp=document.querySelector('[data-action="lb-prev"]'); if(lbp) lbp.addEventListener('click',function(){var n=STATE.lightbox.photos.length;STATE.lightbox.index=(STATE.lightbox.index-1+n)%n;render();});
  var lbn=document.querySelector('[data-action="lb-next"]'); if(lbn) lbn.addEventListener('click',function(){var n=STATE.lightbox.photos.length;STATE.lightbox.index=(STATE.lightbox.index+1)%n;render();});
}

init();
})();

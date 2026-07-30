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
  stagingItens:[{nome:'',valor:''}], // lista de itens do lançamento em edição
  hodometroAviso:'',         // texto do aviso de última km (manter/alterar)
  manterHodometro:false,     // caixa "manter o mesmo hodômetro"
  ultimoHodometroVeiculo:null, // última km do veículo selecionado
  notificacoes:[],           // lista de notificações
  notifNaoLidas:0,           // quantas não lidas (badge do sino)
  sinoAberto:false,          // painel de notificações aberto
  inspections:[],            // vistorias carregadas
  inspectionPositions:[],    // posições fixas de foto
  vistoriaVeiculo:'',        // veículo selecionado para nova vistoria
  vistoriaData:'',           // data da nova vistoria
  vistoriaObs:'',            // observações
  vistoriaEditId:null,       // vistoria aberta para adicionar fotos
  vistoriaFiltro:'',         // filtro por veículo na lista
  removedPhotoIds:[],
  filtroVeiculoLancamentos:'',
  buscaResumo:'', anoMensal:new Date().getFullYear(),
  configMsg:'', configErr:'', novoUsuarioMsg:'', novoUsuarioErr:'', resetUserId:null,
  confirmDeleteVehicleId:null, confirmDeleteText:'',
  backupMsg:'', backupErr:'', backupFile:null, backupFileName:'', backupModo:'substituir',
  lightbox:null,
  busy:false
};

/* ============ Carregamento de dados ============ */
async function loadAll(){
  const [vRes, eRes] = await Promise.all([ api('/vehicles'), api('/entries') ]);
  STATE.vehicles = vRes.vehicles;
  STATE.entries = eRes.entries;
  await loadNotificacoes();
  await loadVistorias();
}
async function loadVistorias(){
  try{
    const r = await api('/inspections');
    STATE.inspections = r.inspections || [];
    if(STATE.inspectionPositions.length===0){
      const p = await api('/inspections/posicoes');
      STATE.inspectionPositions = p.posicoes || [];
    }
  }catch(e){ /* silencioso */ }
}
async function loadNotificacoes(){
  try{
    const r = await api('/notifications');
    STATE.notificacoes = r.notifications || [];
    STATE.notifNaoLidas = r.naoLidas || 0;
  }catch(e){ /* silencioso */ }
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
  var nav=[{id:'veiculos',label:'Veículos',icon:'🚗'},{id:'lancamentos',label:'Lançamentos',icon:'🧾'},{id:'resumo',label:'Resumo',icon:'📊'},{id:'vistoria',label:'Vistoria',icon:'🔍'}];
  var n=STATE.notifNaoLidas||0;
  var sinoClasse = n>0 ? 'sino tem-nao-lidas' : 'sino';
  return '<div class="app"><aside class="sidebar">'+
    '<div class="brand"><div class="brand-mark">OF</div><div class="brand-text">Oficina<span>Controle de frota</span></div></div>'+
    '<div class="user-chip">👤 <strong>'+escapeHtml(STATE.currentUser?STATE.currentUser.nome:'')+'</strong></div>'+
    nav.map(function(n){return '<button class="nav-item '+(STATE.tab===n.id?'active':'')+'" data-nav="'+n.id+'"><span class="nav-icon">'+n.icon+'</span><span class="nav-label">'+n.label+'</span></button>';}).join('')+
    '<div class="sidebar-footer">'+
      '<button class="nav-item '+(STATE.tab==='config'?'active':'')+'" data-nav="config"><span class="nav-icon">⚙️</span><span class="nav-label">Configurações</span></button>'+
      '<button class="nav-item" data-action="sair"><span class="nav-icon">↩</span><span class="nav-label">Sair</span></button>'+
    '</div></aside><main class="main">'+
      '<div class="topbar">'+
        '<button class="'+sinoClasse+'" data-action="toggle-sino" title="Notificações">'+
          '<span class="sino-icone">🔔</span>'+
          (n>0?'<span class="sino-badge">'+(n>99?'99+':n)+'</span>':'')+
        '</button>'+
      '</div>'+
      (STATE.sinoAberto?renderNotificacoes():'')+
      (STATE.tab==='veiculos'?renderVeiculos():'')+
      (STATE.tab==='lancamentos'?renderLancamentos():'')+
      (STATE.tab==='resumo'?renderResumo():'')+
      (STATE.tab==='vistoria'?renderVistoria():'')+
      (STATE.tab==='config'?renderConfig():'')+
    '</main></div>';
}

function renderNotificacoes(){
  var lista=STATE.notificacoes||[];
  var itens = lista.length===0
    ? '<div class="notif-vazio">Nenhuma notificação por enquanto.</div>'
    : lista.map(function(nt){
        var cls='notif-item'+(nt.naoLida?' nao-lida':'')+(nt.tipo==='alerta'?' alerta':'');
        var icone = nt.tipo==='alerta'?'⚠️':(nt.tipo==='veiculo'?'🚗':'🧾');
        return '<div class="'+cls+'"><span class="notif-icone">'+icone+'</span>'+
          '<div class="notif-corpo"><div class="notif-msg">'+escapeHtml(nt.mensagem)+'</div>'+
          '<div class="notif-quando">'+tempoRelativo(nt.criadoEm)+'</div></div></div>';
      }).join('');
  return '<div class="notif-overlay" data-action="fechar-sino"></div>'+
    '<div class="notif-painel">'+
      '<div class="notif-cabecalho"><strong>Notificações</strong>'+
        (lista.length>0?'<button class="notif-marcar" data-action="marcar-lidas">Marcar todas como lidas</button>':'')+
      '</div>'+
      '<div class="notif-lista">'+itens+'</div>'+
    '</div>';
}

function tempoRelativo(iso){
  try{
    var d=new Date(iso); var s=Math.floor((Date.now()-d.getTime())/1000);
    if(s<60)return 'agora';
    if(s<3600)return 'há '+Math.floor(s/60)+' min';
    if(s<86400)return 'há '+Math.floor(s/3600)+' h';
    if(s<604800)return 'há '+Math.floor(s/86400)+' dia(s)';
    return d.toLocaleDateString('pt-BR');
  }catch(e){return '';}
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
          '<div class="plate-stats">'+
            '<div><div class="plate-total-label">Total gasto</div><div class="plate-total">'+formatBRL(v.total)+'</div></div>'+
            '<div><div class="plate-total-label">KM</div><div class="plate-hodometro">'+(v.hodometro!=null?v.hodometro.toLocaleString('pt-BR')+' <span class="km-unit">km</span>':'<span style="color:var(--text-faint);font-size:14px;">—</span>')+'</div></div>'+
          '</div>'+
          '<div class="plate-actions">'+
            '<button class="btn btn-ghost btn-sm" data-action="ver-manutencoes" data-id="'+v.id+'">Manutenções</button>'+
            '<button class="btn btn-ghost btn-sm" data-action="editar-veiculo" data-id="'+v.id+'">Editar</button>'+
            (isSuper()?'<button class="btn btn-danger btn-sm" data-action="pedir-excluir-veiculo" data-id="'+v.id+'">Excluir</button>':'')+
          '</div></div></div>';
      }).join('')+'</div>')+
    '</div>';
}

/* ---------- Lancamentos ---------- */
function itensTotal(){
  return STATE.stagingItens.reduce(function(s,it){ return s + (parseFloat(it.valor)||0); }, 0);
}
function renderItensEditor(){
  var linhas = STATE.stagingItens.map(function(it,i){
    return '<div class="item-row" data-index="'+i+'">'+
      '<input class="item-nome" data-index="'+i+'" placeholder="Ex: Óleo 5W30, filtro, mão de obra…" value="'+escapeHtml(it.nome||'')+'">'+
      '<div class="item-valor-wrap"><span class="item-rs">R$</span><input class="item-valor" type="number" step="0.01" min="0" data-index="'+i+'" placeholder="0,00" value="'+(it.valor!==''&&it.valor!==undefined?it.valor:'')+'"></div>'+
      '<button type="button" class="item-remove" data-action="remover-item" data-index="'+i+'" title="Remover item"'+(STATE.stagingItens.length<=1?' style="visibility:hidden;"':'')+'>✕</button>'+
    '</div>';
  }).join('');
  return '<div class="itens-editor"><label class="itens-label">Itens / Peças e valores</label>'+
    '<div class="itens-list">'+linhas+'</div>'+
    '<button type="button" class="btn btn-ghost btn-sm" data-action="adicionar-item" style="margin-top:8px;">＋ Adicionar item</button>'+
    '<div class="itens-total"><span>Valor total</span><strong class="mono">'+formatBRL(itensTotal())+'</strong></div>'+
  '</div>';
}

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
      '<div class="field" style="margin-bottom:0;"><label>Veículo (placa)</label><select name="vehicleId" id="sel-veiculo" required>'+
        '<option value="" disabled '+(!editing?'selected':'')+'>Selecione</option>'+
        vs.map(function(v){return '<option value="'+v.id+'" '+(editing&&editing.vehicleId===v.id?'selected':'')+'>'+escapeHtml(v.placa)+' — '+escapeHtml(v.cidade)+'</option>';}).join('')+
      '</select></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Hodômetro (km)</label>'+
        '<input type="number" name="hodometro" id="input-hodometro" min="0" step="1" placeholder="Ex: 45000" value="'+(editing&&editing.hodometro!=null?editing.hodometro:'')+'"'+(STATE.manterHodometro?' disabled':'')+'>'+
        '<label class="check-manter"><input type="checkbox" id="chk-manter-hodometro"'+(STATE.manterHodometro?' checked':'')+'> Manter o mesmo hodômetro da última manutenção</label>'+
        '<div id="hodometro-aviso" class="hodometro-aviso"'+(STATE.hodometroAviso?'':' style="display:none;"')+'>'+(STATE.hodometroAviso||'')+'</div>'+
        '<div id="hodometro-bloqueio" class="hodometro-bloqueio" style="display:none;"></div>'+
      '</div>'+
      '<div class="field" style="margin-bottom:0;"><label>Data</label><input type="date" name="data" required value="'+(editing?editing.data:'')+'"></div>'+
      '<div class="field" style="margin-bottom:0;"><label>Serviço realizado</label><input name="servico" placeholder="Troca de óleo" required value="'+(editing?escapeHtml(editing.servico):'')+'"></div>'+
    '</div>'+
    renderItensEditor()+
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
      '<table class="responsive-table"><thead><tr><th>Placa</th><th>Cidade</th><th>Data</th><th>Km</th><th>Serviço</th><th>Itens</th><th class="text-right">Valor</th><th>Nota</th><th></th></tr></thead><tbody>'+
      entries.map(function(e){
        var v=getVehicle(e.vehicleId); var fc=e.fotoCount||0;
        return '<tr><td data-label="Placa" class="mono">'+(v?escapeHtml(v.placa):'—')+'</td>'+
          '<td data-label="Cidade"><span class="tag-cidade">'+(v?escapeHtml(v.cidade):'—')+'</span></td>'+
          '<td data-label="Data" class="mono">'+formatDateBR(e.data)+'</td>'+
          '<td data-label="Km" class="mono">'+(e.hodometro!=null?e.hodometro.toLocaleString('pt-BR'):'—')+'</td>'+
          '<td data-label="Serviço">'+escapeHtml(e.servico)+'</td>'+
          '<td data-label="Itens" class="text-muted">'+escapeHtml((e.itensTexto||'')||'—')+'</td>'+
          '<td data-label="Valor" class="text-right mono">'+formatBRL(e.valor)+'</td>'+
          '<td data-label="Nota">'+(fc>0?'<button class="icon-btn has-photos" data-action="ver-fotos" data-id="'+e.id+'" title="Ver fotos">📷 '+fc+'</button>':'<span style="color:var(--text-faint);font-size:12px;">—</span>')+'</td>'+
          '<td data-label="Ações"><div class="row-actions"><button class="icon-btn" data-action="editar-lancamento" data-id="'+e.id+'" title="Editar">✎</button>'+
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
        '<table class="responsive-table"><thead><tr><th>Placa</th><th>Cidade</th><th>Apelido</th><th class="text-right">Total gasto</th></tr></thead><tbody>'+
        vs.map(function(v){return '<tr><td data-label="Placa" class="mono">'+escapeHtml(v.placa)+'</td><td data-label="Cidade"><span class="tag-cidade">'+escapeHtml(v.cidade)+'</span></td><td data-label="Apelido" class="text-muted">'+escapeHtml(v.apelido||'—')+'</td><td data-label="Total gasto" class="text-right mono">'+formatBRL(v.total)+'</td></tr>';}).join('')+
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

/* ---------- Vistoria ---------- */
function renderVistoria(){
  var vs=STATE.vehicles;
  var aberta = STATE.vistoriaEditId ? STATE.inspections.find(function(x){return x.id===STATE.vistoriaEditId;}) : null;
  var html='<div class="page-header"><div><h1 class="page-title">Vistoria</h1><p class="page-sub">Registre o estado do veículo com fotos por posição.</p></div></div>';

  if(aberta){
    // painel de uma vistoria aberta: fotos por posição + observações
    var veic=getVehicle(aberta.vehicleId);
    html+='<div class="panel"><h2 class="panel-title"><span>Vistoria de '+(veic?escapeHtml(veic.placa):'—')+' — '+formatDateBR(aberta.data)+'</span>'+
      '<button class="btn btn-ghost btn-sm" data-action="fechar-vistoria">← Voltar</button></h2>'+
      '<div class="vistoria-grid">'+
      STATE.inspectionPositions.map(function(p){
        var foto=aberta.fotos.find(function(f){return f.posicao===p.chave;});
        if(foto){
          return '<div class="vistoria-pos tem-foto">'+
            '<div class="vistoria-pos-label">'+escapeHtml(p.label)+'</div>'+
            '<div class="vistoria-thumb" data-action="ver-foto-vistoria" data-url="'+foto.url+'" style="background-image:url('+foto.url+');"></div>'+
            '<button class="vistoria-remove" data-action="remover-foto-vistoria" data-id="'+foto.id+'">✕ Remover</button>'+
          '</div>';
        }
        return '<div class="vistoria-pos">'+
          '<div class="vistoria-pos-label">'+escapeHtml(p.label)+'</div>'+
          '<label class="vistoria-add"><input type="file" accept="image/*" capture="environment" data-posicao="'+p.chave+'" class="vistoria-file" style="display:none;"><span>📷 Adicionar foto</span></label>'+
        '</div>';
      }).join('')+
      '</div>'+
      '<div class="field" style="margin-top:16px;"><label>Observações</label>'+
        '<textarea id="vistoria-obs-edit" rows="3" placeholder="Riscos, amassados, itens faltando, estado geral…">'+escapeHtml(aberta.observacoes||'')+'</textarea></div>'+
      '<div style="display:flex;gap:8px;margin-top:12px;"><button class="btn btn-primary" data-action="salvar-obs-vistoria" style="width:auto;padding:11px 20px;">Salvar observações</button></div>'+
    '</div>';
    return html;
  }

  // formulário de nova vistoria
  html+='<div class="panel"><h2 class="panel-title">Nova vistoria</h2>'+
    (vs.length===0
      ? '<p class="text-muted" style="font-size:13.5px;">Cadastre um veículo antes de fazer uma vistoria.</p>'
      : '<form id="f-vistoria"><div class="grid-form">'+
        '<div class="field" style="margin-bottom:0;"><label>Veículo (placa)</label><select name="vehicleId" required>'+
          '<option value="" disabled selected>Selecione</option>'+
          vs.map(function(v){return '<option value="'+v.id+'">'+escapeHtml(v.placa)+' — '+escapeHtml(v.cidade)+'</option>';}).join('')+
        '</select></div>'+
        '<div class="field" style="margin-bottom:0;"><label>Data'+(isSuper()?'':' (hoje)')+'</label><input type="date" name="data" required value="'+hojeISO()+'"'+(isSuper()?'':' disabled title="Só um usuário super pode alterar a data."')+'>'+(isSuper()?'':'<span style="font-size:11px;color:var(--text-faint);display:block;margin-top:4px;">A data é a de hoje. Só um super pode registrar em outro dia.</span>')+'</div>'+
        '<div class="field" style="margin-bottom:0;grid-column:1/-1;"><label>Observações (opcional)</label><textarea name="observacoes" rows="2" placeholder="Estado geral do veículo…"></textarea></div>'+
        '</div>'+
        '<div style="display:flex;gap:8px;margin-top:16px;"><button class="btn btn-primary" type="submit" style="width:auto;padding:11px 20px;">Criar e adicionar fotos</button></div>'+
      '</form>')+
  '</div>';

  // lista de vistorias
  var lista=STATE.inspections;
  html+='<div class="panel"><h2 class="panel-title"><span>'+lista.length+' '+(lista.length===1?'vistoria':'vistorias')+'</span>'+
    '<select id="filtro-vistoria" style="background:var(--panel-alt);border:1px solid var(--border);color:var(--text);border-radius:7px;padding:7px 10px;font-size:12.5px;">'+
      '<option value="">Todos os veículos</option>'+
      vs.map(function(v){return '<option value="'+v.id+'" '+(STATE.vistoriaFiltro===v.id?'selected':'')+'>'+escapeHtml(v.placa)+'</option>';}).join('')+
    '</select></h2>'+
    (lista.length===0
      ? '<p class="text-muted" style="font-size:13.5px;">Nenhuma vistoria registrada ainda.</p>'
      : '<table class="responsive-table"><thead><tr><th>Placa</th><th>Data</th><th>Fotos</th><th>Observações</th><th></th></tr></thead><tbody>'+
        lista.filter(function(i){return !STATE.vistoriaFiltro||i.vehicleId===STATE.vistoriaFiltro;}).map(function(i){
          var v=getVehicle(i.vehicleId);
          return '<tr><td data-label="Placa" class="mono">'+(v?escapeHtml(v.placa):'—')+'</td>'+
            '<td data-label="Data" class="mono">'+formatDateBR(i.data)+'</td>'+
            '<td data-label="Fotos">'+i.fotos.length+' / '+STATE.inspectionPositions.length+'</td>'+
            '<td data-label="Observações" class="text-muted">'+escapeHtml((i.observacoes||'').slice(0,40)||'—')+((i.observacoes||'').length>40?'…':'')+'</td>'+
            '<td data-label="Ações"><div class="row-actions">'+
              '<button class="btn btn-ghost btn-sm" data-action="abrir-vistoria" data-id="'+i.id+'">Ver / fotos</button>'+
              '<button class="icon-btn danger" data-action="excluir-vistoria" data-id="'+i.id+'" title="Excluir">✕</button>'+
            '</div></td></tr>';
        }).join('')+'</tbody></table>')+
  '</div>';
  return html;
}

function hojeISO(){ var d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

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
    '<table class="responsive-table users-table"><thead><tr><th>Nome</th><th>Usuário</th><th>Papel</th><th></th></tr></thead><tbody>'+
    '<tr><td data-label="Nome">'+escapeHtml(STATE.currentUser.nome)+' <span class="tag-cidade">você</span></td><td data-label="Usuário" class="mono">'+escapeHtml(STATE.currentUser.usuario)+'</td><td data-label="Papel">'+papelBadge(STATE.currentUser.papel)+'</td><td></td></tr>'+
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
      return '<tr><td data-label="Nome">'+escapeHtml(u.nome)+'</td><td data-label="Usuário" class="mono">'+escapeHtml(u.usuario)+'</td><td data-label="Papel">'+papelBadge(u.papel)+'</td><td data-label="Ações">'+acoes+'</td></tr>'+
      (STATE.resetUserId===u.id?'<tr class="full-row"><td colspan="4"><div class="user-row-form"><form id="f-reset" data-id="'+u.id+'"><div class="grid-form">'+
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
    '</div></form></div>'+
    (isSuper()? renderBackupPanel() : '');
}

function renderBackupPanel(){
  return '<div class="panel" style="max-width:560px;"><h2 class="panel-title">Backup e restauração</h2>'+
    (STATE.backupErr?'<div class="auth-error">'+escapeHtml(STATE.backupErr)+'</div>':'')+
    (STATE.backupMsg?'<div class="auth-success">'+escapeHtml(STATE.backupMsg)+'</div>':'')+
    '<p style="font-size:13px;color:var(--text-muted);margin-top:0;line-height:1.6;">Baixe um arquivo <strong>.zip</strong> com todos os dados e fotos, ou restaure a partir de um backup. Guarde o arquivo em local seguro.</p>'+
    '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:18px;">'+
      '<button class="btn btn-primary" data-action="exportar-backup" '+(STATE.busy?'disabled style="opacity:0.6;"':'')+' style="width:auto;padding:11px 20px;">⬇ Exportar backup (.zip)</button>'+
      '<button class="btn btn-ghost" data-action="exportar-planilha" '+(STATE.busy?'disabled style="opacity:0.6;"':'')+' style="width:auto;padding:11px 20px;">📊 Exportar planilha (.xlsx)</button>'+
      (STATE.busy?'<span class="text-muted" style="font-size:13px;">Processando…</span>':'')+
    '</div>'+
    '<p style="font-size:11.5px;color:var(--text-faint);margin:-8px 0 18px;line-height:1.5;">O <strong>.zip</strong> serve para restaurar o sistema (inclui fotos). A <strong>planilha .xlsx</strong> serve para abrir no Excel/Google Sheets, com abas de lançamentos, veículos e resumo.</p>'+
    '<div style="border-top:1px solid var(--border);padding-top:16px;">'+
      '<h3 style="font-family:var(--font-display);font-size:13px;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 12px;color:var(--text-muted);">Restaurar um backup</h3>'+
      '<div class="field"><label>Arquivo de backup (.zip)</label>'+
        '<label class="file-label"><span>📁 '+(STATE.backupFileName?escapeHtml(STATE.backupFileName):'Escolher arquivo…')+'</span><input type="file" id="input-backup-file" accept=".zip"></label>'+
      '</div>'+
      '<div class="field"><label>O que fazer com os dados atuais?</label>'+
        '<select id="select-modo-import">'+
          '<option value="substituir" '+(STATE.backupModo==='substituir'?'selected':'')+'>Substituir tudo (apaga o atual e restaura o backup)</option>'+
          '<option value="mesclar" '+(STATE.backupModo==='mesclar'?'selected':'')+'>Adicionar ao atual (mesclar sem apagar)</option>'+
        '</select>'+
      '</div>'+
      '<button class="btn btn-danger" data-action="importar-backup" '+((!STATE.backupFile||STATE.busy)?'disabled style="opacity:0.5;cursor:not-allowed;"':'')+' style="width:auto;padding:11px 20px;">⬆ Restaurar backup</button>'+
      '<p style="font-size:11.5px;color:var(--text-faint);margin-top:10px;line-height:1.5;">A opção “Substituir tudo” apaga os dados atuais antes de restaurar. Sua própria conta é preservada para você não perder o acesso. A opção “Adicionar” mantém o que já existe e traz o que faltar do backup.</p>'+
    '</div>'+
  '</div>';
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
      STATE.stagingFiles=[]; STATE.existingPhotos=[]; STATE.removedPhotoIds=[]; STATE.stagingItens=[{nome:'',valor:''}]; STATE.hodometroAviso=''; STATE.manterHodometro=false; STATE.ultimoHodometroVeiculo=null;
      STATE.configMsg=''; STATE.configErr=''; STATE.novoUsuarioMsg=''; STATE.novoUsuarioErr=''; STATE.resetUserId=null;
      STATE.backupMsg=''; STATE.backupErr=''; STATE.backupFile=null; STATE.backupFileName=''; STATE.backupModo='substituir';
      STATE.vistoriaEditId=null;
      if(STATE.tab==='config'){ loadUsers().then(render); return; }
      render();
    });
  });
  var sair=document.querySelector('[data-action="sair"]');
  if(sair) sair.addEventListener('click', async function(){ try{await api('/logout',{method:'POST'});}catch(e){} STATE.currentUser=null; STATE.screen='login'; STATE.loginError=''; render(); });

  /* Sino de notificações */
  var sino=document.querySelector('[data-action="toggle-sino"]');
  if(sino) sino.addEventListener('click', async function(){
    STATE.sinoAberto=!STATE.sinoAberto;
    if(STATE.sinoAberto){ await loadNotificacoes(); }
    render();
  });
  var fecharSino=document.querySelector('[data-action="fechar-sino"]');
  if(fecharSino) fecharSino.addEventListener('click',function(){ STATE.sinoAberto=false; render(); });
  var marcarLidas=document.querySelector('[data-action="marcar-lidas"]');
  if(marcarLidas) marcarLidas.addEventListener('click', async function(){
    try{ await api('/notifications/marcar-lidas',{method:'POST'}); }catch(e){}
    await loadNotificacoes();
    render();
  });

  /* Vistoria */
  var fVist=document.getElementById('f-vistoria');
  if(fVist) fVist.addEventListener('submit', async function(e){
    e.preventDefault();
    var fd=new FormData(e.target);
    try{
      var r=await api('/inspections',{method:'POST',body:{vehicleId:fd.get('vehicleId'),data:fd.get('data')||hojeISO(),observacoes:fd.get('observacoes')}});
      await loadVistorias();
      STATE.vistoriaEditId=r.id; // abre direto para adicionar fotos
      render();
    }catch(err){ alert(err.message); }
  });
  document.querySelectorAll('[data-action="abrir-vistoria"]').forEach(function(b){
    b.addEventListener('click',function(){ STATE.vistoriaEditId=b.getAttribute('data-id'); render(); window.scrollTo(0,0); });
  });
  var fecharVist=document.querySelector('[data-action="fechar-vistoria"]');
  if(fecharVist) fecharVist.addEventListener('click',function(){ STATE.vistoriaEditId=null; render(); });
  var filtroVist=document.getElementById('filtro-vistoria');
  if(filtroVist) filtroVist.addEventListener('change',function(){ STATE.vistoriaFiltro=filtroVist.value; render(); });

  // upload de foto por posição
  document.querySelectorAll('.vistoria-file').forEach(function(inp){
    inp.addEventListener('change', async function(e){
      var f=(e.target.files||[])[0]; if(!f) return;
      var posicao=inp.getAttribute('data-posicao');
      try{
        var blob=await compressToBlob(f,1280,0.72);
        var form=new FormData();
        form.append('foto', blob, 'vistoria.jpg');
        form.append('posicao', posicao);
        STATE.busy=true; render();
        await apiUpload('/inspections/'+STATE.vistoriaEditId+'/foto', form);
        await loadVistorias();
        STATE.busy=false; render();
      }catch(err){ STATE.busy=false; alert(err.message); render(); }
    });
  });
  document.querySelectorAll('[data-action="remover-foto-vistoria"]').forEach(function(b){
    b.addEventListener('click', async function(){
      if(!confirm('Remover esta foto?'))return;
      try{ await api('/inspections/foto/'+b.getAttribute('data-id'),{method:'DELETE'}); await loadVistorias(); render(); }
      catch(err){ alert(err.message); }
    });
  });
  document.querySelectorAll('[data-action="ver-foto-vistoria"]').forEach(function(b){
    b.addEventListener('click',function(){ STATE.lightbox={photos:[{url:b.getAttribute('data-url')}],index:0}; render(); });
  });
  var salvarObs=document.querySelector('[data-action="salvar-obs-vistoria"]');
  if(salvarObs) salvarObs.addEventListener('click', async function(){
    var insp=STATE.inspections.find(function(x){return x.id===STATE.vistoriaEditId;});
    if(!insp) return;
    var obs=document.getElementById('vistoria-obs-edit').value;
    try{ await api('/inspections/'+insp.id,{method:'PUT',body:{vehicleId:insp.vehicleId,data:insp.data,observacoes:obs}}); await loadVistorias(); alert('Observações salvas.'); render(); }
    catch(err){ alert(err.message); }
  });
  document.querySelectorAll('[data-action="excluir-vistoria"]').forEach(function(b){
    b.addEventListener('click', async function(){
      if(!confirm('Excluir esta vistoria e todas as suas fotos?'))return;
      try{ await api('/inspections/'+b.getAttribute('data-id'),{method:'DELETE'}); await loadVistorias(); render(); }
      catch(err){ alert(err.message); }
    });
  });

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
  document.querySelectorAll('[data-action="ver-manutencoes"]').forEach(function(b){ b.addEventListener('click',function(){ STATE.tab='lancamentos'; STATE.filtroVeiculoLancamentos=b.getAttribute('data-id'); STATE.editingEntryId=null; STATE.stagingFiles=[]; STATE.existingPhotos=[]; STATE.stagingItens=[{nome:'',valor:''}]; STATE.hodometroAviso=''; STATE.manterHodometro=false; STATE.ultimoHodometroVeiculo=null; render(); }); });
  var cv=document.querySelector('[data-action="cancelar-veiculo"]'); if(cv) cv.addEventListener('click',function(){STATE.editingVehicleId=null;render();});

  /* Lancamentos - filtro */
  var fsel=document.getElementById('filtro-veiculo'); if(fsel) fsel.addEventListener('change',function(){STATE.filtroVeiculoLancamentos=fsel.value;render();});

  /* Hodômetro - ao selecionar veículo, mostra última km e pergunta manter/alterar */
  var selVeic=document.getElementById('sel-veiculo');
  if(selVeic) selVeic.addEventListener('change', async function(){
    var vid=selVeic.value;
    var avisoEl=document.getElementById('hodometro-aviso');
    STATE.ultimoHodometroVeiculo=null;
    if(!vid){ if(avisoEl){avisoEl.style.display='none';} return; }
    try{
      var r=await api('/entries/ultimo-hodometro/'+vid);
      var km=r.hodometro;
      STATE.ultimoHodometroVeiculo=km;
      var inp=document.getElementById('input-hodometro');
      // se a caixa "manter" está marcada, já preenche com a última km
      if(STATE.manterHodometro && km!=null && inp){ inp.value=km; }
      if(km==null){
        if(avisoEl){ avisoEl.innerHTML='Nenhum hodômetro registrado ainda para este veículo. Informe a km atual.'; avisoEl.style.display='block'; }
      } else {
        var kmFmt=km.toLocaleString('pt-BR');
        if(avisoEl){
          avisoEl.innerHTML='Última km registrada: <b>'+kmFmt+' km</b>. Deseja manter esse valor ou alterar?'+
            '<div class="aviso-acoes">'+
              '<button type="button" class="aviso-btn" data-action="hodometro-manter" data-km="'+km+'">Manter '+kmFmt+' km</button>'+
              '<button type="button" class="aviso-btn" data-action="hodometro-alterar">Alterar (digitar nova)</button>'+
            '</div>';
          avisoEl.style.display='block';
          var bM=avisoEl.querySelector('[data-action="hodometro-manter"]');
          if(bM) bM.addEventListener('click',function(){ var inp=document.getElementById('input-hodometro'); if(inp){inp.value=bM.getAttribute('data-km');} avisoEl.style.display='none'; });
          var bA=avisoEl.querySelector('[data-action="hodometro-alterar"]');
          if(bA) bA.addEventListener('click',function(){ var inp=document.getElementById('input-hodometro'); if(inp){inp.value='';inp.focus();} avisoEl.style.display='none'; });
        }
      }
    }catch(err){ if(avisoEl){avisoEl.style.display='none';} }
  });

  /* Checkbox "manter o mesmo hodômetro" */
  var chkManter=document.getElementById('chk-manter-hodometro');
  if(chkManter) chkManter.addEventListener('change',function(){
    STATE.manterHodometro=chkManter.checked;
    var inp=document.getElementById('input-hodometro');
    if(chkManter.checked){
      // preenche com a última km (se já conhecida) e trava o campo
      if(STATE.ultimoHodometroVeiculo!=null && inp){ inp.value=STATE.ultimoHodometroVeiculo; }
      if(inp) inp.disabled=true;
    } else {
      if(inp) inp.disabled=false;
    }
  });

  /* Aviso ao vivo: usuário normal não pode registrar km menor que a última */
  var inpHodo=document.getElementById('input-hodometro');
  if(inpHodo) inpHodo.addEventListener('input',function(){
    var alertaEl=document.getElementById('hodometro-bloqueio');
    if(!alertaEl) return;
    var val=parseInt(inpHodo.value,10);
    var ultima=STATE.ultimoHodometroVeiculo;
    if(!isSuper() && ultima!=null && !isNaN(val) && val<ultima){
      alertaEl.innerHTML='⚠️ '+val.toLocaleString('pt-BR')+' km é menor que o último ('+ultima.toLocaleString('pt-BR')+' km). Só um usuário super pode registrar uma km menor.';
      alertaEl.style.display='block';
    } else {
      alertaEl.style.display='none';
    }
  });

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
    // monta itens a partir do estado (ignora linhas totalmente vazias)
    var itens=STATE.stagingItens
      .map(function(it){ return {nome:(it.nome||'').trim(), valor:parseFloat(it.valor)||0}; })
      .filter(function(it){ return it.nome!=='' || it.valor>0; });
    var hodo=fd.get('hodometro');
    if(STATE.manterHodometro && STATE.ultimoHodometroVeiculo!=null){ hodo=STATE.ultimoHodometroVeiculo; }
    var body={vehicleId:fd.get('vehicleId'),data:fd.get('data'),servico:fd.get('servico'),itens:itens,hodometro:hodo};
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
      STATE.editingEntryId=null; STATE.stagingFiles=[]; STATE.existingPhotos=[]; STATE.removedPhotoIds=[]; STATE.stagingItens=[{nome:'',valor:''}]; STATE.hodometroAviso=''; STATE.manterHodometro=false; STATE.ultimoHodometroVeiculo=null;
      await loadAll(); STATE.busy=false; render();
    }catch(err){ STATE.busy=false; alert(err.message); }
  });
  document.querySelectorAll('[data-action="editar-lancamento"]').forEach(function(b){
    b.addEventListener('click', async function(){
      var id=b.getAttribute('data-id'); STATE.editingEntryId=id; STATE.stagingFiles=[]; STATE.removedPhotoIds=[];
      var ent=STATE.entries.find(function(x){return x.id===id;});
      if(ent && ent.itens && ent.itens.length>0){
        STATE.stagingItens=ent.itens.map(function(it){ return {nome:it.nome, valor:String(it.valor)}; });
      } else {
        STATE.stagingItens=[{nome:'',valor:''}];
      }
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
  var cl=document.querySelector('[data-action="cancelar-lancamento"]'); if(cl) cl.addEventListener('click',function(){STATE.editingEntryId=null;STATE.stagingFiles=[];STATE.existingPhotos=[];STATE.removedPhotoIds=[];STATE.stagingItens=[{nome:'',valor:''}];STATE.hodometroAviso=''; STATE.manterHodometro=false; STATE.ultimoHodometroVeiculo=null;render();});

  /* Itens do lançamento */
  document.querySelectorAll('.item-nome').forEach(function(inp){
    inp.addEventListener('input',function(){ var i=parseInt(inp.getAttribute('data-index')); STATE.stagingItens[i].nome=inp.value; });
  });
  document.querySelectorAll('.item-valor').forEach(function(inp){
    inp.addEventListener('input',function(){
      var i=parseInt(inp.getAttribute('data-index')); STATE.stagingItens[i].valor=inp.value;
      // atualiza só o total ao vivo, sem re-render (para não perder o foco)
      var tot=document.querySelector('.itens-total strong'); if(tot) tot.textContent=formatBRL(itensTotal());
    });
  });
  var addItem=document.querySelector('[data-action="adicionar-item"]');
  if(addItem) addItem.addEventListener('click',function(){
    STATE.stagingItens.push({nome:'',valor:''});
    render();
    // foca o campo de nome do novo item
    var campos=document.querySelectorAll('.item-nome'); if(campos.length) campos[campos.length-1].focus();
  });
  document.querySelectorAll('[data-action="remover-item"]').forEach(function(b){
    b.addEventListener('click',function(){
      var i=parseInt(b.getAttribute('data-index'));
      STATE.stagingItens.splice(i,1);
      if(STATE.stagingItens.length===0) STATE.stagingItens=[{nome:'',valor:''}];
      render();
    });
  });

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

  /* Backup */
  var expBtn=document.querySelector('[data-action="exportar-backup"]');
  if(expBtn) expBtn.addEventListener('click', async function(){
    STATE.backupErr=''; STATE.backupMsg=''; STATE.busy=true; render();
    try{
      var res=await fetch('/api/backup/export', { credentials:'same-origin' });
      if(!res.ok){ var j={}; try{j=await res.json();}catch(e){} throw new Error(j.error||('Erro '+res.status)); }
      var blob=await res.blob();
      var url=URL.createObjectURL(blob);
      var a=document.createElement('a');
      a.href=url;
      a.download='backup-oficina-'+new Date().toISOString().slice(0,10)+'.zip';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      STATE.busy=false; STATE.backupMsg='Backup exportado com sucesso.'; render();
    }catch(err){ STATE.busy=false; STATE.backupErr=err.message; render(); }
  });
  var planBtn=document.querySelector('[data-action="exportar-planilha"]');
  if(planBtn) planBtn.addEventListener('click', async function(){
    STATE.backupErr=''; STATE.backupMsg=''; STATE.busy=true; render();
    try{
      var res=await fetch('/api/backup/planilha', { credentials:'same-origin' });
      if(!res.ok){ var j={}; try{j=await res.json();}catch(e){} throw new Error(j.error||('Erro '+res.status)); }
      var blob=await res.blob();
      var url=URL.createObjectURL(blob);
      var a=document.createElement('a');
      a.href=url;
      a.download='oficina-dados-'+new Date().toISOString().slice(0,10)+'.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      STATE.busy=false; STATE.backupMsg='Planilha exportada com sucesso.'; render();
    }catch(err){ STATE.busy=false; STATE.backupErr=err.message; render(); }
  });
  var bkFile=document.getElementById('input-backup-file');
  if(bkFile) bkFile.addEventListener('change', function(e){
    var f=(e.target.files||[])[0];
    STATE.backupFile=f||null; STATE.backupFileName=f?f.name:''; STATE.backupMsg=''; STATE.backupErr=''; render();
  });
  var bkModo=document.getElementById('select-modo-import');
  if(bkModo) bkModo.addEventListener('change', function(){ STATE.backupModo=bkModo.value; });
  var impBtn=document.querySelector('[data-action="importar-backup"]');
  if(impBtn) impBtn.addEventListener('click', async function(){
    if(!STATE.backupFile) return;
    var modoTxt = STATE.backupModo==='substituir'
      ? 'SUBSTITUIR todos os dados atuais pelos do backup? Esta ação não pode ser desfeita.'
      : 'Adicionar (mesclar) os dados do backup aos atuais?';
    if(!confirm(modoTxt)) return;
    STATE.backupErr=''; STATE.backupMsg=''; STATE.busy=true; render();
    try{
      var form=new FormData();
      form.append('backup', STATE.backupFile);
      form.append('modo', STATE.backupModo);
      var res=await fetch('/api/backup/import', { method:'POST', body:form, credentials:'same-origin' });
      var j={}; try{j=await res.json();}catch(e){}
      if(!res.ok) throw new Error(j.error||('Erro '+res.status));
      // recarrega dados e usuário atual
      STATE.busy=false;
      STATE.backupFile=null; STATE.backupFileName='';
      await loadAll(); await loadUsers();
      STATE.backupMsg='Backup restaurado com sucesso.';
      render();
    }catch(err){ STATE.busy=false; STATE.backupErr=err.message; render(); }
  });

  /* Lightbox */
  var lb=document.getElementById('lb'); if(lb) lb.addEventListener('click',function(e){if(e.target===lb){STATE.lightbox=null;render();}});
  var lbc=document.querySelector('[data-action="fechar-lb"]'); if(lbc) lbc.addEventListener('click',function(){STATE.lightbox=null;render();});
  var lbp=document.querySelector('[data-action="lb-prev"]'); if(lbp) lbp.addEventListener('click',function(){var n=STATE.lightbox.photos.length;STATE.lightbox.index=(STATE.lightbox.index-1+n)%n;render();});
  var lbn=document.querySelector('[data-action="lb-next"]'); if(lbn) lbn.addEventListener('click',function(){var n=STATE.lightbox.photos.length;STATE.lightbox.index=(STATE.lightbox.index+1)%n;render();});
}

init();
})();

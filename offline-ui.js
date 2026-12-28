// Module ES à importer après la création du DOM. Aucun effet de bord à l’import.
const base = new URL('./',import.meta.url);
const script = new URL('sw.js',base).href;
let singleton;

// À appeler à la frontière du service optionnel avec un geste explicite de la session.
export function mayUseRemoteService({userInitiated = false} = {}) {
  const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
  return userInitiated === true && !local && location.protocol === 'https:' && navigator.onLine
    && !document.documentElement.hasAttribute('data-hime-offline')
    && (navigator.serviceWorker?.controller?.scriptURL !== script || document.documentElement.dataset.himeRemote==='on');
}

function rpc(worker,type,progress) {
  return new Promise((resolve,reject) => {
    const channel = new MessageChannel();
    let timer;
    function finish(fn,value) { clearTimeout(timer); channel.port1.close(); fn(value); }
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(() => finish(reject,Error('Le worker hors ligne ne répond plus.')),300000);
    }
    channel.port1.onmessage = ({data}) => {
      if (data.progress) { arm(); progress(data.progress); }
      else if (data.error) finish(reject,Error(data.error));
      else finish(resolve,data.result);
    };
    arm();
    try { worker.postMessage({type},[channel.port2]); }
    catch (e) { finish(reject,e); }
  });
}

function waitForWorker(worker,registration,diagnostic) {
  return new Promise((resolve,reject) => {
    const timer=setTimeout(()=>{
      worker.removeEventListener('statechange',changed);
      reject(Error('Installation trop longue. Relance la préparation pour vérifier les fichiers déjà reçus.'));
    },600000);
    function changed() {
      const state = worker.state;
      const waiting = state === 'installed' && registration.active;
      if (state !== 'activated' && state !== 'redundant' && !waiting) return;
      worker.removeEventListener('statechange',changed);
      clearTimeout(timer);
      if (state === 'redundant') reject(Error(diagnostic() || 'Installation interrompue. Relance la préparation pour reprendre les fichiers déjà vérifiés.'));
      else resolve(waiting ? 'waiting' : 'ready');
    }
    worker.addEventListener('statechange',changed); changed();
  });
}

export function initOfflineUI({
  button = document.getElementById('offline'),
  status = document.getElementById('offlineStatus'),
  onStatus = () => {}
} = {}) {
  if (singleton) return singleton;
  const sw = navigator.serviceWorker;
  const supported = !!(isSecureContext && sw && globalThis.caches && crypto.subtle);
  let state = 'idle', busy, action = 'install', failure='';
  const upgrade=document.getElementById('offlineUpgrade');
  const labels = {idle:'Préparer le hors connexion', working:'Préparation en cours…', verifying:'Vérification en cours…',
    ready:'Vérifier le hors connexion', repair:'Réparer le hors connexion', waiting:'Mise à jour prête', unsupported:'Hors connexion indisponible'};
  function emit(next,message,extra={}) {
    state = next;
    if (button) {
      const label = button.querySelector('[data-offline-label]') || button;
      label.textContent = labels[next];
      button.disabled = ['working','verifying','waiting','unsupported'].includes(next);
    }
    if (upgrade) {
      if (extra.compact || next==='ready') upgrade.hidden=!extra.compact;
      upgrade.disabled=['working','verifying','waiting','unsupported'].includes(next);
    }
    if (status) status.textContent = message;
    onStatus({state:next,message,...extra});
    return {state:next,message,...extra};
  }
  function progress(p) {
    const verified = action === 'verify';
    emit(verified?'verifying':'working',(verified?'Vérification':'Préparation')+' · '+p.count+'/'+p.total+
      ' fichiers · '+Math.round(p.loaded/1048576)+' / '+Math.ceil(p.bytes/1048576)+' Mio',p);
  }
  function ready(info) {
    if (info.state === 'missing') return emit('repair','Le cache local est absent. Relance la préparation.');
    if (info.core) return emit('ready','Studio seul · '+info.total+' fichiers. Montage et export disponibles hors connexion. Les exemples, la page tout-en-un et les modèles nécessitent une connexion ou le ZIP complet.',info);
    if (info.compact) return emit('ready','Mode léger · '+info.total+' fichiers · '+Math.ceil(info.bytes/1048576)+' Mio. Montage et export disponibles hors connexion. Les démos vidéo et les modèles de chant et de voix nécessitent une connexion ou le ZIP complet.',info);
    return emit('ready','Utilisable hors connexion · '+info.total+' fichiers · '+Math.ceil(info.bytes/1048576)+' Mio.',info);
  }
  async function ownRegistration() {
    const r = await sw.getRegistration(base.href);
    if (!r || r.scope !== base.href) return null;
    if ([r.active,r.waiting,r.installing].some(w => w && w.scriptURL !== script)) throw Error('Un autre service worker utilise déjà ce périmètre.');
    return r;
  }
  async function inspect() {
    if (!supported) return emit('unsupported','Utilise HTTPS ou le lanceur local dans un navigateur compatible.');
    const r = await ownRegistration();
    if (r?.waiting) return emit('waiting','Mise à jour vérifiée. Ferme les onglets Hime puis rouvre le studio.');
    if (r?.active) return ready(await rpc(r.active,'HIME_STATUS',progress));
    return emit('idle','Le bouton conserve le studio et tous ses modèles sur cet appareil.');
  }
  async function perform(kind) {
    await api.ready;
    if (!supported) throw Error('Stockage hors connexion indisponible.');
    const previous = state;
    action = kind;failure='';
    emit(kind === 'verify' ? 'verifying':'working',kind === 'verify' ? 'Vérification des empreintes…':'Préparation de tous les fichiers…');
    let r = await ownRegistration();
    if (kind === 'verify') {
      if (!r?.active) return emit('idle','Prépare d’abord le studio sur cet appareil.');
      const local = await rpc(r.active,'HIME_VERIFY',progress);
      if (navigator.onLine && !r.installing && !r.waiting) {
        try { await r.update(); } catch { return ready(local); }
      }
      const update=r.waiting || r.installing;
      if (update) {
        try {
          if (await waitForWorker(update,r,()=>failure)==='waiting')
            return emit('waiting','Mise à jour vérifiée. Ferme les onglets Hime puis rouvre le studio.');
        } catch (e) {
          return emit('ready','Copie locale vérifiée. Mise à jour reportée. '+e.message,local);
        }
      }
      return ready(local);
    }
    if (!r) r = await sw.register(script,{scope:base.href,updateViaCache:'none'});
    else if (!r.installing && !r.waiting) {
      try { await r.update(); } catch (e) { if (!r.active) throw e; }
    }
    const candidate = r.installing || r.waiting;
    if (candidate && await waitForWorker(candidate,r,()=>failure) === 'waiting') {
      return emit('waiting','Mise à jour vérifiée. Ferme les onglets Hime puis rouvre le studio.');
    }
    const active = r.active;
    if (!active) throw Error('Installation incomplète. Réessaie depuis le lanceur ou le site.');
    if (kind==='upgrade' && !candidate) {
      try { return ready(await rpc(active,'HIME_REPAIR',progress)); }
      catch (e) {
        const info=await rpc(active,'HIME_STATUS',progress);
        if (info.state!=='ready') throw e;
        return emit('ready','Montage et export toujours disponibles hors connexion. Pack complet reporté. '+e.message,info);
      }
    }
    if (previous === 'repair' && !candidate) return ready(await rpc(active,'HIME_REPAIR',progress));
    const info = await rpc(active,'HIME_STATUS',progress);
    if (info.state === 'missing') return ready(await rpc(active,'HIME_REPAIR',progress));
    return ready(info);
  }
  function run(kind) {
    if (!busy) busy = perform(kind).catch(e => {
      emit('repair',e.message); throw e;
    }).finally(() => { busy = null; });
    return busy;
  }
  const api = {install:() => run('install'), verify:() => run('verify'),
    get state() { return state; }, ready:null};
  singleton = api;
  if (sw) sw.addEventListener('message',({data}) => {
    if (data?.type!=='HIME_PROGRESS'||data.scope!==base.href) return;
    if (data.failure) {
      failure=data.failure;
      if (state==='repair'&&!busy) emit('repair',failure);
    } else if (busy) progress(data);
  });
  if (upgrade) upgrade.addEventListener('click',()=>run('upgrade').catch(()=>{}));
  if (button) button.addEventListener('click',() => {
    (state === 'ready' ? api.verify() : api.install()).catch(() => {});
  });
  api.ready = inspect().catch(e => emit('repair',e.message));
  return api;
}

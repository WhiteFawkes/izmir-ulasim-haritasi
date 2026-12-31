// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { today, nowMs, DAY } from './clock.js';
import { watchNotices } from './notices.js';
import { invalidFeed } from './reliability.js?v=9';
import { storageKey, routeKey, readRoutes, resolveRoute, nextDeparture } from './favorite-routes.js?v=18';

const description=route=>route.origin+' → '+route.destination;
const caption=route=>route.service+' · '+description(route);

function element(tag,text) {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}

export function createFavorites({current,context,activate}) {
  const $=id=>document.getElementById(id);
  const dialog=$('favorites'), trigger=$('favorites-open'), list=$('favorites-list');
  const add=$('favorites-add'), edit=$('favorites-edit'), close=$('favorites-close');
  const note=$('favorites-note'), status=$('favorites-status');
  let routes=[], editing=false, revision=0, timer, temporary=false,stopNotices;
  try { routes=readRoutes(localStorage.getItem(storageKey)); }
  catch { temporary=true; }

  function saved(route) {
    return route && routes.some(item=>routeKey(item)===routeKey(route));
  }
  function sync() {
    const route=current();
    const recorded=!!saved(route);
    trigger.classList.toggle('saved',recorded);
    trigger.title=recorded ? 'Favorilerim · Bu güzergâh kayıtlı' : 'Favorilerim';
    trigger.setAttribute('aria-label',trigger.title);
    add.hidden=editing || !route || recorded;
    add.querySelector('small').textContent=route ? caption(route) : '';
  }

  function stop() {
    revision++;
    clearTimeout(timer);
  }
  function store(next) {
    routes=next;
    try {
      localStorage.setItem(storageKey,JSON.stringify(routes));
      temporary=false;
    } catch { temporary=true; }
    editing=false;
    render();
  }

  async function openRoute(route) {
    stop();
    const id=revision;
    status.textContent='Güzergâh açılıyor…';
    try {
      const ctx=await context(route);
      if (id!==revision || !dialog.open) return;
      const resolved=resolveRoute(route,ctx);
      if (!resolved) {
        status.textContent='Bu güzergâh değişmiş olabilir. Hattı ve durakları yeniden seçin.';
        return refresh();
      }
      dialog.close();
      activate(route,resolved);
      return;
    } catch {
      if (id===revision) status.textContent='Hat yüklenemedi. Yeniden deneyin.';
    }
    if (id===revision) refresh();
  }

  // Only query while open. Keep a slow remote timetable from blocking the list.
  async function refresh() {
    stop();
    if (!dialog.open || editing || document.hidden || !routes.length) return;
    const id=revision, date=today(), queue=[...list.children];
    const remote=row=>['izban','izdeniz'].includes(row.dataset.mode);
    queue.sort((a,b)=>Number(remote(a))-Number(remote(b)));
    const active=()=>id===revision && dialog.open && !document.hidden;
    async function run() {
      while (active() && queue.length) {
        const row=queue.shift(), route=routes[Number(row.dataset.index)];
        const time=row.querySelector('strong');
        let label;
        try {
          const ctx=await context(route);
          if (!active()) return;
          const resolved=resolveRoute(route,ctx,date);
          if (!resolved) label='Hat değişti';
          else {
            const {departureLabel}=await import('./near-departures.js?v=18');
            if (!active()) return;
            const depart=await nextDeparture(route,resolved,ctx,date);
            const at=nowMs();
            if (depart==null) label=route.mode==='izban' ? 'Bugün başka sefer yok' : 'Sefer yok';
            else if (depart<at) label='Yenileniyor…';
            else label=departureLabel(depart,at);
          }
        } catch (error) {
          label=error.message===invalidFeed ? 'Tarife yok' : 'Saat alınamadı';
        }
        if (active() && date===today()) time.textContent=label;
      }
    }
    await Promise.all([run(),run()]);
    if (active()) {
      const remaining=date===today() ? DAY-nowMs() : 0;
      timer=setTimeout(refresh,Math.min(20000,remaining+100));
    }
  }

  function editor(route) {
    const row=element('div','');
    const field=element('input','');
    field.maxLength=40;
    field.value=route.alias;
    field.placeholder='Özel ad (isteğe bağlı)';
    field.setAttribute('aria-label',caption(route)+' için özel ad');
    const remove=element('button','Kaldır');
    remove.setAttribute('aria-pressed','false');
    remove.onclick=()=>{
      field.disabled=!field.disabled;
      remove.setAttribute('aria-pressed',String(field.disabled));
      remove.textContent=field.disabled ? 'Geri al' : 'Kaldır';
    };
    row.append(element('small',caption(route)),field,remove);
    return row;
  }

  function journey(route,index) {
    const row=element('button','');
    row.dataset.mode=route.mode;
    row.dataset.index=index;
    const title=element('span',route.alias || description(route));
    title.prepend(element('small',route.service));
    if (route.alias) title.append(element('small',description(route)));
    if (route.mode==='eshot') {
      const notice=element('small','');
      notice.className='favorite-notice';
      notice.hidden=true;
      title.append(notice);
    }
    row.append(title,element('strong','…'));
    row.onclick=()=>openRoute(route);
    return row;
  }

  function render() {
    stop();
    sync();
    status.textContent=temporary ? 'Tarayıcı depolaması kapalı. Değişiklikler yalnızca bu sayfada geçerli.' : '';
    edit.hidden=!routes.length;
    edit.textContent=editing ? 'Bitti' : 'Düzenle';
    close.textContent=editing ? 'Vazgeç' : 'Kapat';
    note.textContent=editing ? 'Değişiklikleri kaydetmek için Bitti’ye dokunun.' :
      routes.length ? (navigator.onLine ? 'Sıradaki kalkışlar · Tarife tahmini' : 'Çevrimdışı · Kayıtlı tarifeler') :
      add.hidden ? 'Kaydetmek için geçerli bir güzergâh seçin.' : 'Favorileriniz bu tarayıcıda saklanır.';
    list.replaceChildren(...routes.map(editing ? editor : journey));
    stopNotices?.();
    if (!editing && routes.some(r=>r.mode==='eshot')) {
      stopNotices=watchNotices(({lines})=>{
        for (const badge of list.querySelectorAll('.favorite-notice')) {
          const route=routes[badge.closest('button').dataset.index];
          const items=lines.get(route.line);
          badge.hidden=!items;
          badge.textContent=items ? 'Duyuru · '+items[0].title : '';
        }
      });
    }
    refresh();
  }

  trigger.onclick=()=>{
    editing=false;
    dialog.showModal();
    render();
  };
  add.onclick=()=>{
    const route=current();
    if (route && !saved(route)) {
      store([route,...routes]);
      list.firstElementChild.focus();
    }
  };
  edit.onclick=()=>{
    if (!editing) {
      editing=true;
      render();
      return;
    }
    const fields=[...list.querySelectorAll('input')];
    store(routes.flatMap((route,i)=>fields[i].disabled ? [] : [{...route,alias:fields[i].value.trim()}]));
    if (edit.hidden) close.focus();
  };
  close.onclick=()=>{
    if (!editing) return dialog.close();
    editing=false;
    render();
  };
  dialog.onclose=()=>{ stop(); stopNotices?.(); editing=false; };
  const connection=()=>{ if (dialog.open && !editing) render(); };
  window.addEventListener('online',connection);
  window.addEventListener('offline',connection);
  document.addEventListener('visibilitychange',()=>{
    if (!dialog.open) return;
    if (document.hidden) stop();
    else refresh();
  });
  window.addEventListener('storage',event=>{
    if (event.key!==storageKey && event.key!==null) return;
    if (event.storageArea===sessionStorage) return;
    routes=readRoutes(event.newValue);
    editing=false;
    if (dialog.open) render();
    else sync();
  });
  return {sync};
}

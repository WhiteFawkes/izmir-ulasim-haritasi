// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
(() => {
  const $=id=>document.getElementById(id);
  const open=$('install-open'), dialog=$('install'), install=$('install-now');
  const status=$('install-status'), help=$('install-help');
  const installed=matchMedia('(display-mode: standalone)');
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  let invitation;

  function connection() {
    $('offline').textContent='Çevrimdışı · Kayıtlı veriler';
    $('offline').hidden=navigator.onLine;
  }
  window.addEventListener('saved-timetable',()=>{
    $('offline').textContent='Bağlantı sorunu · Kayıtlı tarife kullanıldı';
    $('offline').hidden=false;
  });
  connection();
  window.addEventListener('online',connection);
  window.addEventListener('offline',connection);
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;

  function options() {
    open.hidden=installed.matches || navigator.standalone===true;
    install.hidden=!invitation || !navigator.onLine;
    help.hidden=!install.hidden;
    help.textContent=ios ?
      'Safari’de Paylaş menüsünden “Ana Ekrana Ekle”yi seç. Varsa “Web Uygulaması Olarak Aç”ı etkinleştir ve Ekle’ye dokun.' :
      'Tarayıcı menüsünden uygulamayı yükleme veya ana ekrana ekleme seçeneğini kullan.';
  }
  open.onclick=()=>{ options(); dialog.showModal(); };
  options();
  installed.addEventListener('change',options);
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    invitation=event;
    options();
  });
  install.onclick=async()=>{
    const event=invitation;
    if (!event) return;
    invitation=null;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome==='accepted') dialog.close();
    } catch { /* Browser menus remain available. */ }
    options();
  };
  window.addEventListener('appinstalled',()=>{
    invitation=null;
    open.hidden=true;
    dialog.close();
  });

  // Keep the first map render independent of the offline download.
  window.addEventListener('load',async()=>{
    const failed='Çevrimdışı hazırlık tamamlanamadı. Bağlantını ve tarayıcı depolamasını kontrol et.';
    try {
      const registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      const update='Güncelleme hazır. Açık harita pencerelerini kapatıp yeniden aç.';
      function monitor(worker) {
        worker?.addEventListener('statechange',()=>{
          if (worker.state==='redundant' && !registration.active) status.textContent=failed;
          if (worker.state==='installed' && registration.active) status.textContent=update;
        });
      }
      monitor(registration.installing);
      registration.addEventListener('updatefound',()=>monitor(registration.installing));
      await navigator.serviceWorker.ready;
      status.textContent=registration.waiting ? update : 'Temel harita ve yerel tarifeler hazır.';
    } catch { status.textContent=failed; }
  });
})();

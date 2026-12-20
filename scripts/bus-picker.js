// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { busSearch, createBus } from './eshot.js';
import { loadData } from './data.js?v=6';

export function busPicker(connections, select, notify) {
  const dialog = document.querySelector('#bus-picker');
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.bus-results');
  const trigger = document.querySelector('#bus-line');
  let index, search, version = 0;

  function render() {
    const matches = search(input.value);
    const fragment = document.createDocumentFragment();
    for (const {number,title,code} of matches) {
      const button = document.createElement('button');
      const badge = document.createElement('b');
      badge.textContent = number;
      const name = document.createElement('span');
      name.textContent = title;
      button.append(badge,name);
      if (code) {
        const small = document.createElement('small');
        small.textContent = index.names[code] + ' · ' + code;
        name.append(small);
      }
      button.onclick = () => openLine(number,code);
      fragment.append(button);
    }
    if (!matches.length) fragment.append('Bu aramayla eşleşen hat bulunamadı.');
    results.replaceChildren(fragment);
    results.scrollTop = 0;
  }

  async function openLine(number, code) {
    const id = ++version;
    trigger.setAttribute('aria-busy','true');
    dialog.setAttribute('aria-busy','true');
    try {
      index ??= await loadData('eshot/index.json');
      if (id !== version) return;
      const raw = await loadData('eshot/'+number+'.json');
      if (id !== version) return;
      const line = createBus(raw,index,connections());
      const stops = line.patterns.find(p => p.codes.includes(code))?.stops;
      if (stops) {
        const stop = stops.find(s => s.id === code);
        line.selection = [stop === stops.at(-1) ? stops[0].key : stop.key,stops.at(-1).key].map(String);
      }
      dialog.close();
      trigger.querySelector('b').textContent = line.number;
      trigger.querySelector('span').textContent = line.title;
      select(line);
    } catch {
      if (id !== version) return;
      dialog.close();
      notify('Otobüs hattı yüklenemedi. Tekrar deneyin.');
    } finally {
      if (id === version) clearBusy();
    }
  }

  function clearBusy() {
    trigger.removeAttribute('aria-busy');
    dialog.removeAttribute('aria-busy');
  }
  function cancel() {
    version++;
    clearBusy();
  }
  trigger.onclick = () => {
    search ??= busSearch(index);
    input.value = '';
    render();
    dialog.showModal();
    input.focus();
  };
  dialog.oncancel = cancel;
  dialog.querySelector('.bus-close').onclick = () => {
    cancel();
    dialog.close();
  };
  input.oninput = render;
  input.onkeydown = event => {
    if (event.key === 'Enter') results.querySelector('button')?.click();
  };
  return {openLine,cancel,async directory() {
    return index ??= await loadData('eshot/index.json');
  }};
}

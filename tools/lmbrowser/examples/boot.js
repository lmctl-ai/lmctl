// lmbrowser example pages. Everything stays in the page: no requests, no storage.
'use strict';
const byId = id => document.getElementById(id);
const page = document.body.dataset.page;

if (page === 'form') {
  const show = () => { byId('echo').textContent = byId('name').value; };
  byId('name').addEventListener('input', show);
}

if (page === 'done') {
  const sent = Object.fromEntries(new URLSearchParams(location.search));
  byId('sent').textContent = JSON.stringify(sent);
}

if (page === 'timing') {
  byId('plain').addEventListener('click', () => { byId('plain-out').textContent = 'pressed'; });
  byId('later').addEventListener('click', () => {
    setTimeout(() => { location.href = 'demo-done.html?from=later'; }, 500);
  });
  byId('load').addEventListener('click', () => {
    byId('slot').textContent = 'loading';
    setTimeout(() => { byId('slot').textContent = 'content arrived'; }, 3000);
  });
  byId('seen').addEventListener('click', () => {
    byId('seen-out').textContent = document.visibilityState === 'visible' ? 'accepted' : 'ignored: the tab was hidden';
  });
}

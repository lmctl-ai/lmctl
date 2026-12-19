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

if (page === 'lesson') {
  const check = () => { byId('result').textContent = byId('answer').value === '42' ? 'correct' : 'wrong'; };
  byId('check').addEventListener('click', check);
  byId('answer').addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
}

if (page === 'inner') {
  byId('deep').addEventListener('click', () => { byId('deep-out').textContent = 'deep pressed'; });
}

if (page === 'frameset') {
  // A frameset takes the place of the body: the page becomes a menu frame and a content frame.
  const frame = (name, src, title) => Object.assign(document.createElement('frame'), { name, src, title });
  const frameset = document.createElement('frameset');
  frameset.cols = '30%,70%';
  frameset.append(frame('menu', 'demo-frame-menu.html', 'Menu'), frame('content', 'demo-frame-lesson.html', 'Content'));
  document.body = frameset;
}

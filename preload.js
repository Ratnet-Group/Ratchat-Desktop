const { ipcRenderer } = require('electron');

// Clicks a real link so the site's own handling keeps a call connected.
function open(href) {
  const link = document.createElement('a');
  link.href = href;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function notify(title, body, href) {
  const note = new Notification(title, { body });
  note.onclick = () => {
    ipcRenderer.send('show');
    if (href) open(href);
  };
}

let seen = null;

// The site has no push, so new messages are read from the navbar bell.
async function checkBell() {
  const response = await fetch('/people/', { credentials: 'same-origin' });
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const items = Array.from(page.querySelectorAll('.bell-item.unread')).map((item) => {
    const text = item.querySelector('.bell-text').cloneNode(true);
    text.querySelectorAll('time').forEach((time) => time.remove());
    const title = text.querySelector('strong').textContent.trim();
    text.querySelector('strong').remove();
    const body = text.textContent.replace(/\s+/g, ' ').trim();
    return { title, body, href: item.getAttribute('href') };
  });
  const keys = items.map((i) => `${i.href}|${i.body}`);
  // Kept across page loads, so moving around the site doesn't repeat or lose any.
  if (!seen) seen = JSON.parse(sessionStorage.getItem('desktop-seen') || 'null');
  if (seen && !document.hasFocus()) {
    items.forEach((i, n) => { if (!seen.includes(keys[n])) notify(i.title, i.body, i.href); });
  }
  seen = keys;
  sessionStorage.setItem('desktop-seen', JSON.stringify(keys));
}

window.addEventListener('DOMContentLoaded', () => {
  if (location.protocol !== 'https:') return;
  const poll = () => checkBell().catch(() => {});
  poll();
  setInterval(poll, 15000);

  let ringing = false;
  new MutationObserver(() => {
    const toast = document.querySelector('.incoming-call:not([hidden])');
    if (toast && !ringing && !document.hasFocus()) {
      const text = toast.cloneNode(true);
      text.querySelectorAll('button, .material-icons').forEach((el) => el.remove());
      notify('Incoming call', text.textContent.replace(/\s+/g, ' ').trim());
    }
    ringing = !!toast;
  }).observe(document.body, { subtree: true, childList: true, attributes: true });
});

ipcRenderer.on('park', () => {
  if (location.pathname.startsWith('/messages/') && !document.querySelector('.call-panel')) {
    location.assign('/');
  }
});

(() => {
  const PREFIX = '📌 ';
  let isKept = false;
  let titleObserver = null;
  let watchedTitleEl = null;

  function rawTitle() {
    const t = document.title || '';
    return t.startsWith(PREFIX) ? t.slice(PREFIX.length) : t;
  }

  function syncTitle() {
    const raw = rawTitle();
    const desired = isKept ? PREFIX + raw : raw;
    if (document.title !== desired) document.title = desired;
  }

  function attachTitleObserver() {
    const titleEl = document.querySelector('title');
    if (!titleEl || titleEl === watchedTitleEl) return;
    if (titleObserver) titleObserver.disconnect();
    watchedTitleEl = titleEl;
    titleObserver = new MutationObserver(syncTitle);
    titleObserver.observe(titleEl, { childList: true, subtree: true, characterData: true });
  }

  attachTitleObserver();
  if (document.head) {
    new MutationObserver(() => {
      attachTitleObserver();
      syncTitle();
    }).observe(document.head, { childList: true });
  }

  chrome.runtime.sendMessage({ type: 'getKeepStatus' }, (res) => {
    if (chrome.runtime.lastError) return;
    if (res?.ok) {
      isKept = !!res.kept;
      syncTitle();
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'keepStatusChanged') {
      isKept = !!msg.kept;
      syncTitle();
    }
  });
})();

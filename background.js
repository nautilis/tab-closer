const DEFAULTS = {
  inactiveMinutes: 60,
  checkIntervalMinutes: 1,
  pinnedAlwaysKeep: true,
  audibleAlwaysKeep: true,
  keepActiveTab: true,
  autoOpenOnStartup: false
};

const STORAGE_KEYS = {
  settings: 'settings',
  lastActive: 'lastActive',
  keepTabs: 'keepTabs',
  favorites: 'favorites'
};

async function getSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.settings);
  return { ...DEFAULTS, ...(data[STORAGE_KEYS.settings] || {}) };
}

async function getLastActive() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.lastActive);
  return data[STORAGE_KEYS.lastActive] || {};
}

async function setLastActive(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.lastActive]: map });
}

async function touchTab(tabId) {
  const map = await getLastActive();
  map[tabId] = Date.now();
  await setLastActive(map);
}

async function getKeepTabs() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.keepTabs);
  return data[STORAGE_KEYS.keepTabs] || {};
}

async function setKeepTabs(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.keepTabs]: map });
}

async function getFavorites() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.favorites);
  return data[STORAGE_KEYS.favorites] || {};
}

async function setFavorites(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.favorites]: map });
}

function sortFavoriteEntries(entries) {
  return entries.slice().sort((a, b) => {
    const oa = a[1].order ?? Number.MAX_SAFE_INTEGER;
    const ob = b[1].order ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return (a[1].addedAt || 0) - (b[1].addedAt || 0);
  });
}

function nextFavoriteOrder(favs) {
  let max = -1;
  for (const f of Object.values(favs)) {
    if (typeof f.order === 'number' && f.order > max) max = f.order;
  }
  return max + 1;
}

async function isTabKept(tab) {
  if (!tab) return false;
  const keep = await getKeepTabs();
  return !!keep[`id:${tab.id}`];
}

async function isTabFavorited(tab) {
  if (!tab || !tab.url) return false;
  const favs = await getFavorites();
  return !!favs[tab.url];
}

async function initLastActiveForAllTabs() {
  const tabs = await chrome.tabs.query({});
  const map = await getLastActive();
  const now = Date.now();
  for (const t of tabs) {
    if (map[t.id] == null) map[t.id] = now;
  }
  for (const key of Object.keys(map)) {
    if (!tabs.find(t => String(t.id) === String(key))) {
      delete map[key];
    }
  }
  await setLastActive(map);
}

async function scheduleAlarm() {
  const { checkIntervalMinutes } = await getSettings();
  const period = Math.max(0.5, Number(checkIntervalMinutes) || 1);
  await chrome.alarms.clear('tab-closer-check');
  await chrome.alarms.create('tab-closer-check', { periodInMinutes: period });
}

function notifyKeepStatus(tabId, kept) {
  chrome.tabs.sendMessage(tabId, { type: 'keepStatusChanged', kept }).catch(() => {});
}

async function openFavorites() {
  const favs = await getFavorites();
  const urls = sortFavoriteEntries(Object.entries(favs))
    .map(([, f]) => f?.url)
    .filter(u => u && /^https?:\/\//i.test(u));
  if (!urls.length) return { opened: 0, skipped: 0 };

  const existing = await chrome.tabs.query({});
  const existingUrls = new Set(existing.map(t => t.url).filter(Boolean));

  const keep = await getKeepTabs();
  const newKeptTabIds = [];
  let opened = 0;
  let skipped = 0;
  for (const url of urls) {
    if (existingUrls.has(url)) { skipped++; continue; }
    try {
      const tab = await chrome.tabs.create({ url, active: false });
      keep[`id:${tab.id}`] = { title: tab.title || '', url, addedAt: Date.now() };
      newKeptTabIds.push(tab.id);
      opened++;
    } catch (e) {
      console.warn('open favorite failed', url, e);
    }
  }
  if (opened > 0) {
    await setKeepTabs(keep);
    for (const id of newKeptTabIds) notifyKeepStatus(id, true);
  }
  return { opened, skipped };
}

async function checkAndClose() {
  const settings = await getSettings();
  const inactiveMs = Math.max(1, Number(settings.inactiveMinutes) || 60) * 60 * 1000;
  const map = await getLastActive();
  const keep = await getKeepTabs();
  const now = Date.now();

  const tabs = await chrome.tabs.query({});
  const activeByWindow = new Set();
  for (const t of tabs) {
    if (t.active) activeByWindow.add(t.id);
  }

  const toClose = [];
  for (const t of tabs) {
    if (settings.pinnedAlwaysKeep && t.pinned) continue;
    if (settings.audibleAlwaysKeep && t.audible) continue;
    if (settings.keepActiveTab && activeByWindow.has(t.id)) continue;
    if (keep[`id:${t.id}`]) continue;

    let last = map[t.id];
    if (last == null) {
      map[t.id] = now;
      continue;
    }
    if (now - last >= inactiveMs) {
      toClose.push(t.id);
    }
  }

  if (toClose.length) {
    try {
      await chrome.tabs.remove(toClose);
    } catch (e) {
      console.warn('tab close failed', e);
    }
    for (const id of toClose) delete map[id];
    await setLastActive(map);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await initLastActiveForAllTabs();
  await scheduleAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await initLastActiveForAllTabs();
  await scheduleAlarm();
  const settings = await getSettings();
  if (settings.autoOpenOnStartup) {
    await openFavorites();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'tab-closer-check') {
    checkAndClose();
  }
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  touchTab(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.audible != null) {
    touchTab(tabId);
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  touchTab(tab.id);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const map = await getLastActive();
  if (map[tabId] != null) {
    delete map[tabId];
    await setLastActive(map);
  }
  const keep = await getKeepTabs();
  if (keep[`id:${tabId}`]) {
    delete keep[`id:${tabId}`];
    await setKeepTabs(keep);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab) touchTab(tab.id);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes[STORAGE_KEYS.settings]) {
    scheduleAlarm();
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg?.type) {
        case 'getSettings':
          sendResponse({ ok: true, data: await getSettings() });
          break;
        case 'saveSettings':
          await chrome.storage.sync.set({ [STORAGE_KEYS.settings]: { ...DEFAULTS, ...msg.data } });
          await scheduleAlarm();
          sendResponse({ ok: true });
          break;
        case 'toggleKeepCurrentTab': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!tab) { sendResponse({ ok: false, error: 'no active tab' }); break; }
          const keep = await getKeepTabs();
          const idKey = `id:${tab.id}`;
          const wasKept = !!keep[idKey];
          if (wasKept) {
            delete keep[idKey];
          } else {
            keep[idKey] = { title: tab.title || '', url: tab.url || '', addedAt: Date.now() };
          }
          await setKeepTabs(keep);
          notifyKeepStatus(tab.id, !wasKept);
          sendResponse({ ok: true, kept: !wasKept, tab });
          break;
        }
        case 'getKeepStatus': {
          const tabId = sender?.tab?.id;
          if (tabId == null) { sendResponse({ ok: false, error: 'no tab in sender' }); break; }
          const keep = await getKeepTabs();
          sendResponse({ ok: true, kept: !!keep[`id:${tabId}`] });
          break;
        }
        case 'getFavorites':
          sendResponse({ ok: true, data: await getFavorites() });
          break;
        case 'toggleFavoriteCurrentTab': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!tab || !tab.url) { sendResponse({ ok: false, error: '当前 tab 没有 URL' }); break; }
          if (!/^https?:\/\//i.test(tab.url)) {
            sendResponse({ ok: false, error: '只能收藏 http(s) URL' });
            break;
          }
          const favs = await getFavorites();
          const wasFav = !!favs[tab.url];
          if (wasFav) {
            delete favs[tab.url];
          } else {
            favs[tab.url] = {
              title: tab.title || '',
              url: tab.url,
              addedAt: Date.now(),
              order: nextFavoriteOrder(favs)
            };
          }
          await setFavorites(favs);
          sendResponse({ ok: true, favorited: !wasFav, tab });
          break;
        }
        case 'removeFavorite': {
          const favs = await getFavorites();
          delete favs[msg.url];
          await setFavorites(favs);
          sendResponse({ ok: true });
          break;
        }
        case 'reorderFavorites': {
          const favs = await getFavorites();
          const urls = Array.isArray(msg.urls) ? msg.urls : [];
          urls.forEach((url, idx) => {
            if (favs[url]) favs[url].order = idx;
          });
          await setFavorites(favs);
          sendResponse({ ok: true });
          break;
        }
        case 'openFavorites': {
          const result = await openFavorites();
          sendResponse({ ok: true, data: result });
          break;
        }
        case 'getStatus': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          const map = await getLastActive();
          const settings = await getSettings();
          sendResponse({
            ok: true,
            data: {
              tab,
              lastActive: tab ? map[tab.id] : null,
              kept: tab ? await isTabKept(tab) : false,
              favorited: tab ? await isTabFavorited(tab) : false,
              settings
            }
          });
          break;
        }
        case 'checkNow':
          await checkAndClose();
          sendResponse({ ok: true });
          break;
        default:
          sendResponse({ ok: false, error: 'unknown message' });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
  })();
  return true;
});

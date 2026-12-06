const DEFAULT_API_BASE = 'http://localhost:5070/api';
const STORAGE_KEY = 'linkcollectExtensionSession';

const els = {
  userSubtitle: document.getElementById('userSubtitle'),
  openWorkspaceBtn: document.getElementById('openWorkspaceBtn'),
  logoutBtn: document.getElementById('logoutBtn'),
  statusBanner: document.getElementById('statusBanner'),
  authSection: document.getElementById('authSection'),
  saveSection: document.getElementById('saveSection'),
  loginForm: document.getElementById('loginForm'),
  apiUrlInput: document.getElementById('apiUrlInput'),
  identifierInput: document.getElementById('identifierInput'),
  passwordInput: document.getElementById('passwordInput'),
  loginSubmitBtn: document.getElementById('loginSubmitBtn'),
  duplicateBanner: document.getElementById('duplicateBanner'),
  saveLinkForm: document.getElementById('saveLinkForm'),
  urlInput: document.getElementById('urlInput'),
  titleInput: document.getElementById('titleInput'),
  collectionSelect: document.getElementById('collectionSelect'),
  tagsInput: document.getElementById('tagsInput'),
  notesInput: document.getElementById('notesInput'),
  favoriteCheck: document.getElementById('favoriteCheck'),
  readLaterCheck: document.getElementById('readLaterCheck'),
  publicCheck: document.getElementById('publicCheck'),
  saveSubmitBtn: document.getElementById('saveSubmitBtn'),
};

let sessionState = {
  apiBaseUrl: DEFAULT_API_BASE,
  token: null,
  user: null,
};

function sanitizeApiBase(rawUrl) {
  try {
    const parsed = new URL((rawUrl || DEFAULT_API_BASE).trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_API_BASE;
    }
    return parsed.href.replace(/\/+$/, '');
  } catch {
    return DEFAULT_API_BASE;
  }
}

function toSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function showStatus(message, kind = 'success') {
  if (!message) {
    els.statusBanner.className = 'status-banner hidden';
    els.statusBanner.textContent = '';
    return;
  }
  els.statusBanner.className = `status-banner ${kind}`;
  els.statusBanner.textContent = message;
}

async function readSession() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    return await new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY], (res) => resolve(res?.[STORAGE_KEY] || null));
    });
  }
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

async function writeSession(nextState) {
  sessionState = nextState;
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEY]: nextState }, resolve);
    });
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  }
}

async function clearSession() {
  const next = { apiBaseUrl: sessionState.apiBaseUrl || DEFAULT_API_BASE, token: null, user: null };
  await writeSession(next);
}

async function apiRequest(endpoint, options = {}) {
  const base = sanitizeApiBase(sessionState.apiBaseUrl);
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (sessionState.token) {
    headers.Authorization = `Bearer ${sessionState.token}`;
  }
  const response = await fetch(`${base}${endpoint}`, { ...options, headers });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!response.ok) {
    if (response.status === 401) {
      await clearSession();
      renderAuthState();
    }
    throw new Error(data?.message || data?.title || `Request failed (${response.status})`);
  }
  return data;
}

function renderAuthState() {
  const isAuthed = Boolean(sessionState?.token);
  els.authSection.classList.toggle('hidden', isAuthed);
  els.saveSection.classList.toggle('hidden', !isAuthed);
  els.logoutBtn.classList.toggle('hidden', !isAuthed);
  els.apiUrlInput.value = sessionState.apiBaseUrl || DEFAULT_API_BASE;
  els.userSubtitle.textContent = isAuthed
    ? `@${sessionState.user?.username || 'workspace'}`
    : 'Not signed in';
}

async function populateActiveTab() {
  if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const active = tabs?.[0];
      const safeUrl = toSafeHttpUrl(active?.url);
      if (safeUrl) {
        els.urlInput.value = safeUrl;
        if (!els.titleInput.value && active?.title) {
          els.titleInput.value = active.title;
        }
        return safeUrl;
      }
    } catch {
      // Ignore outside browser-tab context
    }
  }
  return toSafeHttpUrl(els.urlInput.value);
}

async function loadCollections() {
  const cols = await apiRequest('/collections');
  els.collectionSelect.textContent = '';

  const uncatOpt = document.createElement('option');
  uncatOpt.value = '';
  uncatOpt.textContent = 'Uncategorized';
  els.collectionSelect.appendChild(uncatOpt);

  for (const col of Array.isArray(cols) ? cols : []) {
    const opt = document.createElement('option');
    opt.value = String(col.id);
    opt.textContent = col.collectionName || col.name || 'Collection';
    els.collectionSelect.appendChild(opt);
  }
}

async function checkDuplicateForUrl(url) {
  const safeUrl = toSafeHttpUrl(url);
  if (!safeUrl || !sessionState.token) {
    els.duplicateBanner.classList.add('hidden');
    els.duplicateBanner.textContent = '';
    return;
  }
  try {
    const res = await apiRequest(`/links/check-duplicate?url=${encodeURIComponent(safeUrl)}`);
    if (res?.exists) {
      const reason = res.matchReason ? ` (${res.matchReason})` : '';
      const colInfo = res.collectionName ? ` in "${res.collectionName}"` : '';
      els.duplicateBanner.textContent = `Already saved${reason}${colInfo}: ${res.link?.title || safeUrl}`;
      els.duplicateBanner.classList.remove('hidden');
    } else {
      els.duplicateBanner.classList.add('hidden');
      els.duplicateBanner.textContent = '';
    }
  } catch {
    els.duplicateBanner.classList.add('hidden');
  }
}

async function hydrateWorkspaceData() {
  const activeUrl = await populateActiveTab();
  await Promise.all([
    loadCollections().catch(() => {}),
    activeUrl ? checkDuplicateForUrl(activeUrl) : Promise.resolve(),
  ]);
}

els.openWorkspaceBtn.addEventListener('click', () => {
  const appUrl = sanitizeApiBase(sessionState.apiBaseUrl).replace(/\/api$/i, '');
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    chrome.tabs.create({ url: appUrl });
  } else {
    window.open(appUrl, '_blank', 'noopener,noreferrer');
  }
});

els.logoutBtn.addEventListener('click', async () => {
  await clearSession();
  showStatus('Signed out cleanly.', 'success');
  renderAuthState();
});

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showStatus('');
  els.loginSubmitBtn.disabled = true;

  try {
    const nextBase = sanitizeApiBase(els.apiUrlInput.value);
    sessionState.apiBaseUrl = nextBase;

    const authRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: els.identifierInput.value.trim(),
        password: els.passwordInput.value,
      }),
    });

    await writeSession({
      apiBaseUrl: nextBase,
      token: authRes.token,
      user: authRes.user,
    });

    els.passwordInput.value = '';
    renderAuthState();
    await hydrateWorkspaceData();
    showStatus('Signed in! Ready to save links.', 'success');
  } catch (err) {
    showStatus(err.message || 'Sign in failed.', 'error');
  } finally {
    els.loginSubmitBtn.disabled = false;
  }
});

let dupTimer = null;
els.urlInput.addEventListener('input', () => {
  if (dupTimer) clearTimeout(dupTimer);
  els.duplicateBanner.classList.add('hidden');
  dupTimer = setTimeout(() => {
    checkDuplicateForUrl(els.urlInput.value);
  }, 350);
});

els.saveLinkForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showStatus('');

  const safeUrl = toSafeHttpUrl(els.urlInput.value);
  if (!safeUrl) {
    showStatus('Please enter a valid http:// or https:// URL.', 'error');
    return;
  }

  els.saveSubmitBtn.disabled = true;
  try {
    const selectedColVal = els.collectionSelect.value;
    const collectionId = selectedColVal ? parseInt(selectedColVal, 10) : null;
    const customTags = els.tagsInput.value
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const payload = {
      url: safeUrl,
      title: els.titleInput.value.trim() || undefined,
      collectionId,
      customTags,
      notes: els.notesInput.value.trim(),
      isFavorite: els.favoriteCheck.checked,
      isReadLater: els.readLaterCheck.checked,
      isPublic: els.publicCheck.checked,
    };

    const created = await apiRequest('/links', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const targetLabel = created?.collectionName || 'your library';
    showStatus(`Saved "${created?.title || safeUrl}" to ${targetLabel}!`, 'success');
    els.duplicateBanner.classList.add('hidden');
    els.duplicateBanner.textContent = '';
  } catch (err) {
    showStatus(err.message || 'Failed to save link.', 'error');
  } finally {
    els.saveSubmitBtn.disabled = false;
  }
});

(async () => {
  const saved = await readSession();
  if (saved) {
    sessionState = {
      apiBaseUrl: sanitizeApiBase(saved.apiBaseUrl),
      token: saved.token || null,
      user: saved.user || null,
    };
  }
  renderAuthState();
  if (sessionState.token) {
    await hydrateWorkspaceData();
  }
})();

// ===== BACKUP NO GOOGLE DRIVE (Fase C) =====
// Usa funções de app.js (loadData) e backup.js (prepareBackup, offerRestore, fingerprint...).
// O login só acontece quando a pessoa toca em um botão daqui. O acesso fica apenas na memória.

// O código de cliente é público por natureza; a proteção são as "origens autorizadas" no Google Cloud
const DRIVE_CLIENT_ID = '892812765592-9rnngmkaerjv6h9elut276dsnv9rp6nd.apps.googleusercontent.com';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'; // só os arquivos criados por este app
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_FOLDER_NAME = 'Backup Cristiane Lima';
const DRIVE_FILE_NAME = 'backup-cl-moda-atual.json';
const DRIVE_HISTORY_SIZE = 5;
const DRIVE_META_KEY = 'driveMeta'; // { md5, dataHash, syncedAt } do último envio ou busca

let driveToken = null;       // { value, expiresAt }
let driveCloud;              // undefined = ainda não verificado; null = não há backup; objeto = arquivo atual
let driveScript = null;      // carregamento do script do Google

const $drive = id => document.getElementById(id);

// ----- Login -----
// Carregado só quando a aba Backup é aberta, para a janela de login abrir direto no toque
function loadGoogleScript() {
  if (window.google && google.accounts) return Promise.resolve();
  if (!driveScript) {
    driveScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = resolve;
      script.onerror = () => { script.remove(); driveScript = null; reject(new Error('Sem conexão com o Google. Verifique a internet.')); };
      document.head.appendChild(script);
    });
  }
  return driveScript;
}

const isConnected = () => Boolean(driveToken && Date.now() < driveToken.expiresAt);

// Precisa ser chamada direto do toque no botão, senão o navegador bloqueia a janela
function ensureToken() {
  if (isConnected()) return Promise.resolve();
  if (!location.protocol.startsWith('http')) {
    return Promise.reject(new Error('O Google Drive só funciona com o app aberto pelo endereço https.'));
  }
  if (!(window.google && google.accounts)) {
    return loadGoogleScript().then(() => { throw new Error('Conexão preparada. Toque no botão mais uma vez.'); });
  }
  return new Promise((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: DRIVE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE)) {
          reject(new Error('O acesso ao Drive não foi autorizado.'));
          return;
        }
        driveToken = { value: response.access_token, expiresAt: Date.now() + (Number(response.expires_in) - 60) * 1000 };
        resolve();
      },
      error_callback: () => reject(new Error('A janela do Google foi fechada ou bloqueada.'))
    }).requestAccessToken();
  });
}

function disconnectDrive() {
  if (driveToken && window.google) google.accounts.oauth2.revoke(driveToken.value, () => {});
  driveToken = null;
  driveCloud = undefined;
  setDriveMessage('');
  updateDriveStatus();
}

// ----- Chamadas ao Drive -----
async function driveFetch(url, options = {}) {
  if (!isConnected()) throw new Error('A conexão com o Google expirou. Toque no botão novamente.');
  const response = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${driveToken.value}` } });
  if (response.status === 401) {
    driveToken = null;
    throw new Error('A conexão com o Google expirou. Toque no botão novamente.');
  }
  if (!response.ok) throw new Error(`O Google Drive recusou o pedido (erro ${response.status}).`);
  return response;
}

async function driveList(query) {
  const params = new URLSearchParams({
    q: `${query} and trashed = false`,
    fields: 'files(id,name,modifiedTime,md5Checksum)',
    orderBy: 'modifiedTime desc',
    pageSize: '100'
  });
  return (await (await driveFetch(`${DRIVE_API}?${params}`)).json()).files;
}

// appProperties identifica o que o app criou, mesmo que alguém renomeie
const tagged = value => `appProperties has { key='clmoda' and value='${value}' }`;

function driveJSON(url, method, body) {
  return driveFetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(r => r.json());
}

async function getFolderId() {
  const [folder] = await driveList(tagged('folder'));
  if (folder) return folder.id;
  const created = await driveJSON(DRIVE_API, 'POST', {
    name: DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder', appProperties: { clmoda: 'folder' }
  });
  return created.id;
}

async function findCurrentFile() {
  const [file] = await driveList(tagged('current'));
  driveCloud = file || null;
  return driveCloud;
}

async function uploadCurrent(text, existingId) {
  const metadata = existingId ? {} : { name: DRIVE_FILE_NAME, parents: [await getFolderId()], appProperties: { clmoda: 'current' } };
  const boundary = `clmoda${Date.now()}`;
  const body = [
    `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
    `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', text,
    `--${boundary}--`
  ].join('\r\n');
  const url = `${DRIVE_UPLOAD}${existingId ? `/${existingId}` : ''}?uploadType=multipart&fields=id,modifiedTime,md5Checksum`;
  const response = await driveFetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  return response.json();
}

// Antes de substituir o arquivo atual, guarda uma cópia datada; as mais antigas vão para a lixeira do Drive
async function keepHistory(current) {
  const stamp = current.modifiedTime.slice(0, 19).replace(/[:T]/g, '-');
  await driveJSON(`${DRIVE_API}/${current.id}/copy`, 'POST', {
    name: `backup-cl-moda-${stamp}.json`, appProperties: { clmoda: 'history' }
  });
}

async function trimHistory() {
  // o nome tem a data do conteúdo, então ordenar pelo nome vale como ordem cronológica
  const history = (await driveList(tagged('history'))).sort((a, b) => b.name.localeCompare(a.name));
  for (const old of history.slice(DRIVE_HISTORY_SIZE)) {
    await driveJSON(`${DRIVE_API}/${old.id}`, 'PATCH', { trashed: true });
  }
}

// ----- Estado -----
function saveDriveMeta(md5, data) {
  localStorage.setItem(DRIVE_META_KEY, JSON.stringify({ md5, dataHash: fingerprint(data), syncedAt: new Date().toISOString() }));
}

// Compara com o último envio/busca, sem depender do relógio do aparelho
function compareWithCloud() {
  const data = loadData();
  const meta = readJSON(DRIVE_META_KEY);
  const hasData = data.clients.length > 0 || data.sales.length > 0;
  return {
    meta,
    hasData,
    localChanged: meta ? fingerprint(data) !== meta.dataHash : hasData,
    cloudChanged: Boolean(driveCloud) && (!meta || driveCloud.md5Checksum !== meta.md5)
  };
}

function updateDriveStatus() {
  const { meta, hasData, localChanged, cloudChanged } = compareWithCloud();
  const last = meta ? `Última sincronização deste aparelho: ${formatDateTime(meta.syncedAt)}.` : '';
  let state = 'neutral';
  let title;
  let detail = last;

  if (!isConnected() || driveCloud === undefined) {
    if (!meta) {
      title = 'Ainda não sincronizado';
      detail = 'O login do Google só é pedido quando você tocar em um dos botões.';
    } else {
      state = localChanged ? 'warning' : 'neutral';
      title = localChanged ? 'Há alterações não enviadas' : 'Nada novo neste aparelho';
      detail = `${last} Toque em "Verificar Drive" para conferir a nuvem.`;
    }
  } else if (driveCloud === null) {
    state = hasData ? 'warning' : 'neutral';
    title = 'Nenhum backup no Drive';
    detail = 'Toque em "Enviar para o Drive".';
  } else {
    const when = `Arquivo no Drive modificado em ${formatDateTime(driveCloud.modifiedTime)}.`;
    if (cloudChanged && localChanged) {
      state = 'conflict';
      title = 'Conflito: aparelho e nuvem diferentes';
      detail = `${when} Escolha: enviar (vale o aparelho) ou buscar (vale a nuvem).`;
    } else if (cloudChanged) {
      state = 'warning';
      title = 'Há uma versão mais nova na nuvem';
      detail = `${when} Toque em "Buscar da nuvem".`;
    } else if (localChanged) {
      state = 'warning';
      title = 'Há alterações não enviadas';
      detail = `${when} Toque em "Enviar para o Drive".`;
    } else {
      state = 'ok';
      title = 'Tudo atualizado ✓';
      detail = when;
    }
  }

  $drive('drive-status').className = `backup-status is-${state}`;
  $drive('drive-status-title').textContent = title;
  $drive('drive-status-detail').textContent = detail;
  $drive('drive-disconnect-btn').hidden = !isConnected();
}

function setDriveMessage(text) {
  $drive('drive-message').textContent = text;
}

// ----- Ações dos botões -----
async function runDriveAction(busyText, action) {
  const buttons = document.querySelectorAll('.drive-actions button');
  setDriveMessage('');
  const connecting = ensureToken(); // antes de qualquer espera, por causa da janela de login
  buttons.forEach(b => { b.disabled = true; });
  try {
    await connecting;
    $drive('drive-status-title').textContent = busyText;
    await action();
    updateDriveStatus();
  } catch (error) {
    updateDriveStatus();
    setDriveMessage(error instanceof TypeError ? 'Sem conexão com o Google. Verifique a internet.' : error.message);
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
}

function checkDrive() {
  return runDriveAction('Verificando...', findCurrentFile);
}

function sendToDrive() {
  if (!checkPasswordFields()) return Promise.resolve();
  return runDriveAction('Enviando...', async () => {
    const current = await findCurrentFile();
    const { cloudChanged, hasData } = compareWithCloud();
    if (current && (cloudChanged || !hasData)) {
      const warning = hasData
        ? `O Drive tem uma versão diferente (modificada em ${formatDateTime(current.modifiedTime)}).`
        : 'Este aparelho está SEM clientes e vendas, mas o Drive tem um backup.';
      if (!confirm(`${warning}\n\nEnviar mesmo assim? A versão do Drive ficará guardada no histórico.`)) return;
    }
    const prepared = await prepareBackup();
    if (!prepared) return;
    if (current) await keepHistory(current);
    driveCloud = await uploadCurrent(prepared.text, current && current.id);
    saveDriveMeta(driveCloud.md5Checksum, prepared.backup);
    markBackupDone(prepared.backup);
    clearPasswordFields();
    await trimHistory().catch(() => {}); // a limpeza falhar não invalida o envio
  });
}

function fetchFromDrive() {
  return runDriveAction('Buscando...', async () => {
    const current = await findCurrentFile();
    if (!current) return;
    const text = await (await driveFetch(`${DRIVE_API}/${current.id}?alt=media`)).text();
    if (text.length > BACKUP_MAX_BYTES) throw new Error('O arquivo do Drive é grande demais para ser um backup.');
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('O arquivo do Drive está corrompido.'); }
    // Só depois de confirmada a restauração o aparelho é considerado sincronizado
    openParsedBackup(parsed, () => {
      saveDriveMeta(current.md5Checksum, loadData());
      updateDriveStatus();
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  $drive('drive-send-btn').addEventListener('click', sendToDrive);
  $drive('drive-fetch-btn').addEventListener('click', fetchFromDrive);
  $drive('drive-check-btn').addEventListener('click', checkDrive);
  $drive('drive-disconnect-btn').addEventListener('click', disconnectDrive);
  document.addEventListener('data-changed', updateDriveStatus);

  const prepare = () => {
    if (location.hash === '#backup' && location.protocol.startsWith('http') && navigator.onLine) {
      loadGoogleScript().catch(() => {});
    }
  };
  window.addEventListener('hashchange', prepare);
  prepare();
  updateDriveStatus();
});

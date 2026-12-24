// ===== BACKUP POR ARQUIVO (Fase A) =====
// Usa loadData(), renderAll() e sumPayments() do app.js.
// O arquivo de backup NÃO tem senha ainda (Fase B) e contém nomes e telefones de clientes.

const BACKUP_APP = 'cl-moda-fashion';
const BACKUP_VERSION = 1;
const BACKUP_MAX_BYTES = 5 * 1024 * 1024;
const BACKUP_META_KEY = 'backupMeta';          // { lastBackupAt, lastHash }
const BACKUP_SAFETY_KEY = 'backupSafetyCopy';  // { savedAt, clients, sales }

let pendingRestore = null; // backup escolhido, aguardando confirmação

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

// "Impressão digital" dos dados (FNV-1a): serve só para saber se algo mudou desde o último backup
function fingerprint(data) {
  const text = JSON.stringify({ clients: data.clients, sales: data.sales });
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return `${text.length}-${hash.toString(16)}`;
}

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function describeData({ clients, sales }) {
  const c = clients.length === 1 ? '1 cliente' : `${clients.length} clientes`;
  const s = sales.length === 1 ? '1 venda' : `${sales.length} vendas`;
  return `${c} e ${s}`;
}

// ----- Validação: o arquivo é tratado como dado não confiável -----
function validateBackup(backup) {
  const fail = () => { throw new Error('Este arquivo não é um backup válido deste aplicativo.'); };
  const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isId = v => typeof v === 'string' && v.length > 0 && v.length <= 80;
  const money = v => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fail());

  if (!isObject(backup) || backup.app !== BACKUP_APP) fail();
  if (backup.version !== BACKUP_VERSION) throw new Error('Este backup é de outra versão do aplicativo.');
  if (!Array.isArray(backup.clients) || !Array.isArray(backup.sales)) fail();

  const clients = backup.clients.map((c) => {
    if (!isObject(c) || !isId(c.id) || typeof c.name !== 'string') fail();
    return { ...c, phone: String(c.phone || '') };
  });

  const sales = backup.sales.map((s) => {
    if (!isObject(s) || !isId(s.id) || typeof s.date !== 'string' || isNaN(Date.parse(s.date))) fail();
    if (!Array.isArray(s.payments)) fail();
    const payments = s.payments.map((p) => {
      if (!isObject(p) || !isId(p.id) || !/^(\d{4}-\d{2}-\d{2})?$/.test(p.date)) fail();
      return { ...p, amount: money(p.amount), method: Object.hasOwn(PAYMENT_METHODS, p.method) ? p.method : 'unknown' };
    });
    return {
      ...s,
      number: String(s.number || ''),
      clientId: String(s.clientId || ''),
      product: String(s.product || ''),
      preorder: Boolean(s.preorder),
      amount: money(s.amount),
      payments,
      amountPaid: sumPayments(payments)
    };
  });

  const exportedAt = isNaN(Date.parse(backup.exportedAt)) ? new Date().toISOString() : backup.exportedAt;
  return { exportedAt, clients, sales };
}

// ----- Exportar -----
function buildBackup() {
  const { clients, sales } = loadData();
  const backup = { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), clients, sales };
  validateBackup(backup); // garante que o que for salvo poderá ser restaurado
  return backup;
}

// O compartilhamento do Android não aceita .json, por isso ali o arquivo vai como .txt (o conteúdo é o mesmo)
function backupFile(backup, extension, type) {
  const d = new Date(backup.exportedAt);
  const two = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
  return new File([JSON.stringify(backup, null, 2)], `backup-cl-moda-${stamp}.${extension}`, { type });
}

function markBackupDone(backup) {
  localStorage.setItem(BACKUP_META_KEY, JSON.stringify({ lastBackupAt: backup.exportedAt, lastHash: fingerprint(backup) }));
  updateBackupStatus();
}

// Pede ao navegador para não apagar os dados quando faltar espaço (nem todos atendem)
function requestStorageProtection() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().then(updateProtectionInfo).catch(() => {});
  }
}

async function updateProtectionInfo() {
  const info = document.getElementById('backup-protection');
  const persisted = navigator.storage && navigator.storage.persisted
    ? await navigator.storage.persisted() : false;
  info.textContent = persisted
    ? 'Proteção contra limpeza automática do navegador: ativada. Mesmo assim, faça backup.'
    : 'O navegador não garante que os dados serão mantidos neste aparelho. Faça backup com frequência.';
}

function downloadBackup() {
  try {
    const backup = buildBackup();
    const url = URL.createObjectURL(backupFile(backup, 'json', 'application/json'));
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFile(backup, 'json', 'application/json').name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markBackupDone(backup);
    requestStorageProtection();
    alert('Arquivo de backup gerado. Confira se ele foi salvo e guarde uma cópia fora deste aparelho.');
  } catch (error) {
    alert(`Não foi possível gerar o backup. ${error.message}`);
  }
}

async function shareBackup() {
  try {
    const backup = buildBackup();
    await navigator.share({ files: [backupFile(backup, 'txt', 'text/plain')] });
    markBackupDone(backup);
    requestStorageProtection();
  } catch (error) {
    if (error.name !== 'AbortError') alert('Não foi possível compartilhar. Use "Baixar arquivo".');
  }
}

// ----- Restaurar -----
function askRestore(data, { title, when, isSafetyCopy = false }) {
  pendingRestore = { data, isSafetyCopy };
  document.getElementById('restore-title').textContent = title;
  document.getElementById('restore-info').textContent =
    `${when}\nNo backup: ${describeData(data)}.\nNeste aparelho agora: ${describeData(loadData())}.`;
  document.getElementById('restore-modal').style.display = 'flex';
}

function closeRestoreModal() {
  pendingRestore = null;
  document.getElementById('restore-modal').style.display = 'none';
}

async function handleBackupFile(e) {
  const input = e.target;
  const file = input.files[0];
  input.value = ''; // permite escolher o mesmo arquivo de novo
  if (!file) return;
  try {
    if (file.size > BACKUP_MAX_BYTES) throw new Error('O arquivo é grande demais para ser um backup.');
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { throw new Error('O arquivo está corrompido ou não é um backup.'); }
    const data = validateBackup(parsed);
    askRestore(data, { title: 'Restaurar backup?', when: `Backup feito em ${formatDateTime(data.exportedAt)}.` });
  } catch (error) {
    alert(error.message);
  }
}

function confirmRestore() {
  if (!pendingRestore) return;
  const { data, isSafetyCopy } = pendingRestore;
  const previous = loadData();
  const oldSafety = localStorage.getItem(BACKUP_SAFETY_KEY);
  try {
    // 1º a cópia de segurança; só depois os dados são substituídos
    localStorage.setItem(BACKUP_SAFETY_KEY, JSON.stringify({ savedAt: new Date().toISOString(), ...previous }));
    saveData(data.clients, data.sales);
  } catch {
    try {
      saveData(previous.clients, previous.sales);
      if (oldSafety) localStorage.setItem(BACKUP_SAFETY_KEY, oldSafety);
    } catch { /* sem espaço: nada mais a fazer */ }
    closeRestoreModal();
    alert('Não foi possível restaurar (falta espaço no navegador). Seus dados não foram trocados.');
    return;
  }
  openPaymentDetails.clear();
  // Um arquivo restaurado já é um backup; a cópia de segurança não conta como backup
  if (!isSafetyCopy) markBackupDone({ exportedAt: data.exportedAt, ...loadData() });
  closeRestoreModal();
  renderAll();
  updateBackupStatus();
  alert('Dados restaurados.');
}

function restoreSafetyCopy() {
  const copy = readJSON(BACKUP_SAFETY_KEY);
  if (!copy) return;
  askRestore({ clients: copy.clients, sales: copy.sales },
    { title: 'Voltar para a cópia anterior?', when: `Cópia guardada em ${formatDateTime(copy.savedAt)}.`, isSafetyCopy: true });
}

// ----- Painel de status e aviso no menu -----
function updateBackupStatus() {
  const data = loadData();
  const meta = readJSON(BACKUP_META_KEY);
  const hasData = data.clients.length > 0 || data.sales.length > 0;
  let state, title, detail;

  if (!meta) {
    state = hasData ? 'warning' : 'neutral';
    title = 'Nenhum backup ainda';
    detail = hasData ? 'Se este aparelho falhar, os dados serão perdidos.' : 'Cadastre clientes e vendas; depois faça o primeiro backup.';
  } else {
    const days = Math.floor((Date.now() - Date.parse(meta.lastBackupAt)) / 86400000);
    const ago = days <= 0 ? 'hoje' : days === 1 ? 'há 1 dia' : `há ${days} dias`;
    const changed = fingerprint(data) !== meta.lastHash;
    state = changed ? 'warning' : 'ok';
    title = changed ? 'Há alterações sem backup' : 'Tudo atualizado ✓';
    detail = `Último backup ${ago} (${formatDateTime(meta.lastBackupAt)}).`;
  }

  document.getElementById('backup-status').className = `backup-status is-${state}`;
  document.getElementById('backup-status-title').textContent = title;
  document.getElementById('backup-status-detail').textContent = detail;

  const alertUser = state === 'warning';
  document.body.classList.toggle('has-backup-alert', alertUser);
  document.getElementById('menu-toggle').setAttribute('aria-label', alertUser ? 'Abrir menu (há dados sem backup)' : 'Abrir menu');

  const copy = readJSON(BACKUP_SAFETY_KEY);
  document.getElementById('safety-copy').hidden = !copy;
  if (copy) {
    document.getElementById('safety-copy-info').textContent =
      `Antes da última restauração, guardamos os dados como estavam em ${formatDateTime(copy.savedAt)} (${describeData(copy)}).`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const download = document.getElementById('backup-download-btn');
  const share = document.getElementById('backup-share-btn');
  const canShare = Boolean(navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'a.txt', { type: 'text/plain' })] }));
  share.hidden = !canShare;
  if (canShare) download.className = 'btn-cancel';

  download.addEventListener('click', downloadBackup);
  share.addEventListener('click', shareBackup);
  document.getElementById('backup-import-btn').addEventListener('click', () => document.getElementById('backup-file').click());
  document.getElementById('backup-file').addEventListener('change', handleBackupFile);
  document.getElementById('safety-restore-btn').addEventListener('click', restoreSafetyCopy);
  document.getElementById('restore-confirm').addEventListener('click', confirmRestore);
  document.getElementById('restore-cancel').addEventListener('click', closeRestoreModal);
  document.getElementById('restore-modal').addEventListener('click', (e) => {
    if (e.target.id === 'restore-modal') closeRestoreModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRestoreModal(); });
  document.addEventListener('data-changed', updateBackupStatus);

  updateBackupStatus();
  updateProtectionInfo();
});

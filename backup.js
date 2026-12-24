// ===== BACKUP POR ARQUIVO =====
// Usa loadData(), renderAll() e sumPayments() do app.js.
// O arquivo contém nomes e telefones de clientes. A senha é opcional: com ela, o conteúdo é criptografado.

const BACKUP_APP = 'cl-moda-fashion';
const BACKUP_VERSION = 1;
const BACKUP_MAX_BYTES = 10 * 1024 * 1024;     // o arquivo criptografado fica ~1/3 maior
const WIPE_KEY = 'wipePassword';                // { salt, hash }: trava contra apagar sem querer
const MIN_PASSWORD = 8;
const KDF_ITERATIONS = 600000;                  // PBKDF2-SHA256: torna caro tentar adivinhar a senha
const BACKUP_META_KEY = 'backupMeta';          // { lastBackupAt, lastHash }
const BACKUP_SAFETY_KEY = 'backupSafetyCopy';  // { savedAt, clients, sales }

let pendingRestore = null;   // backup escolhido, aguardando confirmação
let pendingEncrypted = null; // arquivo protegido, aguardando a senha
let afterRestore = null;     // ação extra depois de restaurar (sincronização com o Drive)

// ----- Criptografia (Web Crypto do próprio navegador) -----
const canEncrypt = () => Boolean(window.crypto && window.crypto.subtle);

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

const fromBase64 = text => Uint8Array.from(atob(text), ch => ch.charCodeAt(0));

async function deriveKey(password, salt, iterations) {
  // normalize: a mesma senha com acento funciona em teclados diferentes
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encryptBackup(backup, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12)); // novos a cada backup
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup)));
  return {
    app: BACKUP_APP, version: BACKUP_VERSION, encrypted: true,
    iterations: KDF_ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data))
  };
}

async function decryptBackup(envelope, password) {
  const { iterations } = envelope;
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) {
    throw new Error('invalid');
  }
  const key = await deriveKey(password, fromBase64(envelope.salt), iterations);
  // AES-GCM falha se a senha estiver errada ou se o arquivo tiver sido alterado
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv) }, key, fromBase64(envelope.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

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
function backupFile({ text, exportedAt }, extension, type) {
  const d = new Date(exportedAt);
  const two = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
  return new File([text], `backup-cl-moda-${stamp}.${extension}`, { type });
}

// Monta o backup; com senha (texto) o conteúdo é criptografado, com null não é
async function prepareBackup(password) {
  const backup = buildBackup();
  const content = password ? await encryptBackup(backup, password) : backup;
  return { backup, exportedAt: backup.exportedAt, text: JSON.stringify(content), encrypted: Boolean(password) };
}

// ----- Janela "Proteger com senha?" -----
let onProtectChoice = null;

// onChoose é chamado direto do toque (a janela do Google e o compartilhamento exigem isso)
function askProtection(onChoose) {
  onProtectChoice = onChoose;
  document.getElementById('protect-form').reset();
  showProtectPanel(false);
  document.getElementById('protect-yes').hidden = !canEncrypt();
  document.getElementById('protect-modal').style.display = 'flex';
}

function showProtectPanel(withPassword) {
  document.getElementById('protect-choice').hidden = withPassword;
  document.getElementById('protect-form').hidden = !withPassword;
  document.getElementById('protect-error').textContent = '';
  ['protect-password', 'protect-password2'].forEach((id) => { document.getElementById(id).type = 'password'; });
  if (withPassword) document.getElementById('protect-password').focus();
}

// A senha nunca é guardada: os campos são limpos ao fechar
function closeProtectModal() {
  onProtectChoice = null;
  document.getElementById('protect-form').reset();
  document.getElementById('protect-modal').style.display = 'none';
}

function chooseProtection(password) {
  const choose = onProtectChoice;
  closeProtectModal();
  if (choose) choose(password);
}

function handleProtectSubmit(e) {
  e.preventDefault();
  const password = document.getElementById('protect-password').value;
  const errorBox = document.getElementById('protect-error');
  if (password.length < MIN_PASSWORD) {
    errorBox.textContent = `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`;
  } else if (password !== document.getElementById('protect-password2').value) {
    errorBox.textContent = 'As duas senhas não são iguais.';
  } else {
    chooseProtection(password);
  }
}

// ----- Senha de exclusão -----
async function hashWipePassword(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, material, 256);
  return toBase64(new Uint8Array(bits));
}

function openWipeModal() {
  // Sem criptografia (endereço sem https), pede para digitar APAGAR
  if (!canEncrypt()) {
    if (prompt('Para apagar tudo, digite APAGAR') === 'APAGAR') clearAllData();
    return;
  }
  const creating = !readJSON(WIPE_KEY);
  document.getElementById('wipe-form').reset();
  document.getElementById('wipe-error').textContent = '';
  document.getElementById('wipe-title').textContent = creating ? 'Criar senha de exclusão' : 'Apagar todos os dados';
  document.getElementById('wipe-info').textContent = creating
    ? 'Antes do primeiro uso, crie uma senha. Nada será apagado agora.'
    : 'Digite a senha de exclusão para continuar.';
  document.getElementById('wipe-repeat').hidden = !creating;
  document.getElementById('wipe-submit').textContent = creating ? 'Criar senha' : 'Continuar';
  document.getElementById('wipe-modal').style.display = 'flex';
  document.getElementById('wipe-password').focus();
}

function closeWipeModal() {
  document.getElementById('wipe-form').reset();
  document.getElementById('wipe-modal').style.display = 'none';
}

async function handleWipeSubmit(e) {
  e.preventDefault();
  const button = document.getElementById('wipe-submit');
  if (button.disabled) return;
  const password = document.getElementById('wipe-password').value;
  const errorBox = document.getElementById('wipe-error');
  const stored = readJSON(WIPE_KEY);
  button.disabled = true;
  try {
    if (!stored) {
      if (password.length < 4) { errorBox.textContent = 'Use pelo menos 4 caracteres.'; return; }
      if (password !== document.getElementById('wipe-password2').value) { errorBox.textContent = 'As duas senhas não são iguais.'; return; }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      localStorage.setItem(WIPE_KEY, JSON.stringify({ salt: toBase64(salt), hash: await hashWipePassword(password, salt) }));
      closeWipeModal();
      alert('Senha criada. Nada foi apagado. Para apagar, toque no botão de novo e digite a senha.');
      return;
    }
    if (await hashWipePassword(password, fromBase64(stored.salt)) !== stored.hash) {
      errorBox.textContent = 'Senha incorreta.';
      return;
    }
    closeWipeModal();
    clearAllData(); // ainda pede a confirmação final
  } finally {
    button.disabled = false;
  }
}

function setExportBusy(busy) {
  ['backup-download-btn', 'backup-share-btn'].forEach((id) => { document.getElementById(id).disabled = busy; });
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
  askProtection(async (password) => {
    setExportBusy(true);
    try {
      const prepared = await prepareBackup(password);
      const file = backupFile(prepared, 'json', 'application/json');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      markBackupDone(prepared.backup);
      requestStorageProtection();
      alert(`Arquivo de backup gerado${prepared.encrypted ? ' e protegido com senha' : ' SEM senha'}. Confira se ele foi salvo e guarde uma cópia fora deste aparelho.`);
    } catch (error) {
      alert(`Não foi possível gerar o backup. ${error.message}`);
    } finally {
      setExportBusy(false);
    }
  });
}

function shareBackup() {
  askProtection(async (password) => {
    setExportBusy(true);
    try {
      const prepared = await prepareBackup(password);
      await navigator.share({ files: [backupFile(prepared, 'txt', 'text/plain')] });
      markBackupDone(prepared.backup);
      requestStorageProtection();
    } catch (error) {
      if (error.name !== 'AbortError') alert('Não foi possível compartilhar. Use "Baixar arquivo".');
    } finally {
      setExportBusy(false);
    }
  });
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

// Usado pelo arquivo do aparelho e pelo Drive; onRestored roda só se a restauração for confirmada
function openParsedBackup(parsed, onRestored = null) {
  afterRestore = onRestored;
  if (parsed && parsed.app === BACKUP_APP && parsed.encrypted === true) {
    if (!canEncrypt()) throw new Error('Este navegador não consegue abrir backups com senha neste endereço. Use o app por https.');
    openPasswordModal(parsed);
    return;
  }
  offerRestore(parsed);
}

function offerRestore(parsed) {
  const data = validateBackup(parsed);
  askRestore(data, { title: 'Restaurar backup?', when: `Backup feito em ${formatDateTime(data.exportedAt)}.` });
}

function openPasswordModal(envelope) {
  pendingEncrypted = envelope;
  document.getElementById('password-form').reset();
  document.getElementById('password-error').textContent = '';
  document.getElementById('password-modal').style.display = 'flex';
  document.getElementById('restore-password').focus();
}

function closePasswordModal() {
  pendingEncrypted = null;
  document.getElementById('password-form').reset();
  document.getElementById('password-modal').style.display = 'none';
}

async function handlePasswordSubmit(e) {
  e.preventDefault();
  const envelope = pendingEncrypted;
  if (!envelope) return;
  const button = e.target.querySelector('[type="submit"]');
  const errorBox = document.getElementById('password-error');
  errorBox.textContent = '';
  button.disabled = true;
  try {
    let parsed;
    try {
      parsed = await decryptBackup(envelope, document.getElementById('restore-password').value);
    } catch {
      errorBox.textContent = 'Senha incorreta ou arquivo alterado. Tente novamente.';
      return;
    }
    if (pendingEncrypted !== envelope) return; // a janela foi fechada enquanto abria
    closePasswordModal();
    offerRestore(parsed);
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
  }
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
    openParsedBackup(parsed);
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
  if (!isSafetyCopy) {
    markBackupDone({ exportedAt: data.exportedAt, ...loadData() });
    if (afterRestore) afterRestore();
  }
  afterRestore = null;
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

  document.getElementById('protect-yes').addEventListener('click', () => showProtectPanel(true));
  document.getElementById('protect-no').addEventListener('click', () => chooseProtection(null));
  document.getElementById('protect-back').addEventListener('click', () => showProtectPanel(false));
  document.getElementById('protect-cancel').addEventListener('click', closeProtectModal);
  document.getElementById('protect-form').addEventListener('submit', handleProtectSubmit);
  document.getElementById('protect-show').addEventListener('change', (e) => {
    const type = e.target.checked ? 'text' : 'password';
    document.getElementById('protect-password').type = type;
    document.getElementById('protect-password2').type = type;
  });
  document.getElementById('wipe-form').addEventListener('submit', handleWipeSubmit);
  document.getElementById('wipe-cancel').addEventListener('click', closeWipeModal);
  ['protect-modal', 'wipe-modal'].forEach((id) => {
    document.getElementById(id).addEventListener('click', (e) => {
      if (e.target.id !== id) return;
      closeProtectModal();
      closeWipeModal();
    });
  });
  document.getElementById('password-form').addEventListener('submit', handlePasswordSubmit);
  document.getElementById('password-cancel').addEventListener('click', closePasswordModal);
  document.getElementById('password-modal').addEventListener('click', (e) => {
    if (e.target.id === 'password-modal') closePasswordModal();
  });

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
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeRestoreModal(); closePasswordModal(); closeProtectModal(); closeWipeModal(); }
  });
  document.addEventListener('data-changed', updateBackupStatus);

  updateBackupStatus();
  updateProtectionInfo();
});

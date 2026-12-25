// app.js
let currentFilter = 'all'; // 'all', 'pending', 'paid', 'preorder'

// Ano analisado nos Relatórios (não é salvo: o app sempre abre no ano atual)
let reportYear = new Date().getFullYear();

// IDs das vendas cuja lista de pagamentos está aberta (para não fechar ao redesenhar a tela)
const openPaymentDetails = new Set();

const PAYMENT_METHODS = {
  pix: 'PIX',
  cash: 'Dinheiro',
  debit: 'Cartão de débito',
  credit: 'Cartão de crédito',
  transfer: 'Transferência',
  other: 'Outro',
  unknown: 'Não informado' // pagamentos registrados antes de existir a forma de pagamento
};
const DEFAULT_PAYMENT_METHOD = 'pix';

// ===== UTILITÁRIOS =====
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// Evita que textos digitados pelo usuário sejam interpretados como HTML
function escapeHtml(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, ch => map[ch]);
}

// Arredonda para centavos (evita erros como 0.1 + 0.2 = 0.30000000000000004)
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
function formatBRL(value) {
  return BRL.format(Number(value) || 0);
}

const ICON_WHATSAPP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c.3 2 2.5 4.2 4.5 4.5l1.2-1.2-1.8-1-.8.6c-.7-.3-1.5-1.1-1.8-1.8l.6-.8-1-1.8z"/></svg>';
const ICON_EDIT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

// Estado vazio: monograma discreto + mensagem (textContent: sem risco de HTML injetado)
function buildEmptyState(message) {
  const box = document.createElement('div');
  box.className = 'empty-state';
  const img = document.createElement('img');
  img.src = 'logo-mark.svg';
  img.alt = '';
  img.width = 72;
  img.height = 70;
  const p = document.createElement('p');
  p.textContent = message;
  box.append(img, p);
  return box;
}

const EMPTY_SALES_MESSAGES = {
  all: 'Nenhuma venda registrada ainda. Toque em \u201C+ Nova Venda\u201D para registrar a primeira.',
  pending: 'Nenhuma venda pendente. Está tudo em dia!',
  paid: 'Nenhuma venda paga ainda.',
  preorder: 'Nenhuma pré-venda no momento.'
};

// Iniciais do nome para o avatar: primeira e última palavra ("Maria da Silva" -> "MS")
function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

// Telefone -> número do WhatsApp com DDI do Brasil (55). Retorna '' se parecer inválido.
function getWhatsappNumber(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
  return /^55\d{10,11}$/.test(digits) ? digits : '';
}

function buildWhatsappUrl(client, pending) {
  const number = getWhatsappNumber(client.phone);
  if (!number) return '';
  let url = `https://wa.me/${number}`;
  if (pending > 0) {
    const firstName = client.name.trim().split(/\s+/)[0];
    const text = `Olá, ${firstName}! Tudo bem? Passando para lembrar que há ${formatBRL(pending)} em aberto na Cristiane Lima Moda Fashion. Qualquer dúvida, estou à disposição!`;
    url += `?text=${encodeURIComponent(text)}`;
  }
  return url;
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

// Data local no formato AAAA-MM-DD (toISOString usaria UTC e poderia "virar o dia" à noite)
function toDateOnly(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayISO() {
  return toDateOnly(new Date());
}

// Exibe 'AAAA-MM-DD' como 'DD/MM/AAAA' sem passar por fuso horário
function formatDateOnly(dateString) {
  const [y, m, d] = String(dateString || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : 'Sem data';
}

// "Dezembro de 2026"
function formatMonth(dateString) {
  const month = new Date(dateString).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return month.charAt(0).toUpperCase() + month.slice(1);
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('pt-BR');
}

function generateSaleNumber() {
  const { sales } = loadData();
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const count = sales.filter(s => s.date.startsWith(`${year}-${month}`)).length + 1;
  return `${year}${month}${String(count).padStart(4, '0')}`;
}

// ===== DADOS =====
// Modelo de uma venda:
// { id, number, clientId, amount, date, product, preorder,
//   payments: [{ id, amount, date: 'AAAA-MM-DD', method }],
//   amountPaid }  <- sempre a soma de `payments` (mantido por compatibilidade com a versão anterior)

function sumPayments(payments) {
  return round2(payments.reduce((sum, p) => sum + p.amount, 0));
}

function getRemaining(sale) {
  return round2(sale.amount - sale.amountPaid);
}

// Garante o formato atual, inclusive para vendas salvas por versões anteriores do app
function normalizeSale(sale) {
  if (!Array.isArray(sale.payments)) {
    sale.payments = [];
    const legacyPaid = round2(sale.amountPaid);
    if (legacyPaid > 0) {
      // Antes só existia o total pago; a data e a forma de pagamento reais são desconhecidas
      sale.payments.push({ id: `legacy-${sale.id}`, amount: legacyPaid, date: '', method: 'unknown' });
    }
  }
  sale.product = sale.product || '';
  sale.preorder = Boolean(sale.preorder);
  sale.amountPaid = sumPayments(sale.payments);
  return sale;
}

function loadData() {
  const clients = JSON.parse(localStorage.getItem('clients')) || [];
  const sales = (JSON.parse(localStorage.getItem('sales')) || []).map(normalizeSale);
  return { clients, sales };
}

function saveData(clients, sales) {
  localStorage.setItem('clients', JSON.stringify(clients));
  localStorage.setItem('sales', JSON.stringify(sales));
  document.dispatchEvent(new Event('data-changed')); // atualiza o status do backup (backup.js)
}

// Estatísticas só consideram vendas confirmadas; pré-vendas aparecem como "Reservas"
function getClientStats(clientId, sales) {
  const clientSales = sales.filter(s => s.clientId === clientId);
  const confirmed = clientSales.filter(s => !s.preorder);
  const purchaseCount = confirmed.length;
  const reservationCount = clientSales.length - confirmed.length;
  const totalValue = round2(confirmed.reduce((sum, s) => sum + s.amount, 0));
  const totalPaid = round2(confirmed.reduce((sum, s) => sum + s.amountPaid, 0));
  const totalPending = round2(totalValue - totalPaid);
  return { purchaseCount, reservationCount, totalValue, totalPaid, totalPending };
}

// Ano (no horário local) em que a venda foi registrada
function getSaleYear(sale) {
  return new Date(sale.date).getFullYear();
}

// Anos sem lacunas, do registro mais antigo (venda ou pagamento) até o atual
function getReportYears(sales) {
  const current = new Date().getFullYear();
  const found = sales
    .flatMap(s => [getSaleYear(s), ...s.payments.map(p => Number(p.date.slice(0, 4)))])
    .filter(y => y > 2000);
  const first = Math.min(current, ...found);
  return Array.from({ length: current - first + 1 }, (_, i) => first + i);
}

// Valor em aberto por ano da venda, do mais antigo para o mais novo
function getPendingByYear(sales) {
  const totals = {};
  sales.filter(s => !s.preorder && getRemaining(s) > 0).forEach((s) => {
    const year = getSaleYear(s);
    totals[year] = round2((totals[year] || 0) + getRemaining(s));
  });
  return Object.entries(totals).sort((a, b) => a[0] - b[0]);
}

// ===== RENDERIZAÇÃO =====
function renderClients() {
  const { clients, sales } = loadData();
  const clientsList = document.getElementById('clients-list');
  clientsList.innerHTML = '';

  const sortedClients = [...clients].sort((a, b) => a.name.localeCompare(b.name));

  sortedClients.forEach(client => {
    const stats = getClientStats(client.id, sales);
    const div = document.createElement('div');
    div.className = 'client-item';
    const whatsappUrl = buildWhatsappUrl(client, stats.totalPending);
    const whatsappLabel = stats.totalPending > 0 ? 'Cobrar' : 'WhatsApp';
    const purchaseText = stats.purchaseCount === 1 ? '1 compra' : `${stats.purchaseCount} compras`;
    div.innerHTML = `
      <button type="button" class="client-avatar" data-action="client-history" data-id="${escapeHtml(client.id)}" aria-label="Ver histórico de compras de ${escapeHtml(client.name)}" title="Ver histórico">${escapeHtml(getInitials(client.name))}</button>
      <div class="client-info">
        <strong class="client-name" data-action="client-history" data-id="${escapeHtml(client.id)}">${escapeHtml(client.name)}</strong>
        <span class="client-phone">${escapeHtml(client.phone) || '(sem telefone)'}</span>
        <div class="client-stats">
          <span class="client-money">
            <span>Pago <strong class="money-paid">${formatBRL(stats.totalPaid)}</strong></span>
            <span>A receber <strong class="${stats.totalPending > 0 ? 'money-pending' : ''}">${formatBRL(stats.totalPending)}</strong></span>
          </span>
          <span class="client-count">${purchaseText}</span>
          ${stats.reservationCount > 0 ? `<span class="stat reserved">${stats.reservationCount === 1 ? '1 reserva' : `${stats.reservationCount} reservas`}</span>` : ''}
        </div>
      </div>
      <div class="client-actions">
        ${whatsappUrl ? `<a class="whatsapp-btn" href="${whatsappUrl}" target="_blank" rel="noopener noreferrer" aria-label="${whatsappLabel} ${escapeHtml(client.name)} pelo WhatsApp">${ICON_WHATSAPP} ${whatsappLabel}</a>` : ''}
        <button class="edit-btn" data-action="edit-client" data-id="${escapeHtml(client.id)}">${ICON_EDIT} Editar</button>
      </div>
    `;
    clientsList.appendChild(div);
  });

  if (sortedClients.length === 0) {
    clientsList.appendChild(buildEmptyState('Nenhum cliente cadastrado. Use \u201C+ Novo Cliente\u201D para cadastrar o primeiro.'));
  }
}

function filterSales(sales) {
  switch (currentFilter) {
    case 'pending':
      return sales.filter(s => !s.preorder && getRemaining(s) > 0);
    case 'paid':
      return sales.filter(s => !s.preorder && getRemaining(s) <= 0);
    case 'preorder':
      return sales.filter(s => s.preorder);
    default:
      return sales;
  }
}

function buildPaymentsHtml(sale) {
  if (sale.payments.length === 0) return '';

  const items = [...sale.payments]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(p => `
      <li class="payment-item">
        <span class="payment-date">${formatDateOnly(p.date)}</span>
        <span class="payment-method">${escapeHtml(PAYMENT_METHODS[p.method] || PAYMENT_METHODS.unknown)}</span>
        <span class="payment-value">${formatBRL(p.amount)}</span>
        <button type="button" class="payment-remove-btn" data-action="remove-payment"
                data-sale-id="${escapeHtml(sale.id)}" data-payment-id="${escapeHtml(p.id)}"
                aria-label="Remover pagamento de ${formatBRL(p.amount)}">✕</button>
      </li>`)
    .join('');

  const open = openPaymentDetails.has(sale.id) ? ' open' : '';
  return `
    <details class="sale-payments" data-sale-id="${escapeHtml(sale.id)}"${open}>
      <summary>Pagamentos (${sale.payments.length})</summary>
      <ul class="payment-list">${items}</ul>
    </details>`;
}

// Título do mês: nome e ano à esquerda, resumo do que está na lista à direita
function buildMonthHeading(month, monthSales) {
  const [name, year] = month.split(' de ');
  // Reservas não são venda confirmada: só entram no total se o mês tiver apenas reservas
  const confirmed = monthSales.filter(s => !s.preorder);
  const counted = confirmed.length ? confirmed : monthSales;
  const total = counted.reduce((sum, s) => round2(sum + s.amount), 0);
  const noun = confirmed.length ? 'venda' : 'reserva';

  const heading = document.createElement('h3');
  heading.className = 'month-heading';
  heading.innerHTML = `
    <span class="month-name">${escapeHtml(name)}</span>
    <span class="month-summary">
      <strong>${formatBRL(total)}</strong>
      <span>${counted.length} ${noun}${counted.length > 1 ? 's' : ''} em ${escapeHtml(year)}</span>
    </span>`;
  return heading;
}

function renderSales() {
  const { sales, clients } = loadData();
  const salesList = document.getElementById('sales-list');
  salesList.innerHTML = '';

  // Update filter button states
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === currentFilter);
  });

  // Mais recentes primeiro; se a data for igual, vale a ordem de cadastro (a última cadastrada vem antes)
  const newestFirst = (x, y) =>
    (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0) || sales.indexOf(y) - sales.indexOf(x);

  const visible = [...filterSales(sales)].sort(newestFirst);
  let currentMonth = '';
  visible.forEach((sale) => {
    // A lista já vem ordenada: um título sempre que o mês muda
    const month = formatMonth(sale.date);
    if (month !== currentMonth) {
      currentMonth = month;
      salesList.appendChild(buildMonthHeading(month, visible.filter(s => formatMonth(s.date) === month)));
    }

    const originalIndex = sales.findIndex(s => s.id === sale.id);
    const client = clients.find(c => c.id === sale.clientId);
    const clientName = client ? client.name : 'Cliente removido';
    const remaining = getRemaining(sale);
    const isFullyPaid = remaining <= 0;
    const progress = sale.amount > 0 ? Math.min(100, (sale.amountPaid / sale.amount) * 100) : 0;

    let statusText, statusClass;
    if (isFullyPaid) {
      statusText = 'Pago';
      statusClass = 'paid';
    } else if (sale.amountPaid > 0) {
      statusText = 'Parcial';
      statusClass = 'partial';
    } else {
      statusText = 'Pendente';
      statusClass = 'pending';
    }

    const div = document.createElement('div');
    div.className = `sale-item${sale.preorder ? ' is-preorder' : ''}`;
    const idx = originalIndex;
    const primaryAction = sale.preorder
      ? `<button class="confirm-btn" data-action="confirm-preorder" data-index="${idx}">Confirmar Venda</button>`
      : (!isFullyPaid ? `<button class="payment-btn" data-action="payment" data-index="${idx}">Registrar Pagamento</button>` : '');
    const secondaryActions = [
      sale.preorder && !isFullyPaid ? `<button class="payment-btn is-secondary" data-action="payment" data-index="${idx}">Registrar Pagamento</button>` : '',
      !isFullyPaid ? `<button class="toggle-btn" data-action="pay-full" data-index="${idx}">Quitar restante</button>` : '',
      `<button class="edit-btn" data-action="edit-sale" data-index="${idx}">${ICON_EDIT} Editar</button>`
    ].join('');
    const progressNote = !isFullyPaid
      ? `<div class="sale-progress-note"><span>Recebido <strong>${formatBRL(sale.amountPaid)}</strong></span><span>Falta <strong>${formatBRL(remaining)}</strong></span></div>`
      : '';

    div.innerHTML = `
      <div class="sale-header">
        <div class="sale-title">
          <span class="sale-client">${escapeHtml(clientName)}</span>
          ${sale.preorder ? '<span class="badge-preorder">Pré-venda</span>' : ''}
        </div>
        <div class="sale-meta">
          <span class="sale-number">#${escapeHtml(sale.number)}</span>
          <span class="sale-date">${formatDate(sale.date)}</span>
        </div>
      </div>
      ${sale.product ? `<div class="sale-product">${escapeHtml(sale.product)}</div>` : ''}
      <div class="sale-main">
        <div class="sale-total">
          <span class="sale-total-label">Total</span>
          <span class="sale-amount">${formatBRL(sale.amount)}</span>
        </div>
        <span class="sale-status ${statusClass}">${statusText}</span>
      </div>
      <div class="sale-progress-container">
        <div class="sale-progress" style="width: ${progress}%"></div>
      </div>
      ${progressNote}
      ${buildPaymentsHtml(sale)}
      <div class="sale-actions">
        ${primaryAction}
        <div class="sale-actions-secondary">${secondaryActions}</div>
      </div>
    `;
    salesList.appendChild(div);
  });

  if (!salesList.children.length) {
    salesList.appendChild(buildEmptyState(EMPTY_SALES_MESSAGES[currentFilter] || EMPTY_SALES_MESSAGES.all));
  }
}

const BRL_COMPACT = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const BRL_WHOLE = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

// Valor curto para rótulos do gráfico: R$ 72, R$ 1.234, R$ 12 mil
function formatBRLShort(value) {
  return value >= 10000 ? `R$ ${BRL_COMPACT.format(value)}` : BRL_WHOLE.format(value);
}

function reportEmpty(message) {
  return `<p class="report-empty">${escapeHtml(message)}</p>`;
}

// Pagamentos de vendas confirmadas (mesma base dos totais "Recebido" e "A receber")
function getConfirmedPayments(sales) {
  return sales
    .filter(s => !s.preorder)
    .flatMap(s => s.payments);
}

// Pagamentos feitos no ano analisado, mesmo que a venda seja de outro ano
function getYearPayments(sales) {
  return getConfirmedPayments(sales).filter(p => p.date.startsWith(`${reportYear}-`));
}

function buildMonthlyChart(sales) {
  const now = new Date();
  const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
  const months = Array.from({ length: 12 }, (_, i) => ({
    key: `${reportYear}-${String(i + 1).padStart(2, '0')}`,
    label: monthFormat.format(new Date(reportYear, i, 1)).replace('.', ''),
    total: 0,
    current: reportYear === now.getFullYear() && i === now.getMonth()
  }));

  let undated = 0;
  getConfirmedPayments(sales).forEach((p) => {
    const month = months.find(m => typeof p.date === 'string' && p.date.startsWith(m.key));
    if (month) {
      month.total = round2(month.total + p.amount);
    } else if (!/^\d{4}-\d{2}/.test(p.date || '')) {
      undated = round2(undated + p.amount);
    }
  });

  const max = Math.max(...months.map(m => m.total));
  if (max <= 0) {
    return reportEmpty(`Nenhum pagamento em ${reportYear}.`) + undatedNote(undated);
  }

  const W = 340, baseY = 150, topY = 58, pad = 4;
  const slot = (W - pad * 2) / months.length;
  const barW = 18;
  const bars = months.map((m, i) => {
    const h = m.total > 0 ? Math.max(3, (m.total / max) * (baseY - topY)) : 0;
    const x = pad + i * slot + (slot - barW) / 2;
    const cx = x + barW / 2;
    const top = baseY - h - 5;
    return `
      ${h > 0 ? `<rect class="chart-bar${m.current ? ' current' : ''}" x="${x.toFixed(1)}" y="${(baseY - h).toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="4"/>` : ''}
      ${m.total > 0 ? `<text class="chart-value" transform="translate(${(cx + 3.5).toFixed(1)} ${top.toFixed(1)}) rotate(-90)">${formatBRLShort(m.total)}</text>` : ''}
      <text class="chart-month" x="${cx.toFixed(1)}" y="${baseY + 18}">${escapeHtml(m.label)}</text>`;
  }).join('');

  const summary = months.map(m => `${m.label}: ${formatBRL(m.total)}`).join('; ');
  return `
    <svg class="monthly-chart" viewBox="0 0 ${W} 174" role="img" aria-label="Recebido por mês em ${reportYear}. ${escapeHtml(summary)}">
      <line class="chart-axis" x1="${pad}" y1="${baseY}" x2="${W - pad}" y2="${baseY}"/>
      ${bars}
    </svg>` + undatedNote(undated);
}

function undatedNote(undated) {
  return undated > 0
    ? `<p class="report-note">${formatBRL(undated)} em pagamentos antigos, sem data, não entram em nenhum ano.</p>`
    : '';
}

function buildMethodBreakdown(sales) {
  const totals = {};
  getYearPayments(sales).forEach((p) => {
    const key = PAYMENT_METHODS[p.method] ? p.method : 'unknown';
    totals[key] = round2((totals[key] || 0) + p.amount);
  });

  const rows = Object.entries(totals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (rows.length === 0) return reportEmpty(`Nenhum pagamento em ${reportYear}.`);

  const sum = rows.reduce((acc, [, v]) => acc + v, 0);
  return `<ul class="share-list">${rows.map(([key, value]) => {
    const pct = Math.round((value / sum) * 100);
    return `
      <li class="share-row">
        <span class="share-name">${escapeHtml(PAYMENT_METHODS[key])}</span>
        <span class="share-value">${formatBRL(value)} <span class="share-pct">${pct}%</span></span>
        <div class="share-bar"><div class="share-bar-fill" style="width: ${pct}%"></div></div>
      </li>`;
  }).join('')}</ul>`;
}

function buildTopDebtors(clients, sales) {
  const debtors = clients
    .map(client => ({
      client,
      sales: sales.filter(s => s.clientId === client.id),
      pending: getClientStats(client.id, sales).totalPending
    }));
  // Dívidas de clientes excluídos continuam visíveis (e a soma bate com "A receber")
  const orphans = sales.filter(s => !clients.some(c => c.id === s.clientId));
  debtors.push({
    client: { name: 'Clientes removidos', phone: '' },
    sales: orphans,
    pending: round2(orphans.filter(s => !s.preorder).reduce((sum, s) => sum + getRemaining(s), 0))
  });

  const owing = debtors.filter(d => d.pending > 0).sort((a, b) => b.pending - a.pending);
  if (owing.length === 0) return reportEmpty('Ninguém está devendo. Está tudo em dia!');

  const max = owing[0].pending;
  const row = ({ client, sales: own, pending }) => {
    const url = buildWhatsappUrl(client, pending);
    const width = Math.max(4, Math.round((pending / max) * 100));
    const oldest = Number(getPendingByYear(own)[0][0]);
    const since = oldest < new Date().getFullYear() ? `<span class="debt-since">desde ${oldest}</span>` : '';
    return `
      <li class="share-row debtor-row">
        <span class="share-name">${escapeHtml(client.name)} ${since}</span>
        <span class="share-value money-pending">${formatBRL(pending)}</span>
        ${url ? `<a class="whatsapp-btn" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Cobrar ${escapeHtml(client.name)} pelo WhatsApp">${ICON_WHATSAPP} Cobrar</a>` : ''}
        <div class="share-bar"><div class="share-bar-fill debt" style="width: ${width}%"></div></div>
      </li>`;
  };
  const list = items => `<ul class="share-list">${items.map(row).join('')}</ul>`;
  const rest = owing.slice(5);
  return list(owing.slice(0, 5)) + (rest.length
    ? `<details class="more-debtors"><summary>Ver mais devedores (${rest.length})</summary>${list(rest)}</details>`
    : '');
}

function renderReports() {
  const { clients, sales } = loadData();
  const confirmed = sales.filter(s => !s.preorder);
  const preorders = sales.filter(s => s.preorder);
  const setText = (id, text) => { document.getElementById(id).textContent = text; };

  const years = getReportYears(sales);
  if (!years.includes(reportYear)) reportYear = years[years.length - 1];
  document.getElementById('year-filter').innerHTML = years.map(y =>
    `<button type="button" class="year-btn${y === reportYear ? ' active' : ''}" data-year="${y}" aria-pressed="${y === reportYear}">${y}</button>`
  ).join('');

  const inYear = s => getSaleYear(s) === reportYear;
  const open = list => list.reduce((sum, s) => sum + getRemaining(s), 0);

  // A receber: vendas do ano escolhido, avisando o que está em aberto nos outros
  const otherOpen = open(confirmed.filter(s => !inYear(s)));
  setText('pending-total', formatBRL(open(confirmed.filter(inYear))));
  setText('pending-note', otherOpen > 0.005
    ? `+ ${formatBRL(otherOpen)} de outros anos`
    : `Vendas de ${reportYear}`);

  // Recebido: pela data do pagamento
  setText('paid-total', formatBRL(getYearPayments(sales).reduce((sum, p) => sum + p.amount, 0)));

  const yearPreorders = preorders.filter(inYear);
  const others = preorders.length - yearPreorders.length;
  const reservedPaid = yearPreorders.reduce((sum, s) => sum + s.amountPaid, 0);
  setText('preorder-total', formatBRL(yearPreorders.reduce((sum, s) => sum + s.amount, 0)));
  setText('preorder-note', (yearPreorders.length === 0
    ? `Nenhuma reserva de ${reportYear}`
    : `${yearPreorders.length === 1 ? '1 reserva' : `${yearPreorders.length} reservas`} (sinal recebido: ${formatBRL(reservedPaid)})`)
    + (others > 0 ? `. Há mais ${others} de outros anos` : ''));

  document.getElementById('monthly-chart').innerHTML = buildMonthlyChart(sales);
  document.getElementById('method-breakdown').innerHTML = buildMethodBreakdown(sales);
  document.getElementById('top-debtors').innerHTML = buildTopDebtors(clients, sales);
}

function renderAll() {
  renderSales();
  renderClients();
  renderReports();
}

function setFilter(filter) {
  currentFilter = filter;
  renderSales();
}

// ===== EVENTOS DAS LISTAS (delegação: um único listener por lista) =====
// ===== Histórico de compras do cliente =====
let historyClientId = null;

function buildHistoryItem(sale) {
  const remaining = round2(sale.amount - sale.amountPaid);
  const status = remaining <= 0 ? ['paid', 'Pago'] : sale.amountPaid > 0 ? ['partial', 'Parcial'] : ['pending', 'Pendente'];
  const payments = sale.payments.length === 0 ? '' : `
    <details class="history-payments">
      <summary>Pagamentos (${sale.payments.length})</summary>
      <ul>${sale.payments.map(p => `
        <li>
          <span>${p.date ? formatDateOnly(p.date) : 'Sem data'}</span>
          <span>${escapeHtml(PAYMENT_METHODS[p.method] || PAYMENT_METHODS.unknown)}</span>
          <strong>${formatBRL(p.amount)}</strong>
        </li>`).join('')}
      </ul>
    </details>`;

  return `
    <li class="history-item${sale.preorder ? ' is-preorder' : ''}">
      <div class="history-line">
        <span class="history-date">${formatDate(sale.date)} <span>#${escapeHtml(sale.number)}</span></span>
        ${sale.preorder ? '<span class="badge-preorder">Pré-venda</span>' : ''}
      </div>
      <div class="history-product">${escapeHtml(sale.product || 'Produto não informado')}</div>
      <div class="history-line">
        <strong class="history-amount">${formatBRL(sale.amount)}</strong>
        <span class="sale-status ${status[0]}">${status[1]}</span>
      </div>
      ${remaining > 0 && sale.amountPaid > 0 ? `<div class="history-remaining">Falta ${formatBRL(remaining)}</div>` : ''}
      ${payments}
    </li>`;
}

// Lista agrupada por mês, da compra mais recente para a mais antiga
function buildHistoryList(sales) {
  if (sales.length === 0) return '<p class="report-empty">Nenhuma compra registrada ainda.</p>';

  const newestFirst = (x, y) =>
    (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0) || sales.indexOf(y) - sales.indexOf(x);
  const groups = new Map();
  [...sales].sort(newestFirst).forEach((sale) => {
    const month = formatMonth(sale.date);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(sale);
  });

  return [...groups].map(([month, items]) => `
    <h4 class="history-month">${escapeHtml(month)}</h4>
    <ul class="history-list">${items.map(buildHistoryItem).join('')}</ul>`).join('');
}

function openClientHistory(clientId) {
  const { clients, sales } = loadData();
  const client = clients.find(c => c.id === clientId);
  if (!client) return;
  historyClientId = clientId;

  const stats = getClientStats(clientId, sales);
  const url = buildWhatsappUrl(client, stats.totalPending);

  document.getElementById('history-title').textContent = client.name;
  document.getElementById('history-avatar').textContent = getInitials(client.name);
  document.getElementById('history-phone').textContent = client.phone || '(sem telefone)';
  document.getElementById('history-summary').innerHTML = `
    <div><span>Comprado</span><strong>${formatBRL(stats.totalValue)}</strong></div>
    <div><span>Pago</span><strong class="money-paid">${formatBRL(stats.totalPaid)}</strong></div>
    <div><span>A receber</span><strong class="${stats.totalPending > 0 ? 'money-pending' : ''}">${formatBRL(stats.totalPending)}</strong></div>`;

  const whatsapp = document.getElementById('history-whatsapp');
  whatsapp.hidden = !url;
  if (url) {
    whatsapp.href = url;
    whatsapp.innerHTML = `${ICON_WHATSAPP} ${stats.totalPending > 0 ? 'Cobrar' : 'WhatsApp'}`;
  }

  document.getElementById('history-body').innerHTML =
    buildHistoryList(sales.filter(s => s.clientId === clientId));
  document.getElementById('history-modal').style.display = 'flex';
  document.querySelector('#history-modal .modal-content').scrollTop = 0;
  document.getElementById('history-close').focus();
}

function closeClientHistory() {
  const modal = document.getElementById('history-modal');
  if (modal.style.display !== 'flex') return;
  modal.style.display = 'none';
  // devolve o foco ao avatar que abriu a janela
  const avatar = [...document.querySelectorAll('.client-avatar[data-id]')].find(el => el.dataset.id === historyClientId);
  if (avatar) avatar.focus();
}

function newSaleFromHistory() {
  const clientId = historyClientId;
  closeClientHistory();
  openSaleModal();
  document.getElementById('client-select').value = clientId;
}

function handleClientsListClick(e) {
  const history = e.target.closest('[data-action="client-history"]');
  if (history) {
    openClientHistory(history.dataset.id);
    return;
  }
  const btn = e.target.closest('button[data-action="edit-client"]');
  if (btn) openClientModal(btn.dataset.id);
}

function handleSalesListClick(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const index = parseInt(btn.dataset.index, 10);

  switch (btn.dataset.action) {
    case 'payment':
      openPaymentModal(index);
      break;
    case 'pay-full':
      openPaymentModal(index, { fillRemaining: true });
      break;
    case 'confirm-preorder':
      confirmPreorder(index);
      break;
    case 'edit-sale':
      openSaleEditModal(index);
      break;
    case 'remove-payment':
      removePayment(btn.dataset.saleId, btn.dataset.paymentId);
      break;
  }
}

// O evento "toggle" do <details> não borbulha, por isso usamos a fase de captura
function handlePaymentsToggle(e) {
  const details = e.target;
  if (!details.matches || !details.matches('details.sale-payments')) return;
  if (details.open) {
    openPaymentDetails.add(details.dataset.saleId);
  } else {
    openPaymentDetails.delete(details.dataset.saleId);
  }
}

// ===== CLIENT MODAL =====
function openClientModal(clientId = null) {
  const { clients } = loadData();
  const modal = document.getElementById('client-modal');
  const form = document.getElementById('client-form');
  const title = document.getElementById('client-modal-title');
  const deleteBtn = document.getElementById('client-delete-btn');
  
  form.reset();
  document.getElementById('client-id').value = '';
  
  if (clientId) {
    const client = clients.find(c => c.id === clientId);
    if (client) {
      title.textContent = 'Editar Cliente';
      document.getElementById('client-id').value = client.id;
      document.getElementById('client-name').value = client.name;
      document.getElementById('client-phone').value = client.phone || '';
      deleteBtn.style.display = 'inline-flex';
      deleteBtn.onclick = () => {
        if (confirm('Excluir este cliente? As vendas associadas manterão o nome mas perderão o vínculo.')) {
          deleteClient(client.id);
          closeClientModal();
        }
      };
    }
  } else {
    title.textContent = 'Novo Cliente';
    deleteBtn.style.display = 'none';
  }
  
  modal.style.display = 'flex';
}

function closeClientModal() {
  document.getElementById('client-modal').style.display = 'none';
}

function handleClientSubmit(e) {
  e.preventDefault();
  const clientId = document.getElementById('client-id').value;
  const name = document.getElementById('client-name').value.trim();
  const phone = document.getElementById('client-phone').value.trim();
  
  if (!name) {
    alert('Nome é obrigatório.');
    return;
  }
  
  const { clients, sales } = loadData();
  
  if (clientId) {
    // Edit existing
    const client = clients.find(c => c.id === clientId);
    if (client) {
      client.name = name;
      client.phone = phone;
    }
  } else {
    // Add new
    clients.push({
      id: generateId(),
      name,
      phone
    });
  }
  
  saveData(clients, sales);
  renderAll();
  closeClientModal();
}

function deleteClient(id) {
  const { clients, sales } = loadData();
  const filteredClients = clients.filter(c => c.id !== id);
  saveData(filteredClients, sales);
  renderAll();
}

// ===== SALE MODAL =====
function fillClientSelect(selectedId = '') {
  const { clients } = loadData();
  const select = document.getElementById('client-select');
  select.innerHTML = '<option value="">Selecione um cliente</option>';
  clients.forEach(client => {
    const option = document.createElement('option');
    option.value = client.id;
    option.textContent = `${client.name} ${client.phone ? `(${client.phone})` : ''}`;
    option.selected = client.id === selectedId;
    select.appendChild(option);
  });
}

function openSaleModal() {
  fillClientSelect();
  document.getElementById('sale-product').value = '';
  document.getElementById('sale-amount').value = '';
  document.getElementById('sale-preorder').checked = false;
  document.getElementById('sale-id').value = '';
  document.getElementById('sale-modal-title').textContent = 'Nova Venda';
  // Hide delete button for new sales
  document.getElementById('sale-delete-btn').style.display = 'none';
  document.getElementById('sale-modal').style.display = 'flex';
}

function closeSaleModal() {
  document.getElementById('sale-modal').style.display = 'none';
}

function handleSaleSubmit(e) {
  e.preventDefault();
  const clientId = document.getElementById('client-select').value;
  const amount = round2(parseFloat(document.getElementById('sale-amount').value));
  const product = document.getElementById('sale-product').value.trim();
  const preorder = document.getElementById('sale-preorder').checked;
  const saleId = document.getElementById('sale-id').value;
  
  if (!clientId) {
    alert('Selecione um cliente.');
    return;
  }
  if (isNaN(amount) || amount <= 0) {
    alert('Valor inválido.');
    return;
  }
  
  const { clients, sales } = loadData();
  const client = clients.find(c => c.id === clientId);
  if (!client) {
    alert('Cliente não encontrado.');
    return;
  }
  
  if (saleId) {
    // Edit existing sale
    const sale = sales.find(s => s.id === saleId);
    if (sale) {
      if (amount < sale.amountPaid) {
        alert(`O valor da venda não pode ser menor que o já pago (${formatBRL(sale.amountPaid)}). Remova ou ajuste os pagamentos antes.`);
        return;
      }
      sale.clientId = clientId;
      sale.amount = amount;
      sale.product = product;
      sale.preorder = preorder;
    }
  } else {
    // Add new sale
    sales.push({ 
      id: generateId(),
      number: generateSaleNumber(),
      clientId, 
      amount, 
      product,
      preorder,
      payments: [],
      amountPaid: 0,
      date: new Date().toISOString()
    });
  }
  
  saveData(clients, sales);
  renderAll();
  closeSaleModal();
}

function openSaleEditModal(saleIndex) {
  const { sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const deleteBtn = document.getElementById('sale-delete-btn');
  fillClientSelect(sale.clientId);
  
  document.getElementById('sale-product').value = sale.product;
  document.getElementById('sale-amount').value = sale.amount;
  document.getElementById('sale-preorder').checked = sale.preorder;
  document.getElementById('sale-id').value = sale.id;
  document.getElementById('sale-modal-title').textContent = `Editar Venda #${sale.number}`;
  // Show delete button for existing sales
  deleteBtn.style.display = 'inline-flex';
  deleteBtn.onclick = () => {
    const warning = sale.amountPaid > 0
      ? `\n\nATENÇÃO: os pagamentos registrados (${formatBRL(sale.amountPaid)}) também serão apagados.`
      : '';
    if (confirm(`Excluir esta venda?${warning}`)) {
      deleteSale(saleIndex);
      closeSaleModal();
    }
  };
  document.getElementById('sale-modal').style.display = 'flex';
}

function confirmPreorder(saleIndex) {
  const { clients, sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  sale.preorder = false;
  saveData(clients, sales);
  renderAll();
}

// ===== PAYMENT MODAL =====
function fillPaymentMethodSelect() {
  const select = document.getElementById('payment-method');
  select.innerHTML = '';
  Object.entries(PAYMENT_METHODS)
    .filter(([value]) => value !== 'unknown') // "Não informado" só existe para pagamentos antigos
    .forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    });
}

function openPaymentModal(saleIndex, { fillRemaining = false } = {}) {
  const { sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const remaining = getRemaining(sale);
  const today = todayISO();
  const amountInput = document.getElementById('payment-amount');
  const dateInput = document.getElementById('payment-date');
  
  document.getElementById('payment-sale-index').value = saleIndex;
  document.getElementById('payment-client').textContent = `Venda #${sale.number} - ${formatBRL(sale.amount)}`;
  document.getElementById('payment-remaining').textContent = `Restante: ${formatBRL(remaining)}`;
  amountInput.value = fillRemaining ? remaining.toFixed(2) : '';
  amountInput.max = remaining;
  amountInput.placeholder = `Máx: ${formatBRL(remaining)}`;
  dateInput.value = today;
  dateInput.max = today; // não permite data futura
  document.getElementById('payment-method').value = DEFAULT_PAYMENT_METHOD;
  
  document.getElementById('payment-modal').style.display = 'flex';
}

function closePaymentModal() {
  document.getElementById('payment-modal').style.display = 'none';
}

function handlePaymentSubmit(e) {
  e.preventDefault();
  const saleIndex = parseInt(document.getElementById('payment-sale-index').value, 10);
  const amount = round2(parseFloat(document.getElementById('payment-amount').value));
  const date = document.getElementById('payment-date').value;
  const method = document.getElementById('payment-method').value;
  
  if (isNaN(amount) || amount <= 0) {
    alert('Valor inválido.');
    return;
  }
  if (!date || date > todayISO()) {
    alert('Informe a data do pagamento (não pode ser uma data futura).');
    return;
  }
  if (!PAYMENT_METHODS[method] || method === 'unknown') {
    alert('Selecione a forma de pagamento.');
    return;
  }
  
  const { clients, sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const remaining = getRemaining(sale);
  if (amount > remaining) {
    alert(`Valor excede o restante (${formatBRL(remaining)}).`);
    return;
  }
  
  sale.payments.push({ id: generateId(), amount, date, method });
  sale.amountPaid = sumPayments(sale.payments);
  saveData(clients, sales);
  renderAll();
  closePaymentModal();
}

function removePayment(saleId, paymentId) {
  const { clients, sales } = loadData();
  const sale = sales.find(s => s.id === saleId);
  const payment = sale && sale.payments.find(p => p.id === paymentId);
  if (!payment) return;
  
  if (!confirm(`Remover o pagamento de ${formatBRL(payment.amount)} (${formatDateOnly(payment.date)})?`)) return;
  
  sale.payments = sale.payments.filter(p => p.id !== paymentId);
  sale.amountPaid = sumPayments(sale.payments);
  saveData(clients, sales);
  renderAll();
}

// ===== DATA CLEARING =====
function clearAllData() {
  if (confirm('Tem certeza que deseja limpar todos os dados?\n\nIsso removerá todos os clientes e vendas. Esta ação não pode ser desfeita.')) {
    localStorage.removeItem('clients');
    localStorage.removeItem('sales');
    // "Limpar tudo" também apaga a cópia de segurança e o registro de backup deste aparelho
    localStorage.removeItem('backupSafetyCopy');
    localStorage.removeItem('backupMeta');
    localStorage.removeItem('driveMeta');
    document.dispatchEvent(new Event('data-changed'));
    openPaymentDetails.clear();
    renderAll();
    alert('Todos os dados foram limpos com sucesso!');
  }
}

function deleteSale(index) {
  const { clients, sales } = loadData();
  sales.splice(index, 1);
  saveData(clients, sales);
  renderAll();
}

// ===== NAVEGAÇÃO =====
// Cada aba é uma <section data-view="..."> e o endereço (#vendas, #clientes, #relatorios)
// define qual está visível. Assim o botão "voltar" do navegador e o F5 funcionam como esperado.
const VIEWS = ['vendas', 'clientes', 'relatorios', 'backup'];
const DEFAULT_VIEW = 'vendas';

function getViewFromHash() {
  const name = window.location.hash.slice(1);
  return VIEWS.includes(name) ? name : DEFAULT_VIEW;
}

function showView(name) {
  document.querySelectorAll('[data-view]').forEach(section => {
    section.hidden = section.dataset.view !== name;
  });
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === name) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
  window.scrollTo(0, 0);
}

// ----- Menu (botão do cabeçalho) -----
function isMenuOpen() {
  return document.body.classList.contains('menu-open');
}

function openMenu() {
  document.body.classList.add('menu-open');
  document.getElementById('menu-toggle').setAttribute('aria-expanded', 'true');
  const menu = document.getElementById('app-menu');
  const target = menu.querySelector('a[aria-current="page"]') || menu.querySelector('a');
  if (target) target.focus();
}

function closeMenu({ returnFocus = true } = {}) {
  if (!isMenuOpen()) return;
  document.body.classList.remove('menu-open');
  const toggle = document.getElementById('menu-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  if (returnFocus) toggle.focus();
}

// Mantém o foco do teclado dentro do menu enquanto ele está aberto
function trapMenuFocus(e) {
  if (e.key !== 'Tab' || !isMenuOpen()) return;
  // Só itens visíveis (o botão "Instalar aplicativo" fica oculto quando não se aplica)
  const focusable = [...document.getElementById('app-menu').querySelectorAll('a[href], button')]
    .filter(el => el.offsetParent !== null);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function initNavigation() {
  document.getElementById('menu-toggle').addEventListener('click', () => {
    isMenuOpen() ? closeMenu() : openMenu();
  });
  document.getElementById('menu-close').addEventListener('click', () => closeMenu());
  document.getElementById('menu-overlay').addEventListener('click', () => closeMenu());
  document.getElementById('app-menu').addEventListener('click', (e) => {
    // Fecha o menu ao escolher uma aba (inclusive se for a aba que já está aberta)
    if (e.target.closest('a[data-nav]')) closeMenu();
  });
  document.addEventListener('keydown', trapMenuFocus);

  window.addEventListener('hashchange', () => showView(getViewFromHash()));
  showView(getViewFromHash());
}

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  fillPaymentMethodSelect();
  renderAll();

  // Listas (delegação de eventos)
  document.getElementById('clients-list').addEventListener('click', handleClientsListClick);
  document.getElementById('history-close').addEventListener('click', closeClientHistory);
  document.getElementById('history-new-sale').addEventListener('click', newSaleFromHistory);
  document.getElementById('history-modal').addEventListener('click', (e) => {
    if (e.target.id === 'history-modal') closeClientHistory();
  });
  document.getElementById('sales-list').addEventListener('click', handleSalesListClick);
  document.getElementById('sales-list').addEventListener('toggle', handlePaymentsToggle, true);
  
  // Client modal events
  document.getElementById('add-client-btn').addEventListener('click', () => openClientModal());
  document.getElementById('client-form').addEventListener('submit', handleClientSubmit);
  document.getElementById('client-modal').addEventListener('click', (e) => {
    if (e.target.id === 'client-modal') closeClientModal();
  });
  
  // Sale modal events
  document.getElementById('add-sale-btn').addEventListener('click', openSaleModal);
  document.getElementById('sale-form').addEventListener('submit', handleSaleSubmit);
  document.getElementById('sale-modal').addEventListener('click', (e) => {
    if (e.target.id === 'sale-modal') closeSaleModal();
  });
  
  // Payment modal events
  document.getElementById('payment-form').addEventListener('submit', handlePaymentSubmit);
  document.getElementById('payment-modal').addEventListener('click', (e) => {
    if (e.target.id === 'payment-modal') closePaymentModal();
  });
  
  document.getElementById('year-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-year]');
    if (!btn) return;
    reportYear = Number(btn.dataset.year);
    renderReports();
  });

  // Clear data button
  document.getElementById('clear-data-btn').addEventListener('click', openWipeModal); // backup.js: pede senha
  
  // Filter buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setFilter(btn.dataset.filter);
    });
  });
  
  // Close modals with Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenu();
      closeClientModal();
      closeSaleModal();
      closePaymentModal();
      closeClientHistory();
    }
  });
});

// ===== PWA: instalar na tela inicial e funcionar offline =====
let deferredInstallPrompt = null;

function setInstallVisible(visible) {
  const item = document.getElementById('install-item');
  if (item) item.hidden = !visible;
}

// O navegador avisa quando o app pode ser instalado (Chrome/Edge/Android)
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  setInstallVisible(true);
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  setInstallVisible(false);
});

document.addEventListener('DOMContentLoaded', () => {
  setInstallVisible(Boolean(deferredInstallPrompt));
  document.getElementById('install-btn').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    closeMenu();
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    setInstallVisible(false);
  });
});

// Service worker só funciona via http(s), não ao abrir o arquivo direto do computador
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

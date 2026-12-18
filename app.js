// app.js
let currentFilter = 'all'; // 'all', 'pending', 'paid'

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function generateSaleNumber() {
  const { sales } = loadData();
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const count = sales.filter(s => s.date.startsWith(`${year}-${month}`)).length + 1;
  return `${year}${month}${String(count).padStart(4, '0')}`;
}

function loadData() {
  const clients = JSON.parse(localStorage.getItem('clients')) || [];
  const sales = JSON.parse(localStorage.getItem('sales')) || [];
  return { clients, sales };
}

function saveData(clients, sales) {
  localStorage.setItem('clients', JSON.stringify(clients));
  localStorage.setItem('sales', JSON.stringify(sales));
}

function getClientStats(clientId, sales) {
  const clientSales = sales.filter(s => s.clientId === clientId);
  const purchaseCount = clientSales.length;
  const totalValue = clientSales.reduce((sum, s) => sum + s.amount, 0);
  const totalPaid = clientSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
  const totalPending = totalValue - totalPaid;
  return { purchaseCount, totalValue, totalPaid, totalPending };
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('pt-BR');
}

function renderClients() {
  const { clients, sales } = loadData();
  const clientsList = document.getElementById('clients-list');
  clientsList.innerHTML = '';
  
  const sortedClients = [...clients].sort((a, b) => a.name.localeCompare(b.name));
  
  sortedClients.forEach(client => {
    const stats = getClientStats(client.id, sales);
    const div = document.createElement('div');
    div.className = 'client-item';
    div.innerHTML = `
      <div class="client-info">
        <strong>${client.name}</strong>
        <span class="client-phone">${client.phone || '(sem telefone)'}</span>
      </div>
      <div class="client-stats">
        <span class="stat">Compras: ${stats.purchaseCount}</span>
        <span class="stat total">Total: R$ ${stats.totalValue.toFixed(2)}</span>
        <span class="stat paid">Pago: R$ ${stats.totalPaid.toFixed(2)}</span>
        <span class="stat pending">A receber: R$ ${stats.totalPending.toFixed(2)}</span>
      </div>
      <button class="edit-btn" data-id="${client.id}">✏️ Editar</button>
    `;
    clientsList.appendChild(div);
  });
  
  document.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = e.target.dataset.id;
      openClientModal(id);
    });
  });
}

function renderSales() {
  const { sales, clients } = loadData();
  const salesList = document.getElementById('sales-list');
  salesList.innerHTML = '';
  
  // Filter sales
  let filteredSales = sales;
  if (currentFilter === 'pending') {
    filteredSales = sales.filter(s => (s.amountPaid || 0) < s.amount);
  } else if (currentFilter === 'paid') {
    filteredSales = sales.filter(s => (s.amountPaid || 0) >= s.amount);
  }
  
  // Update filter button states
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === currentFilter);
  });
  
  filteredSales.forEach((sale) => {
    const originalIndex = sales.findIndex(s => s.id === sale.id);
    const client = clients.find(c => c.id === sale.clientId);
    const clientName = client ? client.name : 'Cliente removido';
    const amountPaid = sale.amountPaid || 0;
    const remaining = sale.amount - amountPaid;
    const isFullyPaid = amountPaid >= sale.amount;
    const progress = sale.amount > 0 ? (amountPaid / sale.amount) * 100 : 0;
    
    let statusText, statusClass;
    if (isFullyPaid) {
      statusText = 'Pago';
      statusClass = 'paid';
    } else if (amountPaid > 0) {
      statusText = `Parcial (R$ ${amountPaid.toFixed(2)} / R$ ${sale.amount.toFixed(2)})`;
      statusClass = 'partial';
    } else {
      statusText = 'Pendente';
      statusClass = 'pending';
    }
    
    const div = document.createElement('div');
    div.className = 'sale-item';
    div.innerHTML = `
      <div class="sale-header">
        <span class="sale-number">#${sale.number}</span>
        <span class="sale-date">${formatDate(sale.date)}</span>
        <span class="sale-client">${clientName}</span>
      </div>
      <div class="sale-main">
        <span class="sale-amount">Total: R$ ${sale.amount.toFixed(2)}</span>
      </div>
      <div class="sale-progress-container">
        <div class="sale-progress" style="width: ${progress}%"></div>
      </div>
      <span class="sale-status ${statusClass}">${statusText}</span>
      <div class="sale-actions">
        ${!isFullyPaid ? `<button class="payment-btn" data-index="${originalIndex}">Registrar Pagamento</button>` : ''}
        <button class="toggle-btn" data-index="${originalIndex}">${isFullyPaid ? 'Marcar Pendente' : 'Marcar Pago Total'}</button>
        <button class="edit-btn" data-index="${originalIndex}">✏️ Editar</button>
      </div>
    `;
    salesList.appendChild(div);
  });
  
  // Update reports (always show totals for ALL sales, not filtered)
  const allPending = sales.reduce((sum, s) => sum + (s.amount - (s.amountPaid || 0)), 0);
  const allPaid = sales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
  document.getElementById('pending-total').textContent = `Total a Receber: R$ ${allPending.toFixed(2)}`;
  document.getElementById('paid-total').textContent = `Total Recebido: R$ ${allPaid.toFixed(2)}`;
  
  // Payment button handlers
  document.querySelectorAll('.payment-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      openPaymentModal(index);
    });
  });
  
  // Toggle handlers
  document.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      toggleSaleStatus(index);
    });
  });
  
  // Edit sale handlers
  document.querySelectorAll('.sale-item .edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      openSaleEditModal(index);
    });
  });
}

function setFilter(filter) {
  currentFilter = filter;
  renderSales();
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
  renderClients();
  renderSales();
  closeClientModal();
}

function deleteClient(id) {
  const { clients, sales } = loadData();
  const filteredClients = clients.filter(c => c.id !== id);
  saveData(filteredClients, sales);
  renderClients();
  renderSales();
}

// ===== SALE MODAL =====
function openSaleModal() {
  const { clients } = loadData();
  const modal = document.getElementById('sale-modal');
  const select = document.getElementById('client-select');
  const deleteBtn = document.getElementById('sale-delete-btn');
  
  select.innerHTML = '<option value="">Selecione um cliente</option>';
  clients.forEach(client => {
    const option = document.createElement('option');
    option.value = client.id;
    option.textContent = `${client.name} ${client.phone ? `(${client.phone})` : ''}`;
    select.appendChild(option);
  });
  
  document.getElementById('sale-amount').value = '';
  document.getElementById('sale-id').value = '';
  document.getElementById('sale-modal-title').textContent = 'Nova Venda';
  // Hide delete button for new sales
  deleteBtn.style.display = 'none';
  modal.style.display = 'flex';
}

function closeSaleModal() {
  document.getElementById('sale-modal').style.display = 'none';
}

function handleSaleSubmit(e) {
  e.preventDefault();
  const clientId = document.getElementById('client-select').value;
  const amount = parseFloat(document.getElementById('sale-amount').value);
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
      const oldAmount = sale.amount;
      const paidRatio = oldAmount > 0 ? (sale.amountPaid || 0) / oldAmount : 0;
      sale.clientId = clientId;
      sale.amount = amount;
      sale.amountPaid = amount * paidRatio; // Maintain payment proportion
    }
  } else {
    // Add new sale
    sales.push({ 
      id: generateId(),
      number: generateSaleNumber(),
      clientId, 
      amount, 
      amountPaid: 0,
      date: new Date().toISOString()
    });
  }
  
  saveData(clients, sales);
  renderSales();
  renderClients();
  closeSaleModal();
}

function openSaleEditModal(saleIndex) {
  const { sales, clients } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const modal = document.getElementById('sale-modal');
  const select = document.getElementById('client-select');
  const deleteBtn = document.getElementById('sale-delete-btn');
  
  select.innerHTML = '<option value="">Selecione um cliente</option>';
  clients.forEach(client => {
    const option = document.createElement('option');
    option.value = client.id;
    option.textContent = `${client.name} ${client.phone ? `(${client.phone})` : ''}`;
    if (client.id === sale.clientId) option.selected = true;
    select.appendChild(option);
  });
  
  document.getElementById('sale-amount').value = sale.amount;
  document.getElementById('sale-id').value = sale.id;
  document.getElementById('sale-modal-title').textContent = `Editar Venda #${sale.number}`;
  // Show delete button for existing sales
  deleteBtn.style.display = 'inline-flex';
  deleteBtn.onclick = () => {
    if (confirm('Excluir esta venda?')) {
      deleteSale(saleIndex);
      closeSaleModal();
    }
  };
  modal.style.display = 'flex';
}

// ===== PAYMENT MODAL =====
function openPaymentModal(saleIndex) {
  const { sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const modal = document.getElementById('payment-modal');
  const remaining = sale.amount - (sale.amountPaid || 0);
  
  document.getElementById('payment-sale-index').value = saleIndex;
  document.getElementById('payment-client').textContent = `Venda #${sale.number} - R$ ${sale.amount.toFixed(2)}`;
  document.getElementById('payment-remaining').textContent = `Restante: R$ ${remaining.toFixed(2)}`;
  document.getElementById('payment-amount').value = '';
  document.getElementById('payment-amount').max = remaining;
  document.getElementById('payment-amount').placeholder = `Máx: R$ ${remaining.toFixed(2)}`;
  
  modal.style.display = 'flex';
}

function closePaymentModal() {
  document.getElementById('payment-modal').style.display = 'none';
}

function handlePaymentSubmit(e) {
  e.preventDefault();
  const saleIndex = parseInt(document.getElementById('payment-sale-index').value);
  const amount = parseFloat(document.getElementById('payment-amount').value);
  
  if (isNaN(amount) || amount <= 0) {
    alert('Valor inválido.');
    return;
  }
  
  const { clients, sales } = loadData();
  const sale = sales[saleIndex];
  if (!sale) return;
  
  const remaining = sale.amount - (sale.amountPaid || 0);
  if (amount > remaining) {
    alert(`Valor excede o restante (R$ ${remaining.toFixed(2)}).`);
    return;
  }
  
  sale.amountPaid = (sale.amountPaid || 0) + amount;
  saveData(clients, sales);
  renderSales();
  renderClients();
  closePaymentModal();
}

// ===== DATA CLEARING =====
function clearAllData() {
  if (confirm('Tem certeza que deseja limpar todos os dados?\n\nIsso removerá todos os clientes e vendas. Esta ação não pode ser desfeita.')) {
    localStorage.removeItem('clients');
    localStorage.removeItem('sales');
    renderClients();
    renderSales();
    alert('Todos os dados foram limpos com sucesso!');
  }
}

function toggleSaleStatus(index) {
  const { clients, sales } = loadData();
  if (sales[index]) {
    const sale = sales[index];
    const amountPaid = sale.amountPaid || 0;
    if (amountPaid >= sale.amount) {
      sale.amountPaid = 0;
    } else {
      sale.amountPaid = sale.amount;
    }
    saveData(clients, sales);
    renderSales();
    renderClients();
  }
}

function deleteSale(index) {
  const { clients, sales } = loadData();
  sales.splice(index, 1);
  saveData(clients, sales);
  renderSales();
  renderClients();
}

document.addEventListener('DOMContentLoaded', () => {
  renderClients();
  renderSales();
  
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
  
  // Clear data button
  document.getElementById('clear-data-btn').addEventListener('click', clearAllData);
  
  // Filter buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setFilter(btn.dataset.filter);
    });
  });
  
  // Close modals with Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeClientModal();
      closeSaleModal();
      closePaymentModal();
    }
  });
});
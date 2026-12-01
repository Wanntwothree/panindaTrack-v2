// PanindaTrack Frontend Application
// Uses API to communicate with backend

// API Base URL - automatically detects production vs development
const API_BASE = '/api';

// State
let products = [];
let activeCategory = 'All';
let isEditing = false;
let isLoading = false;

// DOM Elements
const productList = document.getElementById('productList');
const editBtn = document.getElementById('editBtn');
const addProductBtn = document.getElementById('addProductBtn');
const categoryNav = document.getElementById('categoryNav');
const loadingOverlay = document.getElementById('loadingOverlay');
const errorToast = document.getElementById('errorToast');
const successToast = document.getElementById('successToast');

// Initialize app
document.addEventListener('DOMContentLoaded', async () => {
  await loadProducts();
  renderCategoryNav();
  renderProducts();
  setupEventListeners();
});

// Event Listeners
function setupEventListeners() {
  editBtn.addEventListener('click', toggleEditMode);
  addProductBtn.addEventListener('click', handleAddProduct);
}

// ===== API Functions =====

async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;

  const defaultOptions = {
    headers: {
      'Content-Type': 'application/json',
    },
  };

  const response = await fetch(url, { ...defaultOptions, ...options });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  return response.json();
}

async function loadProducts() {
  showLoading(true);
  try {
    const result = await apiRequest('/products');
    products = result.data || [];
  } catch (error) {
    showError('Failed to load products: ' + error.message);
    products = [];
  } finally {
    showLoading(false);
  }
}

async function createProduct(productData) {
  const result = await apiRequest('/products', {
    method: 'POST',
    body: JSON.stringify(productData),
  });
  return result.data;
}

async function updateProduct(id, productData) {
  const result = await apiRequest(`/products/${id}`, {
    method: 'PUT',
    body: JSON.stringify(productData),
  });
  return result.data;
}

async function deleteProduct(id) {
  const result = await apiRequest(`/products/${id}`, {
    method: 'DELETE',
  });
  return result.data;
}

async function adjustStock(id, action, quantity, notes) {
  const result = await apiRequest(`/products/${id}/stock`, {
    method: 'POST',
    body: JSON.stringify({ action, quantity, notes }),
  });
  return result.data;
}

async function fetchCategories() {
  const result = await apiRequest('/products/categories');
  return result.data || [];
}

// ===== UI Rendering =====

function showLoading(show) {
  isLoading = show;
  if (loadingOverlay) {
    loadingOverlay.style.display = show ? 'flex' : 'none';
  }
  // Disable buttons during loading
  const buttons = document.querySelectorAll('button:not(.category-btn)');
  buttons.forEach(btn => btn.disabled = show);
}

function showError(message) {
  if (errorToast) {
    errorToast.textContent = message;
    errorToast.classList.add('show');
    setTimeout(() => errorToast.classList.remove('show'), 4000);
  } else {
    alert(message); // Fallback
  }
}

function showSuccess(message) {
  if (successToast) {
    successToast.textContent = message;
    successToast.classList.add('show');
    setTimeout(() => successToast.classList.remove('show'), 3000);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatPrice(price) {
  return '₱' + parseFloat(price).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// Category Navigation
async function renderCategoryNav() {
  try {
    const categories = await fetchCategories();
    const allCount = products.length;

    categoryNav.innerHTML = [
      { category: 'All', count: allCount },
      ...categories
    ].map(cat => {
      const isActive = cat.category === activeCategory;
      return `
        <button class="category-btn${isActive ? ' active' : ''}"
                data-category="${escapeHtml(cat.category)}"
                aria-pressed="${isActive}"
                ${isLoading ? 'disabled' : ''}>
          ${escapeHtml(cat.category)}
          <span class="count">${cat.count}</span>
        </button>
      `;
    }).join('');

    // Add click handlers
    categoryNav.querySelectorAll('.category-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (isLoading) return;
        activeCategory = btn.dataset.category;
        renderCategoryNav();
        renderProducts();
      });
    });
  } catch (error) {
    console.error('Failed to render categories:', error);
  }
}

function getFilteredProducts() {
  let filtered = [...products];
  if (activeCategory !== 'All') {
    filtered = filtered.filter(p => p.category === activeCategory);
  }
  return filtered.sort((a, b) => {
    const catCompare = a.category.localeCompare(b.category);
    if (catCompare !== 0) return catCompare;
    return a.name.localeCompare(b.name);
  });
}

function renderProducts() {
  const filteredProducts = getFilteredProducts();

  if (filteredProducts.length === 0) {
    productList.innerHTML = `
      <li class="product-item" style="justify-content: center; padding: 40px 24px; color: var(--text-secondary);">
        ${activeCategory === 'All' ? 'No products yet. Click "Add product" to start.' : `No products in "${escapeHtml(activeCategory)}"`}
      </li>
    `;
    return;
  }

  productList.innerHTML = filteredProducts.map(product => `
    <li class="product-item" data-id="${product.id}">
      <div class="product-info">
        <span class="product-name">${escapeHtml(product.name)}</span>
        <span class="category-label">${escapeHtml(product.category)}</span>
      </div>
      <span class="product-price">${formatPrice(product.price)}</span>
    </li>
  `).join('');
}

// ===== Edit Mode =====

function toggleEditMode() {
  isEditing = !isEditing;
  editBtn.textContent = isEditing ? 'Done' : 'Edit';

  if (isEditing) {
    enableEditing();
  } else {
    disableEditing();
  }
}

function enableEditing() {
  const filteredProducts = getFilteredProducts();
  const items = productList.querySelectorAll('.product-item');

  items.forEach((item, index) => {
    const product = filteredProducts[index];
    const nameEl = item.querySelector('.product-name');
    const categoryEl = item.querySelector('.category-label');
    const priceEl = item.querySelector('.product-price');

    nameEl.innerHTML = `<input type="text" class="edit-input" value="${escapeHtml(product.name)}" data-field="name" data-product-id="${product.id}" style="padding: 4px 8px; width: 100%;">`;
    categoryEl.innerHTML = `<input type="text" class="edit-input" value="${escapeHtml(product.category)}" data-field="category" data-product-id="${product.id}" style="padding: 2px 8px; font-size: 11px;">`;
    priceEl.innerHTML = `<input type="number" class="edit-input" value="${product.price}" data-field="price" data-product-id="${product.id}" step="0.01" min="0" style="padding: 4px 8px; font-weight: 700; text-align: right; width: 100px;">`;
  });

  addProductBtn.textContent = 'Save';

  // Disable category nav during editing
  categoryNav.querySelectorAll('.category-btn').forEach(btn => {
    btn.disabled = true;
    btn.style.opacity = '0.5';
    btn.style.cursor = 'not-allowed';
  });
}

async function disableEditing() {
  const inputs = productList.querySelectorAll('.edit-input');
  const updates = [];

  inputs.forEach(input => {
    const productId = input.dataset.productId;
    const field = input.dataset.field;
    const value = input.value;

    if (field === 'price') {
      updates.push({ productId, field, value: parseFloat(value) || 0 });
    } else {
      updates.push({ productId, field, value });
    }
  });

  // Batch update all changes
  showLoading(true);
  try {
    for (const update of updates) {
      const product = products.find(p => p.id === update.productId);
      if (product) {
        await updateProduct(update.productId, {
          name: update.field === 'name' ? update.value : product.name,
          category: update.field === 'category' ? update.value : product.category,
          price: update.field === 'price' ? update.value : product.price,
        });
      }
    }
    showSuccess('Changes saved successfully');
  } catch (error) {
    showError('Failed to save changes: ' + error.message);
  } finally {
    showLoading(false);
    await loadProducts();
    renderCategoryNav();
    renderProducts();
    addProductBtn.textContent = 'Add product';

    // Re-enable category nav
    categoryNav.querySelectorAll('.category-btn').forEach(btn => {
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.cursor = '';
    });
  }
}

// ===== Add Product =====

async function handleAddProduct() {
  if (isEditing) {
    await disableEditing();
    isEditing = false;
    editBtn.textContent = 'Edit';
    return;
  }

  const newCategory = activeCategory !== 'All' ? activeCategory : 'General';
  const newProductData = {
    name: 'New Product',
    category: newCategory,
    price: 0.00,
    quantity: 0,
  };

  showLoading(true);
  try {
    const newProduct = await createProduct(newProductData);
    products.push(newProduct);
    showSuccess('Product added successfully');
    renderCategoryNav();
    renderProducts();

    // Scroll to new product
    const newItem = productList.lastElementChild;
    if (newItem) {
      newItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Auto-focus the name input for immediate editing
      setTimeout(() => {
        const nameInput = newItem.querySelector('.product-name');
        if (nameInput) {
          // Could add click-to-edit here if desired
        }
      }, 300);
    }
  } catch (error) {
    showError('Failed to add product: ' + error.message);
  } finally {
    showLoading(false);
  }
}

// ===== Keyboard Shortcuts =====

document.addEventListener('keydown', (e) => {
  // Escape to exit edit mode
  if (e.key === 'Escape' && isEditing) {
    disableEditing();
    isEditing = false;
    editBtn.textContent = 'Edit';
  }

  // Enter to save in edit mode (when focused on input)
  if (e.key === 'Enter' && isEditing && document.activeElement.classList.contains('edit-input')) {
    e.preventDefault();
    disableEditing();
    isEditing = false;
    editBtn.textContent = 'Edit';
  }
});

// ===== Toast Styles (injected) =====
const toastStyles = document.createElement('style');
toastStyles.textContent = `
  .toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 12px 20px;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 500;
    z-index: 1000;
    transform: translateY(100px);
    opacity: 0;
    transition: all 0.3s ease;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  }
  .toast.show {
    transform: translateY(0);
    opacity: 1;
  }
  .toast.error {
    background: #dc2626;
    color: white;
  }
  .toast.success {
    background: #16a34a;
    color: white;
  }
  #loadingOverlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(255,255,255,0.8);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 999;
    backdrop-filter: blur(2px);
  }
  #loadingOverlay::after {
    content: '';
    width: 32px;
    height: 32px;
    border: 3px solid var(--border-color);
    border-top-color: var(--text-main);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(toastStyles);

// Inject toast containers
const toastContainer = document.createElement('div');
toastContainer.innerHTML = `
  <div id="errorToast" class="toast error"></div>
  <div id="successToast" class="toast success"></div>
  <div id="loadingOverlay"></div>
`;
document.body.appendChild(toastContainer);
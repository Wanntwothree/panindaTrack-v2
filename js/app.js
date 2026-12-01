// Product data
const products = [
    { name: "Coca-Cola 330ml", category: "Beverages", price: 45.00 },
    { name: "Lucky Me Pancit Canton", category: "Noodles", price: 15.00 },
    { name: "Sky Flakes Crackers", category: "Snacks", price: 60.00 },
    { name: "Nescafe 3-in-1 30g", category: "Beverages", price: 12.00 },
    { name: "Maine Condensed Milk 390g", category: "Dairy", price: 55.00 },
    { name: "Purefoods Hotdog 160g", category: "Meat", price: 48.00 },
    { name: "Del Monte Pineapple Juice 240ml", category: "Beverages", price: 35.00 },
    { name: "Century Tuna Flakes 155g", category: "Canned Goods", price: 42.00 },
    { name: "Bear Brand Powdered Milk 33g", category: "Dairy", price: 28.00 },
    { name: "Jack n Jill Chippy 22g", category: "Snacks", price: 14.00 }
];

// DOM elements
const productList = document.getElementById('productList');
const editBtn = document.getElementById('editBtn');
const addProductBtn = document.getElementById('addProductBtn');
const categoryNav = document.getElementById('categoryNav');

// State
let activeCategory = 'All';
let isEditing = false;

// Format price as Philippine Peso
function formatPrice(price) {
    return '₱' + price.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Get unique categories sorted alphabetically
function getCategories() {
    const categories = [...new Set(products.map(p => p.category))].sort();
    return ['All', ...categories];
}

// Get product count per category
function getCategoryCounts() {
    const counts = {};
    products.forEach(p => {
        counts[p.category] = (counts[p.category] || 0) + 1;
    });
    return counts;
}

// Get filtered and sorted products
function getFilteredProducts() {
    let filtered = [...products];
    if (activeCategory !== 'All') {
        filtered = filtered.filter(p => p.category === activeCategory);
    }
    return filtered.sort((a, b) => {
        const categoryCompare = a.category.localeCompare(b.category);
        if (categoryCompare !== 0) return categoryCompare;
        return a.name.localeCompare(b.name);
    });
}

// Render category navigation
function renderCategoryNav() {
    const categories = getCategories();
    const counts = getCategoryCounts();

    categoryNav.innerHTML = categories.map(cat => {
        const count = cat === 'All' ? products.length : (counts[cat] || 0);
        const isActive = cat === activeCategory;
        return `
            <button class="category-btn${isActive ? ' active' : ''}"
                    data-category="${escapeHtml(cat)}"
                    aria-pressed="${isActive}">
                ${escapeHtml(cat)}
                <span class="count">${count}</span>
            </button>
        `;
    }).join('');

    // Add click handlers
    categoryNav.querySelectorAll('.category-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            activeCategory = btn.dataset.category;
            renderCategoryNav();
            renderProducts();
        });
    });
}

// Render products
function renderProducts() {
    const filteredProducts = getFilteredProducts();

    if (filteredProducts.length === 0) {
        productList.innerHTML = `
            <li class="product-item" style="justify-content: center; padding: 40px 24px; color: var(--text-secondary);">
                No products in this category
            </li>
        `;
        return;
    }

    productList.innerHTML = filteredProducts.map(product => `
        <li class="product-item">
            <div class="product-info">
                <span class="product-name">${escapeHtml(product.name)}</span>
                <span class="category-label">${escapeHtml(product.category)}</span>
            </div>
            <span class="product-price">${formatPrice(product.price)}</span>
        </li>
    `).join('');
}

// Edit mode state

// Edit button handler
editBtn.addEventListener('click', () => {
    isEditing = !isEditing;
    editBtn.textContent = isEditing ? 'Done' : 'Edit';

    if (isEditing) {
        enableEditing();
    } else {
        disableEditing();
    }
});

// Enable editing mode
function enableEditing() {
    const filteredProducts = getFilteredProducts();
    const items = productList.querySelectorAll('.product-item');
    items.forEach((item, index) => {
        const product = filteredProducts[index];
        const nameEl = item.querySelector('.product-name');
        const categoryEl = item.querySelector('.category-label');
        const priceEl = item.querySelector('.product-price');

        nameEl.innerHTML = `<input type="text" class="edit-input" value="${escapeHtml(product.name)}" data-field="name" data-product-id="${products.indexOf(product)}" style="padding: 4px 8px; width: 100%;">`;
        categoryEl.innerHTML = `<input type="text" class="edit-input" value="${escapeHtml(product.category)}" data-field="category" data-product-id="${products.indexOf(product)}" style="padding: 2px 8px; font-size: 11px;">`;
        priceEl.innerHTML = `<input type="number" class="edit-input" value="${product.price}" data-field="price" data-product-id="${products.indexOf(product)}" step="0.01" min="0" style="padding: 4px 8px; font-weight: 700; text-align: right; width: 100px;">`;
    });

    addProductBtn.textContent = 'Save';

    // Disable category nav during editing
    categoryNav.querySelectorAll('.category-btn').forEach(btn => {
        btn.disabled = true;
        btn.style.opacity = '0.5';
        btn.style.cursor = 'not-allowed';
    });
}

// Disable editing mode
function disableEditing() {
    const inputs = productList.querySelectorAll('.edit-input');
    inputs.forEach(input => {
        const productIndex = parseInt(input.dataset.productId, 10);
        const field = input.dataset.field;
        const value = input.value;

        if (field === 'price') {
            products[productIndex][field] = parseFloat(value) || 0;
        } else {
            products[productIndex][field] = value;
        }
    });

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

// Add product button handler
addProductBtn.addEventListener('click', () => {
    if (isEditing) {
        // Save changes when in edit mode
        disableEditing();
        isEditing = false;
        editBtn.textContent = 'Edit';
    } else {
        // Add new product - use active category if not "All"
        const newCategory = activeCategory !== 'All' ? activeCategory : 'Category';
        const newProduct = {
            name: 'New Product',
            category: newCategory,
            price: 0.00
        };
        products.push(newProduct);
        renderCategoryNav();
        renderProducts();

        // Scroll to new product and focus
        const newItem = productList.lastElementChild;
        if (newItem) {
            newItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }
});

// Initial render
renderCategoryNav();
renderProducts();
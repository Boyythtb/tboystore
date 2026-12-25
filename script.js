import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, onValue, set, update } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

/* ==========================================================================
   TBOYTECH E-COMMERCE CORE SYSTEM
   ========================================================================== */

const firebaseConfig = {
    apiKey: "AIzaSyAVyfE6UokZhfdCLi84d50F-b7B3APZeew",
    authDomain: "tboy-product-1a536.firebaseapp.com",
    databaseURL: "https://tboy-product-1a536-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "tboy-product-1a536",
    storageBucket: "tboy-product-1a536.firebasestorage.app",
    messagingSenderId: "257793543334",
    appId: "1:257793543334:web:2f568177924640317eb867",
    measurementId: "G-BYLMQFS9VX"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let auth = null;
let currentUser = null;
const googleProvider = new GoogleAuthProvider();

try {
    auth = getAuth(app);
    auth.useDeviceLanguage();
    onAuthStateChanged(auth, (user) => {
        currentUser = user || null;
        if (typeof window.updateUserAuthUI === 'function') {
            window.updateUserAuthUI();
        }
    });
} catch (error) {
    console.warn("⚠️ Firebase Auth offline mode.");
}

// App State
let products = [];
let cart = JSON.parse(localStorage.getItem('tboy_cart')) || [];
let wishlist = JSON.parse(localStorage.getItem('tboy_wishlist')) || [];
let orderHistory = JSON.parse(localStorage.getItem('tboy_orders')) || [];
let compareList = [];
let appliedVoucher = null;
let activePriceFilter = 'all';
let activeStockOnly = false;
let activeSort = 'default';
let selectedPayMethod = 'vietqr';
let currentEditingId = null;

const MY_ZALO_PHONE = "0984215380";
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyWOgLAeFKpOtM5M63mmB1dSFOiWVHqEXY6p9tSn4SK_FHoWNZR556y5Q7jLKy6Yw/exec";
const BANK_ACCOUNT_NUM = "0984215380";
const BANK_ID = "MB";
const ACCOUNT_NAME = "NGUYEN DUC THUAN";

// Currency Formatter
const formatCurrency = (amount) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

// Category Icons Map
const categoryIcons = {
    "Bàn Phím Cơ": "fa-keyboard",
    "Chuột Gaming": "fa-mouse",
    "Ghế Gaming": "fa-chair",
    "Laptop Gaming": "fa-laptop",
    "Linh Kiện": "fa-microchip",
    "Màn Hình": "fa-desktop",
    "Máy Chơi Game": "fa-gamepad",
    "PC Gaming": "fa-computer",
    "Tai Nghe": "fa-headphones",
    "Thiết Bị Mạng": "fa-wifi"
};

// Safe Product Image Resolver (Prioritize valid local asset, fallback to remote URL or banner)
const BROKEN_LOCAL_IDS = new Set(['1003', '2003', '4001', '5001', '6003', '9002']);
const PNG_LOCAL_IDS = new Set(['4004']);
const ENABLE_SHEET_GET = false; // Bật true khi Apps Script đã có hàm doGet trả JSON sản phẩm

function getProductImage(p) {
    if (!p) return 'assets/images/banners/hero-pc.jpg';
    const idStr = String(p.id);
    if (PNG_LOCAL_IDS.has(idStr)) return `assets/images/products/${idStr}.png`;
    if (p.img && p.img.startsWith('http') && BROKEN_LOCAL_IDS.has(idStr)) {
        return p.img;
    }
    if (p.img && p.img.startsWith('assets/')) return p.img;
    if (BROKEN_LOCAL_IDS.has(idStr)) {
        return p.img || 'assets/images/banners/hero-pc.jpg';
    }
    return `assets/images/products/${idStr}.jpg`;
}

// ==========================================================================
// 1. DATA SYNCHRONIZATION (Firebase Realtime Database + Google Sheet Hook)
// ==========================================================================
const productsRef = ref(db, 'products');

async function syncFromGoogleSheet() {
    if (!ENABLE_SHEET_GET) return;
    try {
        const res = await fetch(`${APPS_SCRIPT_URL}?action=getProducts`, { method: 'GET' });
        const text = await res.text();
        if (!text.trim().startsWith('[') && !text.trim().startsWith('{')) return;
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.products) ? parsed.products : null);
        if (list && list.length > 0) {
            products = list;
            localStorage.setItem('tboy_cached_products', JSON.stringify(products));
            initApp();
        }
    } catch (e) {
        // Apps Script chưa bật doGet hoặc offline -> dùng Firebase Realtime DB
    }
}

onValue(productsRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
        products = Object.values(data);
        localStorage.setItem('tboy_cached_products', JSON.stringify(products));
        initApp();
    } else {
        fallbackToCache();
    }
    syncFromGoogleSheet();
}, (error) => {
    console.warn("Lỗi kết nối Firebase Realtime Database:", error);
    fallbackToCache();
    syncFromGoogleSheet();
});

function fallbackToCache() {
    const cached = localStorage.getItem('tboy_cached_products');
    if (cached) {
        products = JSON.parse(cached);
        initApp();
    } else {
        const dynamicSections = document.getElementById('dynamic-sections');
        if (dynamicSections) {
            dynamicSections.innerHTML = '<p style="text-align:center; padding: 40px; color:#aaa;">Đang kết nối lại với máy chủ TBOYTECH...</p>';
        }
    }
}

function initApp() {
    renderCategoryPills();
    renderFlashSale();
    renderProducts();
    updateCartUI();
    updateWishlistUI();
    startFlashSaleCountdown();
}

// ==========================================================================
// 2. RENDER HOMEPAGE, CATEGORIES & PRODUCTS
// ==========================================================================
function renderCategoryPills() {
    const pillsContainer = document.getElementById('categoryPills');
    const mobileCatList = document.getElementById('mobileCategoriesList');
    const dropdown = document.getElementById('allCatsDropdown');
    if (!pillsContainer) return;

    pillsContainer.innerHTML = '';
    if (mobileCatList) mobileCatList.innerHTML = '';
    if (dropdown) dropdown.innerHTML = '';

    const types = [...new Set(products.map(p => p.type))].filter(Boolean);
    const sortedTypes = [...types].sort((a, b) => {
        return products.filter(p => p.type === b).length - products.filter(p => p.type === a).length;
    });

    // "All" Pill
    const allPill = document.createElement('a');
    allPill.href = 'javascript:void(0)';
    allPill.className = 'cat-pill active';
    allPill.innerHTML = `<i class="fas fa-th-large"></i> Tất Cả (${products.length})`;
    allPill.onclick = () => window.filterByCategory('all');
    pillsContainer.appendChild(allPill);

    // Thanh ngang chỉ hiện tối đa 5 danh mục nổi bật để không bị tràn/cắt chữ
    sortedTypes.slice(0, 5).forEach(type => {
        const iconClass = categoryIcons[type] || 'fa-tag';
        const count = products.filter(p => p.type === type).length;
        const safeId = createSafeId(type);

        const pill = document.createElement('a');
        pill.href = `#sec-${safeId}`;
        pill.className = 'cat-pill';
        pill.innerHTML = `<i class="fas ${iconClass}"></i> ${type} (${count})`;
        pill.onclick = (e) => {
            e.preventDefault();
            window.scrollToSection(`sec-${safeId}`);
        };
        pillsContainer.appendChild(pill);
    });

    // Đổ đầy đủ toàn bộ danh mục vào Mega Dropdown ("TẤT CẢ DANH MỤC") và Mobile Drawer
    if (dropdown) {
        const allItem = document.createElement('button');
        allItem.className = 'all-cats-item';
        allItem.innerHTML = `<i class="fas fa-th-large"></i><span>Tất cả sản phẩm</span><b>${products.length}</b>`;
        allItem.onclick = () => {
            window.filterByCategory('all');
            dropdown.classList.remove('open');
        };
        dropdown.appendChild(allItem);
    }

    sortedTypes.forEach(type => {
        const iconClass = categoryIcons[type] || 'fa-tag';
        const count = products.filter(p => p.type === type).length;
        const safeId = createSafeId(type);

        if (dropdown) {
            const item = document.createElement('button');
            item.className = 'all-cats-item';
            item.innerHTML = `<i class="fas ${iconClass}"></i><span>${type}</span><b>${count}</b>`;
            item.onclick = () => {
                dropdown.classList.remove('open');
                window.scrollToSection(`sec-${safeId}`);
            };
            dropdown.appendChild(item);
        }

        if (mobileCatList) {
            const mLink = document.createElement('a');
            mLink.href = `#sec-${safeId}`;
            mLink.className = 'drawer-link';
            mLink.innerHTML = `<i class="fas ${iconClass}"></i> ${type} <span style="margin-left:auto; font-size:0.75rem; color:#666;">${count}</span>`;
            mLink.onclick = () => {
                window.toggleMenu();
                window.scrollToSection(`sec-${safeId}`);
            };
            mobileCatList.appendChild(mLink);
        }
    });
}

function renderFlashSale() {
    const row = document.getElementById('flashSaleRow');
    if (!row) return;

    // Pick top highlighted products for flash sale
    const flashSaleProducts = products.filter(p => p.note || p.price >= 50000000 || p.id === 1001 || p.id === 2001).slice(0, 6);
    row.innerHTML = flashSaleProducts.map(p => createProductCardHTML(p, true)).join('');
}

function renderProducts() {
    const container = document.getElementById('dynamic-sections');
    if (!container) return;

    let filtered = [...products];

    // Filter by Price
    if (activePriceFilter === 'under-5m') {
        filtered = filtered.filter(p => p.price < 5000000);
    } else if (activePriceFilter === '5m-20m') {
        filtered = filtered.filter(p => p.price >= 5000000 && p.price <= 20000000);
    } else if (activePriceFilter === '20m-50m') {
        filtered = filtered.filter(p => p.price > 20000000 && p.price <= 50000000);
    } else if (activePriceFilter === 'over-50m') {
        filtered = filtered.filter(p => p.price > 50000000);
    }

    // Filter by Stock
    if (activeStockOnly) {
        filtered = filtered.filter(p => (Number(p.quantity) || 0) > 0);
    }

    // Sort
    if (activeSort === 'price-asc') {
        filtered.sort((a, b) => a.price - b.price);
    } else if (activeSort === 'price-desc') {
        filtered.sort((a, b) => b.price - a.price);
    } else if (activeSort === 'name-asc') {
        filtered.sort((a, b) => a.name.localeCompare(b.name));
    }

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="loading-state-box">
                <i class="fas fa-box-open" style="font-size: 3rem; color: #64748b;"></i>
                <p>Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.</p>
                <button class="btn-primary-glow" onclick="window.resetFilters()">Xóa Bộ Lọc</button>
            </div>
        `;
        return;
    }

    const types = [...new Set(filtered.map(p => p.type))].filter(Boolean);
    let html = '';

    types.forEach(type => {
        const typeProds = filtered.filter(p => p.type === type);
        const iconClass = categoryIcons[type] || 'fa-tag';
        const safeId = createSafeId(type);

        html += `
            <section class="category-section-block" id="sec-${safeId}">
                <div class="container">
                    <div class="category-section-header">
                        <div class="cat-title-wrap">
                            <i class="fas ${iconClass} cat-title-icon"></i>
                            <h2 class="section-title">${type.toUpperCase()}</h2>
                            <span style="font-size: 0.85rem; color: #64748b; font-weight:600;">(${typeProds.length} sản phẩm)</span>
                        </div>
                        <button class="btn-view-cat-all" onclick="window.scrollToSection('sec-${safeId}')">
                            <span>Khám phá</span>
                            <i class="fas fa-chevron-right"></i>
                        </button>
                    </div>
                    <div class="products-grid">
                        ${typeProds.map(p => createProductCardHTML(p)).join('')}
                    </div>
                </div>
            </section>
        `;
    });

    container.innerHTML = html;
}

function createProductCardHTML(p, isFlashSale = false) {
    const qty = Number(p.quantity) || 0;
    const isOut = qty <= 0;
    const isWishlisted = wishlist.includes(String(p.id));
    const imgSrc = getProductImage(p);

    // Badges
    let badgeHtml = '';
    if (p.price >= 100000000) {
        badgeHtml = '<span class="card-badge-tag badge-vip"><i class="fas fa-crown"></i> VIP EDITION</span>';
    } else if (p.note) {
        badgeHtml = `<span class="card-badge-tag badge-hot">${p.note}</span>`;
    } else if (p.price >= 40000000) {
        badgeHtml = '<span class="card-badge-tag badge-new">BEST DEAL</span>';
    }

    // Specs Pills
    const specsArray = Array.isArray(p.specs) ? p.specs : [];
    const specsHtml = specsArray.slice(0, 3).map(s => `<span class="spec-pill">${s}</span>`).join('');

    return `
        <div class="product-card ${isFlashSale ? 'flash-card' : ''}" data-id="${p.id}">
            ${badgeHtml}
            
            <div class="card-quick-actions">
                <button class="quick-action-btn ${isWishlisted ? 'active' : ''}" onclick="window.toggleWishlist('${p.id}', event)" title="Yêu thích">
                    <i class="${isWishlisted ? 'fas' : 'far'} fa-heart"></i>
                </button>
                <button class="quick-action-btn" onclick="window.openProductModal('${p.id}', event)" title="Xem nhanh">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="quick-action-btn" onclick="window.addToCompare('${p.id}', event)" title="So sánh">
                    <i class="fas fa-code-compare"></i>
                </button>
            </div>

            <div class="card-media-wrapper" onclick="window.openProductModal('${p.id}')">
                <img src="${imgSrc}" alt="${p.name}" loading="lazy" onerror="this.src='${p.img || 'assets/images/banners/hero-pc.jpg'}'">
            </div>

            <div class="card-category-name">${p.type}</div>
            <h3 class="card-product-title" onclick="window.openProductModal('${p.id}')">${p.name}</h3>
            
            <div class="card-specs-cloud">${specsHtml}</div>

            <div class="card-bottom-row">
                <div class="card-price-wrap">
                    <span class="card-price-current">${formatCurrency(p.price)}</span>
                    <span class="card-stock-hint ${isOut ? 'out' : ''}">
                        <i class="fas ${isOut ? 'fa-circle-xmark' : 'fa-circle-check'}"></i>
                        ${isOut ? 'Tạm hết hàng' : `Còn ${qty} máy`}
                    </span>
                </div>
                
                <button class="btn-card-add ${isOut ? 'disabled' : ''}" 
                    onclick="${isOut ? '' : `window.addToCart('${p.id}', event)`}" 
                    title="${isOut ? 'Hết hàng' : 'Thêm vào giỏ'}">
                    <i class="fas ${isOut ? 'fa-ban' : 'fa-cart-plus'}"></i>
                </button>
            </div>
        </div>
    `;
}

// Helper: safe string id
function createSafeId(str) {
    if (!str) return 'category';
    return str.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-');
}

// ==========================================================================
// 3. CART SYSTEM & DRAWERS
// ==========================================================================
window.toggleCart = () => {
    document.body.classList.toggle('cart-active');
};

window.addToCart = (id, event) => {
    if (event) event.stopPropagation();
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;

    const qtyInStock = Number(p.quantity) || 0;
    const existing = cart.find(x => String(x.id) === String(id));
    const currentQtyInCart = existing ? existing.qty : 0;

    if (currentQtyInCart >= qtyInStock) {
        window.showToast("Kho không đủ số lượng cho sản phẩm này!", "warning");
        return;
    }

    if (existing) {
        existing.qty++;
    } else {
        cart.push({ ...p, qty: 1 });
    }

    saveCart();
    window.showToast(`Đã thêm "${p.name}" vào giỏ hàng!`);
    
    // Haptic vibration on mobile
    if (navigator.vibrate) navigator.vibrate(40);
};

window.changeCartQty = (id, delta) => {
    const item = cart.find(x => String(x.id) === String(id));
    if (!item) return;

    const p = products.find(x => String(x.id) === String(id));
    const maxQty = p ? Number(p.quantity) : 999;

    item.qty += delta;
    if (item.qty > maxQty) {
        item.qty = maxQty;
        window.showToast("Đã đạt số lượng tối đa trong kho!");
    }

    if (item.qty <= 0) {
        cart = cart.filter(x => String(x.id) !== String(id));
    }

    saveCart();
};

window.removeFromCart = (id) => {
    cart = cart.filter(x => String(x.id) !== String(id));
    saveCart();
    window.showToast("Đã xóa sản phẩm khỏi giỏ hàng");
};

function saveCart() {
    localStorage.setItem('tboy_cart', JSON.stringify(cart));
    updateCartUI();
}

function updateCartUI() {
    let subtotal = 0;
    let count = 0;

    // Validate quantities against real inventory
    cart = cart.filter(item => {
        const p = products.find(x => String(x.id) === String(item.id));
        if (!p) return true;
        const max = Number(p.quantity) || 0;
        if (item.qty > max) item.qty = max;
        return item.qty > 0;
    });

    const listContainer = document.getElementById('cartDrawerList');
    if (!listContainer) return;

    if (cart.length === 0) {
        listContainer.innerHTML = `
            <div style="text-align: center; padding: 40px 0; color: #64748b;">
                <i class="fas fa-bag-shopping" style="font-size: 3rem; margin-bottom: 12px; opacity: 0.4;"></i>
                <p>Giỏ hàng của bạn đang trống</p>
                <button class="btn-primary-glow" style="margin-top: 16px; font-size: 0.85rem; padding: 8px 18px;" onclick="window.toggleCart()">Khám Phá Sản Phẩm</button>
            </div>
        `;
    } else {
        listContainer.innerHTML = cart.map(item => {
            const itemTotal = item.price * item.qty;
            subtotal += itemTotal;
            count += item.qty;
            const imgSrc = getProductImage(item);

            return `
                <div class="cart-item-card">
                    <div class="cart-item-thumb">
                        <img src="${imgSrc}" alt="${item.name}" onerror="this.src='${item.img || ''}'">
                    </div>
                    <div class="cart-item-details">
                        <div class="cart-item-title">${item.name}</div>
                        <div class="cart-item-price">${formatCurrency(item.price)}</div>
                        <div class="cart-item-controls">
                            <div class="qty-control-group">
                                <button class="qty-btn" onclick="window.changeCartQty('${item.id}', -1)">-</button>
                                <span class="qty-num">${item.qty}</span>
                                <button class="qty-btn" onclick="window.changeCartQty('${item.id}', 1)">+</button>
                            </div>
                            <button class="btn-remove-item" onclick="window.removeFromCart('${item.id}')" title="Xóa">
                                <i class="fas fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Voucher Calculation
    let discountAmount = 0;
    if (appliedVoucher) {
        if (appliedVoucher.type === 'percent') {
            discountAmount = Math.min((subtotal * appliedVoucher.val) / 100, appliedVoucher.max || 1000000);
        } else if (appliedVoucher.type === 'fixed') {
            discountAmount = appliedVoucher.val;
        }
    }

    const finalTotal = Math.max(0, subtotal - discountAmount);

    // Update Header Badges
    const badgeCart = document.getElementById('cartCount');
    const badgeDrawer = document.getElementById('cartDrawerCount');
    const badgeBottom = document.getElementById('mobileBottomCartCount');
    const headerTotal = document.getElementById('headerCartTotal');
    const cartSubtotalEl = document.getElementById('cartSubtotal');
    const cartDiscountEl = document.getElementById('cartDiscount');
    const cartDiscountRow = document.getElementById('cartDiscountRow');
    const cartFinalTotalEl = document.getElementById('cartFinalTotal');
    const checkoutSubmitTotalEl = document.getElementById('checkoutSubmitTotal');

    if (badgeCart) badgeCart.innerText = count;
    if (badgeDrawer) badgeDrawer.innerText = count;
    if (badgeBottom) badgeBottom.innerText = count;
    if (headerTotal) headerTotal.innerText = formatCurrency(subtotal);
    if (cartSubtotalEl) cartSubtotalEl.innerText = formatCurrency(subtotal);
    if (cartFinalTotalEl) cartFinalTotalEl.innerText = formatCurrency(finalTotal);
    if (checkoutSubmitTotalEl) checkoutSubmitTotalEl.innerText = formatCurrency(finalTotal);

    if (cartDiscountRow) {
        if (discountAmount > 0) {
            cartDiscountRow.style.display = 'flex';
            cartDiscountEl.innerText = `-${formatCurrency(discountAmount)}`;
        } else {
            cartDiscountRow.style.display = 'none';
        }
    }

    // Free Shipping Progress (Threshold: 2,000,000 VND)
    const fsThreshold = 2000000;
    const fsFill = document.getElementById('fsProgressFill');
    const fsText = document.getElementById('fsProgressText');
    if (fsFill && fsText) {
        const percent = Math.min(100, Math.round((subtotal / fsThreshold) * 100));
        fsFill.style.width = `${percent}%`;
        if (subtotal >= fsThreshold) {
            fsText.innerHTML = '<span class="text-green"><i class="fas fa-check-circle"></i> Chúc mừng! Đơn hàng của bạn được <b>FREESHIP TOÀN QUỐC</b></span>';
        } else {
            const remaining = fsThreshold - subtotal;
            fsText.innerHTML = `Mua thêm <b>${formatCurrency(remaining)}</b> để nhận <b>FREESHIP</b>!`;
        }
    }
}

// Voucher codes
window.applyVoucher = () => {
    const input = document.getElementById('voucherInput');
    const notice = document.getElementById('voucherNotice');
    if (!input || !notice) return;

    const code = input.value.trim().toUpperCase();
    if (!code) {
        notice.innerHTML = '<span class="text-red">Vui lòng nhập mã ưu đãi!</span>';
        return;
    }

    const vouchers = {
        'TBOY2026': { type: 'percent', val: 10, max: 1000000, desc: 'Giảm 10% (tối đa 1.000.000₫)' },
        'FREESHIP': { type: 'fixed', val: 100000, desc: 'Miễn phí vận chuyển 100.000₫' },
        'GAMING500K': { type: 'fixed', val: 500000, desc: 'Giảm ngay 500.000₫ cho đơn từ 10 triệu' },
        'VIP': { type: 'percent', val: 5, max: 2000000, desc: 'Ưu đãi VIP giảm 5%' }
    };

    if (vouchers[code]) {
        appliedVoucher = vouchers[code];
        notice.innerHTML = `<span class="text-green"><i class="fas fa-check"></i> Đã áp dụng: ${vouchers[code].desc}</span>`;
        updateCartUI();
        window.showToast("Áp dụng mã giảm giá thành công!");
    } else {
        notice.innerHTML = '<span class="text-red">Mã giảm giá không hợp lệ hoặc đã hết lượt!</span>';
    }
};

// ==========================================================================
// 4. PRODUCT DETAILS MODAL (Quick View)
// ==========================================================================
window.openProductModal = (id, event) => {
    if (event) event.stopPropagation();
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;

    const modalBody = document.getElementById('productModalBody');
    const backdrop = document.getElementById('productModalBackdrop');
    if (!modalBody || !backdrop) return;

    const qty = Number(p.quantity) || 0;
    const isOut = qty <= 0;
    const imgSrc = getProductImage(p);

    const specsArray = Array.isArray(p.specs) ? p.specs : [];
    const specsHtml = specsArray.map(s => {
        let label = 'Thông số';
        let val = s;
        if (s.includes(':')) {
            const parts = s.split(':');
            label = parts[0].trim();
            val = parts.slice(1).join(':').trim();
        }
        return `
            <div class="spec-entry">
                <i class="fas fa-check-circle"></i>
                <div>
                    <span style="font-size:0.75rem; color:#94a3b8; display:block;">${label}</span>
                    <strong style="font-size:0.85rem; color:#fff;">${val}</strong>
                </div>
            </div>
        `;
    }).join('');

    modalBody.innerHTML = `
        <div class="modal-gallery-side">
            <div class="modal-main-img-box">
                <img src="${imgSrc}" alt="${p.name}" onerror="this.src='${p.img || ''}'">
            </div>
            <div style="display:flex; gap:10px;">
                <div class="spec-entry" style="flex:1;">
                    <i class="fas fa-shield-alt text-cyan"></i>
                    <div>
                        <span style="font-size:0.72rem; color:#94a3b8;">Bảo hành</span>
                        <strong style="font-size:0.8rem; color:#fff;">36 Tháng chính hãng</strong>
                    </div>
                </div>
                <div class="spec-entry" style="flex:1;">
                    <i class="fas fa-truck-fast text-green"></i>
                    <div>
                        <span style="font-size:0.72rem; color:#94a3b8;">Vận chuyển</span>
                        <strong style="font-size:0.8rem; color:#fff;">Giao 2h Hà Nội</strong>
                    </div>
                </div>
            </div>
        </div>

        <div class="modal-details-side">
            <span class="sub-badge">${p.type}</span>
            <h2 class="modal-title">${p.name}</h2>
            
            <div class="modal-rating-row">
                <div style="color:var(--accent-gold);"><i class="fas fa-star"></i><i class="fas fa-star"></i><i class="fas fa-star"></i><i class="fas fa-star"></i><i class="fas fa-star"></i></div>
                <span>(5.0 / 5.0 từ 128 đánh giá)</span>
                <span class="divider-dot">•</span>
                <span class="${isOut ? 'text-red' : 'text-green'}">
                    <i class="fas ${isOut ? 'fa-xmark' : 'fa-check'}"></i> ${isOut ? 'Tạm hết hàng' : `Còn lại: ${qty} sản phẩm`}
                </span>
            </div>

            <div class="modal-price-box">
                <span class="modal-price">${formatCurrency(p.price)}</span>
                <span style="font-size:0.8rem; color:#94a3b8;">Đã bao gồm VAT 10%</span>
            </div>

            <div class="modal-desc-quote">${p.detailedDesc || p.desc || 'Sản phẩm công nghệ cao cấp phân phối chính hãng bởi TBOYTECH.'}</div>

            <div style="font-size: 0.85rem; font-weight:700; color:#fff; margin-bottom:8px;">CẤU HÌNH KỸ THUẬT CHI TIẾT:</div>
            <div class="modal-specs-table">${specsHtml}</div>

            <div class="modal-action-row">
                <button class="btn-primary-glow" style="flex: 1; justify-content: center;" 
                    onclick="${isOut ? '' : `window.addToCart('${p.id}'); window.closeProductModalDirect();`}"
                    ${isOut ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
                    <i class="fas fa-cart-plus"></i> ${isOut ? 'HẾT HÀNG' : 'THÊM VÀO GIỎ'}
                </button>
                <button class="btn-secondary-glass" onclick="window.fastBuyNow('${p.id}')">
                    <i class="fas fa-bolt text-amber"></i> MUA NGAY
                </button>
            </div>
        </div>
    `;

    backdrop.classList.add('active');
};

window.closeProductModal = (event) => {
    if (event.target === document.getElementById('productModalBackdrop')) {
        window.closeProductModalDirect();
    }
};

window.closeProductModalDirect = () => {
    const backdrop = document.getElementById('productModalBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

window.fastBuyNow = (id) => {
    window.closeProductModalDirect();
    window.addToCart(id);
    window.openCheckoutModal();
};

// ==========================================================================
// 5. WISHLIST & COMPARE SYSTEM
// ==========================================================================
window.toggleWishlist = (id, event) => {
    if (event) event.stopPropagation();
    const strId = String(id);
    if (wishlist.includes(strId)) {
        wishlist = wishlist.filter(x => x !== strId);
        window.showToast("Đã xóa khỏi danh sách yêu thích");
    } else {
        wishlist.push(strId);
        window.showToast("Đã thêm vào danh sách yêu thích! ❤️");
    }
    localStorage.setItem('tboy_wishlist', JSON.stringify(wishlist));
    updateWishlistUI();
    renderProducts();
};

function updateWishlistUI() {
    const badge = document.getElementById('wishlistCount');
    const drawerBadge = document.getElementById('wishlistDrawerCount');
    if (badge) badge.innerText = wishlist.length;
    if (drawerBadge) drawerBadge.innerText = wishlist.length;

    const list = document.getElementById('wishlistDrawerList');
    if (!list) return;

    const wishProds = products.filter(p => wishlist.includes(String(p.id)));
    if (wishProds.length === 0) {
        list.innerHTML = `
            <div style="text-align: center; padding: 40px 0; color: #64748b;">
                <i class="far fa-heart" style="font-size: 3rem; margin-bottom: 12px; opacity: 0.4;"></i>
                <p>Chưa có sản phẩm yêu thích nào</p>
            </div>
        `;
    } else {
        list.innerHTML = wishProds.map(p => `
            <div class="cart-item-card">
                <div class="cart-item-thumb">
                    <img src="${getProductImage(p)}" alt="${p.name}">
                </div>
                <div class="cart-item-details">
                    <div class="cart-item-title">${p.name}</div>
                    <div class="cart-item-price">${formatCurrency(p.price)}</div>
                    <div style="display:flex; gap:10px; margin-top:8px;">
                        <button class="btn-primary-glow" style="padding:4px 12px; font-size:0.75rem;" onclick="window.addToCart('${p.id}')">
                            <i class="fas fa-cart-plus"></i> Thêm vào giỏ
                        </button>
                        <button class="btn-remove-item" onclick="window.toggleWishlist('${p.id}')"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>
        `).join('');
    }
}

window.openWishlistDrawer = () => {
    const overlay = document.getElementById('wishlistOverlay');
    const drawer = document.getElementById('wishlistDrawer');
    if (overlay && drawer) {
        overlay.style.opacity = '1';
        overlay.style.visibility = 'visible';
        drawer.style.transform = 'translateX(0)';
    }
};

window.closeWishlistDrawer = () => {
    const overlay = document.getElementById('wishlistOverlay');
    const drawer = document.getElementById('wishlistDrawer');
    if (overlay && drawer) {
        overlay.style.opacity = '0';
        overlay.style.visibility = 'hidden';
        drawer.style.transform = 'translateX(100%)';
    }
};

// Compare 2 Products
window.addToCompare = (id, event) => {
    if (event) event.stopPropagation();
    const strId = String(id);
    if (!compareList.includes(strId)) {
        if (compareList.length >= 2) compareList.shift();
        compareList.push(strId);
    }
    if (compareList.length === 2) {
        window.openCompareModal();
    } else {
        window.showToast("Chọn thêm 1 sản phẩm nữa để so sánh đối đầu!");
    }
};

window.openCompareModal = () => {
    if (compareList.length < 2) return;
    const p1 = products.find(x => String(x.id) === compareList[0]);
    const p2 = products.find(x => String(x.id) === compareList[1]);
    if (!p1 || !p2) return;

    const body = document.getElementById('compareModalBody');
    const backdrop = document.getElementById('compareModalBackdrop');
    if (!body || !backdrop) return;

    body.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; text-align: center;">
            <div style="background: rgba(255,255,255,0.03); padding: 20px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);">
                <img src="${getProductImage(p1)}" style="height: 140px; margin: 0 auto 10px auto; object-fit: contain;">
                <h3 style="font-size: 1.1rem; color: #fff; margin-bottom: 6px;">${p1.name}</h3>
                <div style="font-size: 1.2rem; color: var(--primary); font-weight: 800; margin-bottom: 14px;">${formatCurrency(p1.price)}</div>
                <div style="text-align: left; font-size: 0.85rem; color: #94a3b8; display:flex; flex-direction:column; gap:6px;">
                    ${(p1.specs || []).map(s => `<div>• ${s}</div>`).join('')}
                </div>
                <button class="btn-primary-glow" style="margin-top: 16px; width:100%; justify-content:center;" onclick="window.addToCart('${p1.id}')">Mua Sản Phẩm Này</button>
            </div>

            <div style="background: rgba(255,255,255,0.03); padding: 20px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);">
                <img src="${getProductImage(p2)}" style="height: 140px; margin: 0 auto 10px auto; object-fit: contain;">
                <h3 style="font-size: 1.1rem; color: #fff; margin-bottom: 6px;">${p2.name}</h3>
                <div style="font-size: 1.2rem; color: var(--primary); font-weight: 800; margin-bottom: 14px;">${formatCurrency(p2.price)}</div>
                <div style="text-align: left; font-size: 0.85rem; color: #94a3b8; display:flex; flex-direction:column; gap:6px;">
                    ${(p2.specs || []).map(s => `<div>• ${s}</div>`).join('')}
                </div>
                <button class="btn-primary-glow" style="margin-top: 16px; width:100%; justify-content:center;" onclick="window.addToCart('${p2.id}')">Mua Sản Phẩm Này</button>
            </div>
        </div>
    `;

    backdrop.classList.add('active');
};

window.closeCompareModalDirect = () => {
    const backdrop = document.getElementById('compareModalBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

window.closeCompareModal = (e) => {
    if (e.target === document.getElementById('compareModalBackdrop')) {
        window.closeCompareModalDirect();
    }
};

// ==========================================================================
// 6. CHECKOUT & VIETQR PAYMENT ENGINE
// ==========================================================================
window.openCheckoutModal = () => {
    if (cart.length === 0) {
        window.showToast("Giỏ hàng đang trống!");
        return;
    }
    window.toggleCart(); // Close drawer
    
    // Render review inside checkout modal
    const reviewBox = document.getElementById('checkoutOrderReview');
    if (reviewBox) {
        let sub = 0;
        const itemsText = cart.map(i => {
            sub += i.price * i.qty;
            return `<div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                <span>${i.name} (x${i.qty})</span>
                <span class="font-bold">${formatCurrency(i.price * i.qty)}</span>
            </div>`;
        }).join('');
        reviewBox.innerHTML = `
            <div style="font-weight:700; color:#fff; margin-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:4px;">Tóm tắt đơn hàng (${cart.length} món):</div>
            ${itemsText}
        `;
    }

    const backdrop = document.getElementById('checkoutModalBackdrop');
    if (backdrop) backdrop.classList.add('active');
};

window.closeCheckoutModal = () => {
    const backdrop = document.getElementById('checkoutModalBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

window.selectPaymentMethod = (method, element) => {
    selectedPayMethod = method;
    document.querySelectorAll('.payment-method-card').forEach(el => el.classList.remove('active'));
    if (element) element.classList.add('active');
};

window.processSubmitOrder = async () => {
    const name = document.getElementById('cusName')?.value.trim();
    const phone = document.getElementById('cusPhone')?.value.trim();
    const address = document.getElementById('cusAddress')?.value.trim();
    const note = document.getElementById('cusNote')?.value.trim() || '';
    const email = document.getElementById('cusEmail')?.value.trim() || '';

    if (!name || !phone || !address) {
        window.showToast("Vui lòng điền Họ tên, Số điện thoại và Địa chỉ nhận hàng!", "warning");
        return;
    }

    if (phone.length < 10) {
        window.showToast("Số điện thoại không hợp lệ!", "warning");
        return;
    }

    const btn = document.getElementById('btnSubmitOrder');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý đơn hàng...';
        btn.style.pointerEvents = 'none';
        btn.style.opacity = '0.7';
    }

    // Calculate total
    let subtotal = cart.reduce((acc, i) => acc + (i.price * i.qty), 0);
    let discount = 0;
    if (appliedVoucher) {
        if (appliedVoucher.type === 'percent') discount = Math.min((subtotal * appliedVoucher.val) / 100, appliedVoucher.max || 1000000);
        else if (appliedVoucher.type === 'fixed') discount = appliedVoucher.val;
    }
    const finalAmount = Math.max(0, subtotal - discount);
    const orderCode = `TB${Date.now().toString().slice(-6)}`;

    const userEmail = (currentUser && currentUser.email) ? currentUser.email : email;
    const cartSnapshot = cart.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty }));
    const orderPayload = {
        orderId: orderCode,
        customerName: name,
        phone: phone,
        customerPhone: phone,
        customerAddress: address,
        customerEmail: userEmail,
        customerNote: note || (selectedPayMethod === 'vietqr' ? 'Thanh toán VietQR' : 'Thanh toán COD'),
        orderType: "direct",
        paymentMethod: selectedPayMethod,
        cart: cartSnapshot,
        items: cartSnapshot,
        subtotal: subtotal,
        discount: discount,
        total: finalAmount,
        createdAt: new Date().toISOString()
    };

    try {
        // Send to Apps Script Webhook (khớp doPost: data.cart, data.phone, data.orderType)
        const resp = await fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            body: JSON.stringify(orderPayload),
            headers: { "Content-Type": "text/plain;charset=utf-8" }
        });
        try {
            const respData = await resp.json();
            if (respData && respData.error) {
                window.showToast(respData.error, "warning");
                return;
            }
        } catch (_) {
            // Bỏ qua nếu response không phải JSON (CORS opaque)
        }

        // Save order to history
        orderHistory.unshift(orderPayload);
        localStorage.setItem('tboy_orders', JSON.stringify(orderHistory));

        // Clear cart
        cart = [];
        saveCart();
        window.closeCheckoutModal();

        if (selectedPayMethod === 'vietqr') {
            window.openVietQRModal(orderCode, finalAmount);
        } else {
            window.openSuccessModal(orderCode);
        }

    } catch (e) {
        console.warn("Lỗi gửi webhook, lưu fallback nội bộ:", e);
        orderHistory.unshift(orderPayload);
        localStorage.setItem('tboy_orders', JSON.stringify(orderHistory));
        cart = [];
        saveCart();
        window.closeCheckoutModal();

        if (selectedPayMethod === 'vietqr') {
            window.openVietQRModal(orderCode, finalAmount);
        } else {
            window.openSuccessModal(orderCode);
        }
    } finally {
        if (btn) {
            btn.innerHTML = origHtml;
            btn.style.pointerEvents = 'auto';
            btn.style.opacity = '1';
        }
    }
};

window.openVietQRModal = (orderCode, amount) => {
    const qrImg = document.getElementById('vietqrImage');
    const qrCodeEl = document.getElementById('qrTransferCode');
    const qrAmountEl = document.getElementById('qrTransferAmount');
    const backdrop = document.getElementById('vietqrModalBackdrop');

    const addInfo = encodeURIComponent(`TBOY ${orderCode}`);
    const qrUrl = `https://img.vietqr.io/image/${BANK_ID}-${BANK_ACCOUNT_NUM}-compact2.png?amount=${amount}&addInfo=${addInfo}&accountName=${encodeURIComponent(ACCOUNT_NAME)}`;

    if (qrImg) qrImg.src = qrUrl;
    if (qrCodeEl) qrCodeEl.innerText = `TBOY ${orderCode}`;
    if (qrAmountEl) qrAmountEl.innerText = formatCurrency(amount);
    if (backdrop) backdrop.classList.add('active');
};

window.closeVietQRModal = () => {
    const backdrop = document.getElementById('vietqrModalBackdrop');
    if (backdrop) backdrop.classList.remove('active');
    window.openSuccessModal();
};

window.confirmPaidAction = () => {
    window.closeVietQRModal();
    window.showToast("Cảm ơn bạn! TBOYTECH sẽ kiểm tra tài khoản và chuyển hàng ngay!");
};

window.openSuccessModal = (orderId = '') => {
    const orderIdEl = document.getElementById('successOrderId');
    if (orderIdEl && orderId) orderIdEl.innerText = `#${orderId}`;
    const backdrop = document.getElementById('successModalBackdrop');
    if (backdrop) backdrop.classList.add('active');
};

window.closeSuccessModal = () => {
    const backdrop = document.getElementById('successModalBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

// Zalo Checkout
window.startCheckout = (type) => {
    if (type === 'zalo') {
        if (cart.length === 0) return window.showToast("Giỏ hàng đang trống!");
        let text = "🛒 ĐƠN HÀNG TBOYTECH:\n";
        let total = 0;
        cart.forEach(i => {
            text += `+ ${i.name} (x${i.qty}): ${formatCurrency(i.price * i.qty)}\n`;
            total += i.price * i.qty;
        });
        text += `----------------\nTỔNG TIỀN: ${formatCurrency(total)}\n(Nhờ TBOYTECH tư vấn giao hàng giúp tôi)`;
        
        navigator.clipboard.writeText(text).then(() => {
            window.showToast("Đã copy đơn hàng! Đang mở Zalo...");
            setTimeout(() => {
                window.open(`https://zalo.me/${MY_ZALO_PHONE}`, '_blank');
            }, 600);
        });
    }
};

// ==========================================================================
// 7. ORDER TRACKING ENGINE
// ==========================================================================
window.openOrderTracking = () => {
    const overlay = document.getElementById('ordersDrawerOverlay');
    const drawer = document.getElementById('ordersDrawer');
    if (overlay) overlay.classList.add('active');
    if (drawer) drawer.classList.add('active');

    if (currentUser && typeof window.lookupOrder === 'function') {
        window.lookupOrder(true);
    } else {
        const box = document.getElementById('trackingResultBox');
        if (box && !box.innerHTML.trim()) {
            box.innerHTML = `<div style="text-align:center; padding:24px 12px; color:#66645e; font-size:0.86rem;">
                <i class="fas fa-user-circle" style="font-size:2rem; color:#ff5500; margin-bottom:8px; display:block;"></i>
                <b>Đăng nhập Google</b> để tự động xem toàn bộ đơn hàng của bạn, hoặc nhập SĐT / Mã đơn ở trên.
            </div>`;
        }
        const input = document.getElementById('trackPhoneInput');
        if (input) setTimeout(() => input.focus(), 250);
    }
};

window.closeOrdersDrawer = () => {
    document.getElementById('ordersDrawerOverlay')?.classList.remove('active');
    document.getElementById('ordersDrawer')?.classList.remove('active');
};

window.selectTrackedOrder = (index) => {
    const orders = window._lastTrackedOrders || [];
    const o = orders[index];
    const detailPanel = document.getElementById('orderDetailPanel');
    if (!o || !detailPanel) return;

    document.querySelectorAll('.tracked-order-item').forEach((el, i) => {
        el.classList.toggle('selected', i === index);
    });

    const s = (o.status || '').toLowerCase();
    let activeCount = 1;
    let isCancelled = false;
    if (/giao thành công|hoàn tất|đã giao/.test(s)) activeCount = 4;
    else if (/đang giao|vận chuyển/.test(s)) activeCount = 3;
    else if (/kiểm tra|đóng gói|chờ xử lý/.test(s)) activeCount = 2;
    else if (/tiếp nhận|chờ zalo/.test(s)) activeCount = 1;
    else if (/hủy|hoàn trả|nhập lại/.test(s)) {
        activeCount = 0;
        isCancelled = true;
    }

    const stepLabels = [
        { title: 'Tiếp nhận đơn hàng', sub: 'TBOYTECH ghi nhận' },
        { title: 'Kiểm tra & Đóng gói', sub: 'Dán tem niêm phong QC' },
        { title: 'Đang giao hàng', sub: 'Hỏa tốc hoặc chuyển phát nhanh' },
        { title: 'Giao thành công', sub: 'Kích hoạt bảo hành điện tử' }
    ];

    const stepsHtml = stepLabels.map((st, idx) => {
        const cls = isCancelled && idx === 0 ? 'cancelled' : (idx < activeCount ? 'active' : '');
        return `<div class="t-step ${cls}"><span class="step-dot">${idx + 1}</span><div class="step-text"><b>${st.title}</b><small>${st.sub}</small></div></div>`;
    }).join('');

    const totalDisplay = typeof o.total === 'number' ? formatCurrency(o.total) : (o.total || '0₫');
    detailPanel.style.display = 'block';
    detailPanel.innerHTML = `
        <div class="od-header">
            <div>
                <small style="color:#66645e;">CHI TIẾT ĐƠN HÀNG</small>
                <h4 style="font-family:var(--font-mono);">#${o.orderId || 'TB-2026'}</h4>
            </div>
            <button class="od-back-btn" onclick="document.getElementById('orderDetailPanel').style.display='none'">
                <i class="fas fa-times"></i> Đóng chi tiết
            </button>
        </div>
        <div class="od-steps">${stepsHtml}</div>
        <div class="od-info">
            <div><span>Trạng thái:</span> <b style="color:${isCancelled ? '#dc2626' : (activeCount === 4 ? '#16a34a' : '#ff5500')};">${o.status || 'Tiếp nhận đơn hàng'}</b></div>
            ${o.time ? `<div><span>Thời gian đặt:</span> <b>${o.time}</b></div>` : ''}
            <div><span>Người nhận:</span> <b>${o.customerName || 'Khách hàng'}</b></div>
            ${o.customerAddress ? `<div><span>Địa chỉ:</span> <b>${o.customerAddress}</b></div>` : ''}
            <div><span>Tổng tiền:</span> <b style="color:#ff5500; font-family:var(--font-mono);">${totalDisplay}</b></div>
        </div>
        ${o.details ? `<div class="od-items"><b>Sản phẩm đã đặt:</b><div style="white-space:pre-line; margin-top:4px;">${o.details}</div></div>` : ''}
    `;
    detailPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

window.lookupOrder = async (isAuto = false) => {
    const input = document.getElementById('trackPhoneInput');
    const resultBox = document.getElementById('trackingResultBox');
    const detailPanel = document.getElementById('orderDetailPanel');
    if (!resultBox) return;
    if (detailPanel) detailPanel.style.display = 'none';

    const query = (input ? input.value.trim() : '');
    const email = (currentUser && currentUser.email) ? currentUser.email : '';

    if (!isAuto && !query && !email) {
        window.showToast("Vui lòng nhập SĐT / Mã đơn hoặc đăng nhập Google!", "warning");
        return;
    }
    if (!isAuto && query && query.length < 6 && !email) {
        window.showToast("Vui lòng nhập SĐT hoặc Mã đơn hợp lệ!", "warning");
        return;
    }
    if (isAuto && !email && !query) return;

    resultBox.innerHTML = `<div style="color:#66645e; font-size:0.88rem; padding:12px;"><i class="fas fa-spinner fa-spin"></i> Đang tải đơn hàng của bạn...</div>`;

    let remoteOrders = null;
    try {
        const params = new URLSearchParams({ action: 'trackOrder' });
        if (email) params.set('email', email);
        if (query) params.set('phone', query);
        const res = await fetch(`${APPS_SCRIPT_URL}?${params.toString()}`, { method: 'GET' });
        const text = await res.text();
        if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed.orders)) remoteOrders = parsed.orders;
            else if (Array.isArray(parsed)) remoteOrders = parsed;
        }
    } catch (_) {
        // Fallback sang localStorage
    }

    let matches = remoteOrders !== null
        ? remoteOrders
        : orderHistory.filter(o => {
            const matchEmail = email && o.customerEmail && o.customerEmail.toLowerCase() === email.toLowerCase();
            const matchQuery = query && (
                (o.customerPhone && o.customerPhone.includes(query)) ||
                (o.phone && o.phone.includes(query)) ||
                (o.orderId && o.orderId.toLowerCase().includes(query.toLowerCase()))
            );
            if (email) return query ? (matchEmail && matchQuery) : matchEmail;
            return matchQuery;
        });

    if (remoteOrders !== null && email && query) {
        const qLower = query.toLowerCase();
        matches = matches.filter(o =>
            (o.orderId && o.orderId.toLowerCase().includes(qLower)) ||
            (o.details && o.details.toLowerCase().includes(qLower)) ||
            (o.customerName && o.customerName.toLowerCase().includes(qLower))
        );
    }

    window._lastTrackedOrders = matches;

    if (matches.length === 0) {
        resultBox.innerHTML = `
            <div style="padding:16px; background:#faf9f5; border-radius:12px; border:1px solid rgba(24,24,22,0.1);">
                <div style="color:#dc2626; font-weight:700;"><i class="fas fa-circle-exclamation"></i> Chưa tìm thấy đơn hàng nào${query ? ` cho "<b>${query}</b>"` : ''}.</div>
                <div style="font-size:0.8rem; color:#66645e; margin-top:4px;">Nếu vừa đặt hàng, vui lòng liên hệ hotline <b>0984 215 380</b> để được hỗ trợ kiểm tra tức thì.</div>
            </div>
        `;
        return;
    }

    resultBox.innerHTML = `
        <div style="font-size:0.78rem; color:#66645e; margin-bottom:10px;">
            <b>${matches.length}</b> đơn hàng${email ? ` (${email})` : ''} — bấm vào từng đơn để xem chi tiết:
        </div>
    ` + matches.map((o, idx) => {
        const statusText = o.status || 'Tiếp nhận đơn hàng';
        const isDone = /giao thành công|hoàn tất|đã giao/i.test(statusText);
        const isCancel = /hủy|hoàn trả|nhập lại/i.test(statusText);
        const statusColor = isCancel ? '#dc2626' : (isDone ? '#16a34a' : '#ff5500');
        const totalDisplay = typeof o.total === 'number' ? formatCurrency(o.total) : (o.total || '0₫');
        return `
            <div class="tracked-order-item" onclick="window.selectTrackedOrder(${idx})">
                <div style="display:flex; justify-content:space-between; align-items:center; font-weight:800; color:#181816; gap:8px;">
                    <span>#${o.orderId || 'TB-2026'}</span>
                    <span style="color:#ff5500; font-family:var(--font-mono);">${totalDisplay}</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:0.78rem;">
                    <span style="color:#66645e;">${o.time || ''}</span>
                    <span style="color:${statusColor}; font-weight:700;">${statusText} <i class="fas fa-chevron-right" style="font-size:0.7rem;"></i></span>
                </div>
            </div>
        `;
    }).join('');
};

// ==========================================================================
// 8. LIVE SMART SEARCH & FILTERS
// ==========================================================================
window.handleSearchInput = (keyword) => {
    const dropdown = document.getElementById('searchDropdown');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (!dropdown) return;

    const kw = (keyword || '').toLowerCase().trim();
    if (clearBtn) clearBtn.style.display = kw.length > 0 ? 'block' : 'none';

    if (kw.length === 0) {
        dropdown.classList.remove('active');
        return;
    }

    const matches = products.filter(p => 
        p.name.toLowerCase().includes(kw) || 
        p.type.toLowerCase().includes(kw) ||
        (Array.isArray(p.specs) && p.specs.some(s => s.toLowerCase().includes(kw)))
    ).slice(0, 6);

    if (matches.length === 0) {
        dropdown.innerHTML = '<div style="padding: 16px; text-align: center; color: #64748b; font-size: 0.85rem;">Không tìm thấy kết quả nào phù hợp</div>';
    } else {
        dropdown.innerHTML = matches.map(p => `
            <div class="search-result-item" onclick="window.openProductModal('${p.id}'); window.clearSearch();">
                <img src="${getProductImage(p)}" alt="${p.name}">
                <div class="search-item-info">
                    <div class="search-item-title">${p.name}</div>
                    <div class="search-item-price">${formatCurrency(p.price)}</div>
                </div>
            </div>
        `).join('');
    }

    dropdown.classList.add('active');
};

window.clearSearch = () => {
    const input = document.getElementById('searchInput');
    const dropdown = document.getElementById('searchDropdown');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (input) input.value = '';
    if (dropdown) dropdown.classList.remove('active');
    if (clearBtn) clearBtn.style.display = 'none';
};

window.applyPriceFilter = (range, btn) => {
    activePriceFilter = range;
    document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderProducts();
};

window.applyStockFilter = (checked) => {
    activeStockOnly = checked;
    renderProducts();
};

window.applySorting = (sortType) => {
    activeSort = sortType;
    renderProducts();
};

window.resetFilters = () => {
    activePriceFilter = 'all';
    activeStockOnly = false;
    activeSort = 'default';
    const chk = document.getElementById('stockOnlyCheckbox');
    const sel = document.getElementById('sortSelect');
    if (chk) chk.checked = false;
    if (sel) sel.value = 'default';
    document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
    document.querySelector('.filter-chip[data-price="all"]')?.classList.add('active');
    renderProducts();
};

// ==========================================================================
// 9. ADMIN CONTROL CENTER (Dành cho chủ shop)
// ==========================================================================
window.openAdminAuthModal = () => {
    const backdrop = document.getElementById('adminAuthBackdrop');
    if (backdrop) {
        backdrop.classList.add('active');
        setTimeout(() => document.getElementById('adminPassInput')?.focus(), 200);
    }
};

window.closeAdminAuthModal = () => {
    const backdrop = document.getElementById('adminAuthBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

window.verifyAdminPass = () => {
    const input = document.getElementById('adminPassInput');
    const pass = input ? input.value.trim() : '';

    if (pass === 'tboy2026' || pass === '0984215380') {
        window.closeAdminAuthModal();
        if (input) input.value = '';
        window.openAdminDashboard();
        window.showToast("Đăng nhập quyền Quản trị viên thành công!");
    } else {
        window.showToast("Mã PIN hoặc mật khẩu không đúng!", "warning");
    }
};

// Shortcut: Ctrl + Shift + A to open Admin
document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        window.openAdminAuthModal();
    }
});

window.openAdminDashboard = () => {
    updateAdminKPIData();
    renderAdminProductsTable();
    renderAdminOrdersList();
    const backdrop = document.getElementById('adminDashboardBackdrop');
    if (backdrop) backdrop.classList.add('active');
};

window.closeAdminDashboard = () => {
    const backdrop = document.getElementById('adminDashboardBackdrop');
    if (backdrop) backdrop.classList.remove('active');
};

function updateAdminKPIData() {
    const totalCount = products.length;
    const inStock = products.filter(p => (Number(p.quantity) || 0) > 0).length;
    const outOfStock = totalCount - inStock;
    const totalVal = products.reduce((acc, p) => acc + (p.price * (Number(p.quantity) || 0)), 0);

    const kpiTotal = document.getElementById('kpiTotalProducts');
    const kpiIn = document.getElementById('kpiInStock');
    const kpiOut = document.getElementById('kpiOutOfStock');
    const kpiVal = document.getElementById('kpiTotalStockValue');

    if (kpiTotal) kpiTotal.innerText = totalCount;
    if (kpiIn) kpiIn.innerText = inStock;
    if (kpiOut) kpiOut.innerText = outOfStock;
    if (kpiVal) kpiVal.innerText = formatCurrency(totalVal);
}

function renderAdminProductsTable(filterText = '') {
    const tbody = document.getElementById('adminProductsTableBody');
    if (!tbody) return;

    let list = [...products];
    if (filterText) {
        const ft = filterText.toLowerCase();
        list = list.filter(p => p.name.toLowerCase().includes(ft) || p.type.toLowerCase().includes(ft));
    }

    tbody.innerHTML = list.map(p => {
        const qty = Number(p.quantity) || 0;
        return `
            <tr>
                <td><img src="${getProductImage(p)}" class="admin-prod-thumb" alt="${p.name}"></td>
                <td class="font-mono text-cyan">${p.id}</td>
                <td><b>${p.name}</b></td>
                <td><span class="spec-pill">${p.type}</span></td>
                <td>
                    <input type="number" class="admin-input-fast" style="width:110px;" value="${p.price}" 
                        onchange="window.fastUpdatePrice('${p.id}', this.value)" title="Đổi giá rồi ấn Enter">
                </td>
                <td>
                    <input type="number" class="admin-input-fast" value="${qty}" 
                        onchange="window.fastUpdateStock('${p.id}', this.value)" title="Đổi tồn kho rồi ấn Enter">
                </td>
                <td>
                    <span class="spec-pill ${qty > 0 ? 'text-green' : 'text-red'}">
                        ${qty > 0 ? 'Sẵn sàng' : 'Hết hàng'}
                    </span>
                </td>
                <td>
                    <div class="admin-actions-cell">
                        <button class="btn-tbl-sm btn-tbl-edit" onclick="window.openEditProductModal('${p.id}')"><i class="fas fa-pen"></i> Sửa</button>
                        <button class="btn-tbl-sm btn-tbl-del" onclick="window.deleteProduct('${p.id}')"><i class="fas fa-trash"></i> Xóa</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

window.filterAdminProducts = (val) => {
    renderAdminProductsTable(val);
};

window.switchAdminTab = (tabName, btn) => {
    document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.admin-tab-pane').forEach(p => p.classList.remove('active'));
    if (btn) btn.classList.add('active');

    if (tabName === 'products') {
        document.getElementById('adminPaneProducts')?.classList.add('active');
    } else if (tabName === 'orders') {
        document.getElementById('adminPaneOrders')?.classList.add('active');
    }
};

window.fastUpdatePrice = async (id, newPrice) => {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;
    p.price = Number(newPrice);
    
    // Save to Firebase
    try {
        await update(ref(db, `products/${id}`), { price: p.price });
        window.showToast(`Đã đổi giá ${p.name} thành ${formatCurrency(p.price)}!`);
    } catch (e) {
        console.warn(e);
        window.showToast("Đã lưu giá tạm thời trong phiên");
    }
    renderProducts();
    updateAdminKPIData();
};

window.fastUpdateStock = async (id, newQty) => {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;
    p.quantity = Number(newQty);

    try {
        await update(ref(db, `products/${id}`), { quantity: p.quantity });
        window.showToast(`Đã đổi tồn kho ${p.name} thành ${p.quantity}!`);
    } catch (e) {
        console.warn(e);
        window.showToast("Đã lưu tồn kho tạm thời trong phiên");
    }
    renderProducts();
    updateAdminKPIData();
};

window.openEditProductModal = (id) => {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;
    currentEditingId = id;

    document.getElementById('editProductTitle').innerText = "CHỈNH SỬA SẢN PHẨM";
    document.getElementById('editProdId').value = p.id;
    document.getElementById('editProdName').value = p.name;
    document.getElementById('editProdPrice').value = p.price;
    document.getElementById('editProdQty').value = p.quantity !== undefined ? p.quantity : 1;
    document.getElementById('editProdType').value = p.type;
    document.getElementById('editProdNote').value = p.note || '';
    document.getElementById('editProdImg').value = p.img || '';
    document.getElementById('editProdDesc').value = p.desc || '';
    document.getElementById('editProdDetailDesc').value = p.detailedDesc || '';

    document.getElementById('editProductModalBackdrop')?.classList.add('active');
};

window.openNewProductModal = () => {
    currentEditingId = null;
    document.getElementById('editProductTitle').innerText = "THÊM SẢN PHẨM MỚI VÀO KHO";
    document.getElementById('editProductForm')?.reset();
    document.getElementById('editProdId').value = Date.now().toString().slice(-5);
    document.getElementById('editProductModalBackdrop')?.classList.add('active');
};

window.closeEditProductModal = () => {
    document.getElementById('editProductModalBackdrop')?.classList.remove('active');
};

window.saveProductChanges = async (e) => {
    e.preventDefault();
    const id = document.getElementById('editProdId').value.trim();
    const name = document.getElementById('editProdName').value.trim();
    const price = Number(document.getElementById('editProdPrice').value);
    const quantity = Number(document.getElementById('editProdQty').value);
    const type = document.getElementById('editProdType').value.trim();
    const note = document.getElementById('editProdNote').value.trim();
    const img = document.getElementById('editProdImg').value.trim();
    const desc = document.getElementById('editProdDesc').value.trim();
    const detailedDesc = document.getElementById('editProdDetailDesc').value.trim();

    const productData = {
        id: Number(id) || id,
        name,
        price,
        quantity,
        type,
        note,
        img: img || 'assets/images/banners/hero-pc.jpg',
        desc,
        detailedDesc,
        specs: ["Bảo hành chính hãng 36T", "Cam kết 100%"]
    };

    try {
        await set(ref(db, `products/${id}`), productData);
        window.showToast("Lưu thông tin sản phẩm lên Firebase thành công!");
    } catch (err) {
        console.warn("Lưu cục bộ:", err);
        const idx = products.findIndex(x => String(x.id) === String(id));
        if (idx >= 0) products[idx] = productData;
        else products.push(productData);
        window.showToast("Đã lưu dữ liệu sản phẩm");
    }

    window.closeEditProductModal();
    renderProducts();
    renderAdminProductsTable();
    updateAdminKPIData();
};

window.deleteProduct = async (id) => {
    if (!confirm(`Bạn có chắc chắn muốn xóa sản phẩm #${id} khỏi kho không?`)) return;
    try {
        await set(ref(db, `products/${id}`), null);
        window.showToast("Đã xóa sản phẩm khỏi kho!");
    } catch (e) {
        products = products.filter(x => String(x.id) !== String(id));
        window.showToast("Đã xóa sản phẩm (bản cục bộ)");
    }
    renderProducts();
    renderAdminProductsTable();
    updateAdminKPIData();
};

function renderAdminOrdersList() {
    const wrap = document.getElementById('adminOrdersWrap');
    if (!wrap) return;

    if (orderHistory.length === 0) {
        wrap.innerHTML = '<p class="empty-state-text">Chưa có đơn hàng nào được ghi nhận.</p>';
        return;
    }

    wrap.innerHTML = orderHistory.map(o => `
        <div style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:18px; margin-bottom:14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="font-bold text-cyan">Đơn hàng #${o.orderId || 'TB-2026'}</span>
                <span class="spec-pill text-green">Đã tiếp nhận</span>
            </div>
            <div style="font-size:0.85rem; color:#fff; margin-bottom:4px;"><b>Khách:</b> ${o.customerName} - <b>SĐT:</b> ${o.customerPhone}</div>
            <div style="font-size:0.8rem; color:#94a3b8; margin-bottom:6px;"><b>Địa chỉ:</b> ${o.customerAddress}</div>
            <div style="font-size:0.8rem; color:#ffd000; margin-bottom:8px;"><b>Phương thức:</b> ${o.paymentMethod === 'vietqr' ? 'VietQR Napas' : 'COD'} | <b>Tổng:</b> ${formatCurrency(o.total || 0)}</div>
            <div style="font-size:0.75rem; color:#94a3b8; background:rgba(0,0,0,0.3); padding:8px; border-radius:6px;">
                ${(o.items || []).map(i => `<div>+ ${i.name} (x${i.qty})</div>`).join('')}
            </div>
        </div>
    `).join('');
}

// 1-Click Export to Excel / CSV with UTF-8 BOM
window.exportProductsToCSV = () => {
    let csvContent = "\uFEFF"; // UTF-8 BOM for Excel
    csvContent += "ID,Tên Sản Phẩm,Danh Mục,Giá Bán (VND),Số Lượng Tồn,Ghi Chú,Mô Tả\n";

    products.forEach(p => {
        const row = [
            `"${p.id}"`,
            `"${(p.name || '').replace(/"/g, '""')}"`,
            `"${(p.type || '').replace(/"/g, '""')}"`,
            p.price || 0,
            p.quantity !== undefined ? p.quantity : 1,
            `"${(p.note || '').replace(/"/g, '""')}"`,
            `"${(p.desc || '').replace(/"/g, '""')}"`
        ];
        csvContent += row.join(",") + "\n";
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `TBOYTECH_BaoCaoKhoHang_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.showToast("Đã tải xuống file báo cáo Excel / CSV!");
};

// ==========================================================================
// 10. POLICY MODALS & UTILITIES
// ==========================================================================
window.showPolicyModal = (type) => {
    const header = document.getElementById('policyModalHeader');
    const body = document.getElementById('policyModalBody');
    const backdrop = document.getElementById('policyModalBackdrop');
    if (!header || !body || !backdrop) return;

    const policies = {
        warranty: {
            title: "CHÍNH SÁCH BẢO HÀNH 36 THÁNG TẬN NƠI",
            content: `
                <p><b>1. Thời hạn bảo hành:</b> Toàn bộ sản phẩm PC Gaming, Laptop, Màn hình OLED được bảo hành chính hãng từ 24 đến 36 tháng.</p>
                <p><b>2. Hỗ trợ tận nơi:</b> Khách hàng tại nội thành Hà Nội được kỹ thuật viên TBOYTECH đến tận nhà kiểm tra và bảo trì miễn phí.</p>
                <p><b>3. Cam kết linh kiện:</b> 100% linh kiện chính ngạch, có tem niêm phong và bảo hành điện tử theo Serial Number.</p>
            `
        },
        return: {
            title: "CHÍNH SÁCH 1 ĐỔI 1 TRONG 30 NGÀY",
            content: `
                <p><b>1. Điều kiện áp dụng:</b> Sản phẩm gặp lỗi kỹ thuật do nhà sản xuất trong vòng 30 ngày kể từ ngày nhận hàng.</p>
                <p><b>2. Quy trình đổi mới:</b> Đổi máy mới nguyên hộp 100%, không mất thêm bất kỳ chi phí phát sinh nào.</p>
            `
        },
        shipping: {
            title: "CHÍNH SÁCH GIAO HÀNG HỎA TỐC 2 GIỜ",
            content: `
                <p><b>1. Nội thành Hà Nội:</b> Giao hàng hỏa tốc trong 2 giờ sau khi xác nhận đơn.</p>
                <p><b>2. Toàn quốc:</b> Giao qua Viettel Post, GHTK có bảo hiểm hàng hóa, kiểm tra hàng trước khi thanh toán.</p>
                <p><b>3. Miễn phí vận chuyển:</b> Cho toàn bộ đơn hàng từ 2.000.000₫ trở lên.</p>
            `
        },
        installment: {
            title: "HƯỚNG DẪN TRẢ GÓP 0% LÃI SUẤT",
            content: `
                <p><b>1. Qua Thẻ tín dụng:</b> Hỗ trợ hơn 25 ngân hàng liên kết, xét duyệt tự động trong 3 phút.</p>
                <p><b>2. Qua CCCD gắn chip:</b> Kỳ hạn 3 - 6 - 9 - 12 tháng linh hoạt, thủ tục nhanh gọn.</p>
            `
        }
    };

    const pol = policies[type] || policies.warranty;
    header.innerHTML = `<h3 style="font-family:var(--font-head); font-size:1.35rem; color:#fff;">${pol.title}</h3>`;
    body.innerHTML = pol.content;
    backdrop.classList.add('active');
};

window.closePolicyModalDirect = () => {
    document.getElementById('policyModalBackdrop')?.classList.remove('active');
};

window.closePolicyModal = (e) => {
    if (e.target === document.getElementById('policyModalBackdrop')) {
        window.closePolicyModalDirect();
    }
};

// Copy to Clipboard
window.copyToClipboard = (text, successMsg = "Đã sao chép vào bộ nhớ tạm!") => {
    navigator.clipboard.writeText(text).then(() => {
        window.showToast(successMsg);
    }).catch(() => {
        window.showToast("Không thể sao chép tự động!");
    });
};

// Flash Sale Countdown Timer
function startFlashSaleCountdown() {
    let hours = 8, mins = 45, secs = 30;
    setInterval(() => {
        if (secs > 0) {
            secs--;
        } else {
            secs = 59;
            if (mins > 0) {
                mins--;
            } else {
                mins = 59;
                if (hours > 0) hours--;
                else { hours = 12; mins = 0; secs = 0; }
            }
        }
        const hEl = document.getElementById('fs-hours');
        const mEl = document.getElementById('fs-mins');
        const sEl = document.getElementById('fs-secs');
        if (hEl) hEl.innerText = String(hours).padStart(2, '0');
        if (mEl) mEl.innerText = String(mins).padStart(2, '0');
        if (sEl) sEl.innerText = String(secs).padStart(2, '0');
    }, 1000);
}

// Navigation Helpers
window.navToHome = (e) => {
    if (e) e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.scrollToSection = (sectionId) => {
    const target = document.getElementById(sectionId);
    if (target) {
        const offset = 140;
        const targetPos = target.getBoundingClientRect().top + window.pageYOffset - offset;
        window.scrollTo({ top: targetPos, behavior: 'smooth' });
    }
};

window.scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.toggleMenu = () => {
    document.getElementById('mobileNavDrawer')?.classList.toggle('active');
    document.getElementById('drawerBackdrop')?.classList.toggle('active');
};

window.toggleMobileSearchModal = () => {
    const searchWrap = document.querySelector('.smart-search-wrapper');
    if (searchWrap) {
        if (searchWrap.style.display === 'block') {
            searchWrap.style.display = 'none';
        } else {
            searchWrap.style.display = 'block';
            document.getElementById('searchInput')?.focus();
        }
    }
};

window.toggleAllCategoriesDropdown = (e) => {
    if (e) e.stopPropagation();
    const dropdown = document.getElementById('allCatsDropdown');
    if (dropdown) {
        dropdown.classList.toggle('open');
    } else {
        window.scrollToSection('dynamic-sections');
    }
};

document.addEventListener('click', (e) => {
    const dropdown = document.getElementById('allCatsDropdown');
    const btn = document.getElementById('allCatsBtn');
    if (dropdown && dropdown.classList.contains('open')) {
        if (!dropdown.contains(e.target) && (!btn || !btn.contains(e.target))) {
            dropdown.classList.remove('open');
        }
    }
});

// Toast Notifications
window.showToast = (msg, type = "success") => {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    const icon = type === 'warning' ? 'fa-triangle-exclamation text-amber' : 'fa-circle-check text-cyan';
    toast.innerHTML = `<i class="fas ${icon}"></i> <span>${msg}</span>`;

    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        setTimeout(() => toast.remove(), 300);
    }, 3200);
};

// Sticky Header & Back to top visibility (passive + rAF throttled)
let scrollTicking = false;
window.addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
        const y = window.scrollY;
        const header = document.getElementById('main-header');
        const backTop = document.getElementById('btnBackToTop');
        if (header) header.classList.toggle('scrolled', y > 40);
        if (backTop) backTop.style.display = y > 400 ? 'flex' : 'none';
        scrollTicking = false;
    });
}, { passive: true });

// Tactile Mechanical Click Sound & Haptic Feedback (Tech Studio Edition)
(function initStudioTactileFeedback() {
    let audioCtx = null;
    function playMechanicalClick() {
        try {
            if (!audioCtx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                audioCtx = new AudioCtx();
            }
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(520, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(140, audioCtx.currentTime + 0.018);
            gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.018);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.02);
        } catch (e) {
            // Bỏ qua nếu trình duyệt không hỗ trợ hoặc chặn AudioContext
        }
    }

    document.addEventListener('click', (event) => {
        const btn = event.target.closest('button, .btn-primary-glow, .btn-secondary-glass, .btn-card-add, .cart-btn-pill, .wishlist-btn, .filter-pill');
        if (!btn || btn.classList.contains('disabled')) return;
        playMechanicalClick();
        if (navigator.vibrate) {
            try { navigator.vibrate(8); } catch (e) {}
        }
    }, { passive: true });
})();

// Admin Access via URL only (?admin, ?admin=1, #admin, or /admin)
(function initAdminUrlAccess() {
    function checkAdminUrl() {
        const params = new URLSearchParams(window.location.search);
        const path = window.location.pathname.toLowerCase();
        const hash = window.location.hash.toLowerCase();
        if (params.has('admin') || hash === '#admin' || path.endsWith('/admin') || path.endsWith('/admin/')) {
            window.location.href = 'admin.html';
        }
    }

    document.addEventListener('DOMContentLoaded', checkAdminUrl);
    window.addEventListener('hashchange', checkAdminUrl);
})();

// User Google Login & Account UI (Firebase Auth)
window.updateUserAuthUI = () => {
    const label = document.getElementById('accountBtnLabel');
    const avatarWrap = document.getElementById('accountAvatarWrap');
    const dropName = document.getElementById('accDropName');
    const dropEmail = document.getElementById('accDropEmail');
    if (!label || !avatarWrap) return;

    if (currentUser) {
        const shortName = (currentUser.displayName || currentUser.email || 'Tài khoản').split(' ').slice(-2).join(' ');
        label.textContent = shortName;
        if (currentUser.photoURL) {
            avatarWrap.innerHTML = `<img src="${currentUser.photoURL}" alt="Avatar" class="user-avatar-sm">`;
        } else {
            avatarWrap.innerHTML = `<i class="fas fa-user-check"></i>`;
        }
        if (dropName) dropName.textContent = currentUser.displayName || 'Thành viên TBOYTECH';
        if (dropEmail) dropEmail.textContent = currentUser.email || '';

        // Tự động điền thông tin vào form đặt hàng nếu đang trống
        const cusName = document.getElementById('cusName');
        const cusEmail = document.getElementById('cusEmail');
        if (cusName && !cusName.value && currentUser.displayName) cusName.value = currentUser.displayName;
        if (cusEmail && !cusEmail.value && currentUser.email) cusEmail.value = currentUser.email;
        if (typeof window.lookupOrder === 'function') {
            window.lookupOrder(true);
        }
    } else {
        label.textContent = 'Đăng nhập';
        avatarWrap.innerHTML = `<i class="far fa-user"></i>`;
    }
};

window.handleHeaderAccountClick = (e) => {
    if (e) e.stopPropagation();
    if (currentUser) {
        const drop = document.getElementById('accountDropdown');
        if (drop) drop.classList.toggle('open');
    } else {
        const modal = document.getElementById('userAuthBackdrop');
        if (modal) modal.classList.add('active');
    }
};

window.closeUserAuthModal = () => {
    const modal = document.getElementById('userAuthBackdrop');
    if (modal) modal.classList.remove('active');
};

window.signInWithGoogle = async () => {
    if (!auth) {
        window.showToast('Firebase Auth chưa sẵn sàng!', 'warning');
        return;
    }
    try {
        const result = await signInWithPopup(auth, googleProvider);
        currentUser = result.user;
        window.closeUserAuthModal();
        window.updateUserAuthUI();
        window.showToast(`Xin chào ${currentUser.displayName || 'bạn'}!`);
    } catch (err) {
        console.warn('Google Sign-In error:', err);
        window.showToast('Đăng nhập chưa hoàn tất hoặc bị hủy!', 'warning');
    }
};

window.signOutUser = async () => {
    if (!auth) return;
    try {
        await signOut(auth);
        currentUser = null;
        document.getElementById('accountDropdown')?.classList.remove('open');
        window.updateUserAuthUI();
        window.showToast('Đã đăng xuất tài khoản.');
    } catch (err) {
        console.warn('Sign-out error:', err);
    }
};

document.addEventListener('click', (e) => {
    const wrap = document.getElementById('accountMenuWrap');
    const drop = document.getElementById('accountDropdown');
    if (drop && drop.classList.contains('open') && wrap && !wrap.contains(e.target)) {
        drop.classList.remove('open');
    }
});

document.addEventListener('DOMContentLoaded', () => {
    if (typeof window.updateUserAuthUI === 'function') {
        window.updateUserAuthUI();
    }
});

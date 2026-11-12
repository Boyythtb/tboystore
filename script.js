import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, onValue, update } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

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
        if (user) currentUser = user;
        else currentUser = null;
    });
} catch (error) {
    console.warn("⚠️ CẢNH BÁO: Firebase Auth bị vô hiệu hóa do chạy web offline (file:///).");
}

let products = [];
let cart = JSON.parse(localStorage.getItem('tboy_cart')) || [];
const MY_ZALO_PHONE = "0984215380";

const formatCurrency = (amount) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

const observer = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) e.target.classList.add('active');
}));

// ĐÃ SỬA: Chuyển navObserver lên đầu để tránh lỗi ReferenceError khi renderHome gọi tới nó
const navObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            const currentId = entry.target.getAttribute('id');
            document.querySelectorAll('.nav-links a').forEach(link => {
                link.classList.remove('active');
                if (link.getAttribute('href') === `#${currentId}`) {
                    link.classList.add('active');
                }
            });
        }
    });
}, { threshold: 0.2, rootMargin: "-100px 0px -40% 0px" });

window.navToSection = (id, event) => {
    if (event) event.preventDefault();

    document.getElementById('category-page').classList.remove('active');
    document.getElementById('main-content').style.display = 'block';
    document.getElementById('navLinks').classList.remove('active');

    setTimeout(() => {
        const target = document.getElementById(id);
        if (target) {
            const headerOffset = 80;
            const elementPosition = target.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.scrollY - headerOffset;
            window.scrollTo({ top: offsetPosition, behavior: "smooth" });
        }
    }, 10);
};

const productsRef = ref(db, 'products');
onValue(productsRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
        products = Object.values(data);
        renderHome();
        updateCartDisplay();
    } else {
        const dynamicSections = document.getElementById('dynamic-sections');
        if (dynamicSections) {
            dynamicSections.innerHTML = '<p style="text-align:center; color:#fff; padding: 50px 0;">Kho hàng đang trống hoặc chưa được đồng bộ từ Sheet.</p>';
        }
    }
}, (error) => {
    console.error("Lỗi kết nối Firebase:", error);
    window.showToast("Mất kết nối với máy chủ dữ liệu!");
});

function createCardHTML(p, isGridMode = false) {
    let specialClass = '';
    let badgeHtml = '';

    if (isGridMode) {
        if (p.price >= 100000000) {
            specialClass = 'span-big';
            badgeHtml = '<span class="badge vip">MASTERPIECE</span>';
        } else if (p.price >= 50000000) {
            specialClass = 'span-2';
            badgeHtml = '<span class="badge hot">HOT DEAL</span>';
        } else if (p.price < 10000000) {
            badgeHtml = '<span class="badge new">HOT</span>';
        }
    }

    const specsArray = Array.isArray(p.specs) ? p.specs : [];
    const specsHtml = specsArray.slice(0, 3).map(spec => `<span class="spec-tag">${spec}</span>`).join('');
    const qty = (p.quantity !== undefined && p.quantity !== '') ? Number(p.quantity) : 1;

    let btnHtml = qty <= 0 ?
        `<button class="btn-add" style="background: rgba(255,255,255,0.05); color: #666; border-color: #333; cursor: not-allowed;" onclick="event.stopPropagation();">HẾT HÀNG</button>` :
        `<button class="btn-add" onclick="event.stopPropagation(); window.addToCart('${p.id}')">${specialClass === 'span-big' ? 'SỞ HỮU NGAY' : 'THÊM'}</button>`;

    return `
        <div class="card ${specialClass}" onclick="window.openModal('${p.id}')">
            ${badgeHtml}
            <div class="card-img"><img src="${p.img}" alt="${p.name}" loading="lazy"></div>
            <div class="card-info">
                <h3>${p.name}</h3>
                <div class="specs-list">${specsHtml}</div>
                <p class="card-desc">${p.desc || ''}</p>
                <div style="margin-top:auto;">
                    <span class="card-price">${formatCurrency(p.price)}</span>
                    ${btnHtml}
                </div>
            </div>
        </div>
    `;
}

function renderHome() {
    const dynamicNav = document.getElementById('dynamicNavLinks');
    const dynamicSections = document.getElementById('dynamic-sections');

    if (dynamicNav) dynamicNav.innerHTML = '';
    if (dynamicSections) dynamicSections.innerHTML = '';

    const types = [...new Set(products.map(p => p.type))].filter(Boolean);
    const createSafeId = (str) => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, '-');

    types.forEach(type => {
        const displayName = type;
        const sectionId = createSafeId(type);

        if (dynamicNav) dynamicNav.innerHTML += `<a href="#${sectionId}" onclick="window.navToSection('${sectionId}', event)">${displayName}</a>`;
        if (dynamicSections) {
            dynamicSections.innerHTML += `
                <div class="cyber-divider"></div>
                <section id="${sectionId}">
                    <div class="container reveal">
                        <div class="section-header">
                            <h2 class="section-title text-shine">${displayName.toUpperCase()}</h2>
                            <button class="btn-view-all" onclick="window.openCategoryPage('${type}', '${displayName}')">Xem tất cả <i class="fas fa-arrow-right"></i></button>
                        </div>
                        <div class="horizontal-scroll" id="${sectionId}-row"></div>
                    </div>
                </section>
            `;
        }
    });

    products.forEach(p => {
        const row = document.getElementById(`${createSafeId(p.type)}-row`);
        if (row) row.innerHTML += createCardHTML(p, false);
    });

    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
    document.querySelectorAll('section').forEach(sec => navObserver.observe(sec));
}

window.toggleMenu = () => document.getElementById('navLinks').classList.toggle('active');
window.toggleMobileSearch = () => {
    const bar = document.getElementById('mobileSearchDropdown');
    bar.classList.toggle('active');
    if (bar.classList.contains('active')) setTimeout(() => document.getElementById('searchMobile').focus(), 300);
};
window.toggleCart = () => document.body.classList.toggle('cart-active');
window.backToHome = () => {
    document.getElementById('category-page').classList.remove('active');
    document.getElementById('main-content').style.display = 'block';
    window.scrollTo(0, 0);
};

window.handleSearch = (sourceId) => {
    const inputEl = document.getElementById(sourceId);
    if (!inputEl) return;
    const keyword = inputEl.value.toLowerCase();

    if (keyword.length > 0) {
        document.getElementById('main-content').style.display = 'none';
        document.getElementById('category-page').classList.add('active');
        document.getElementById('cat-page-title').innerText = `KẾT QUẢ: "${inputEl.value}"`;
        const grid = document.getElementById('cat-page-grid');
        grid.innerHTML = '';

        const filtered = products.filter(p => p.name.toLowerCase().includes(keyword));
        if (filtered.length === 0) grid.innerHTML = '<p style="text-align:center; width:100%; padding-top: 30px; color:#aaa;">Không tìm thấy sản phẩm nào.</p>';
        else filtered.forEach(p => grid.innerHTML += createCardHTML(p, true));
    } else window.backToHome();
};

window.openCategoryPage = (type, title) => {
    document.getElementById('main-content').style.display = 'none';
    const catPage = document.getElementById('category-page');
    catPage.classList.add('active');
    document.getElementById('cat-page-title').innerText = title.toUpperCase();

    const grid = document.getElementById('cat-page-grid');
    grid.innerHTML = '';

    const filtered = type !== 'all' ? products.filter(p => p.type === type) : products;
    filtered.forEach(p => grid.innerHTML += createCardHTML(p, true));
    window.scrollTo(0, 0);
};

window.addToCart = (id) => {
    const p = products.find(p => String(p.id) === String(id));
    if (!p) return;

    const currentQtyInStock = Number(p.quantity) || 0;
    const itemInCart = cart.find(i => String(i.id) === String(id));
    const currentQtyInCart = itemInCart ? itemInCart.qty : 0;

    if (currentQtyInCart >= currentQtyInStock) {
        window.showToast("Không đủ số lượng trong kho!");
        return;
    }

    if (itemInCart) itemInCart.qty++;
    else cart.push({...p, qty: 1 });

    saveCart();
    window.showToast("Đã thêm vào giỏ hàng!");
};

window.removeFromCart = (id) => {
    cart = cart.filter(i => String(i.id) !== String(id));
    saveCart();
};

function saveCart() {
    localStorage.setItem('tboy_cart', JSON.stringify(cart));
    updateCartDisplay();
}

function updateCartDisplay() {
    const list = document.getElementById('cartList');
    let total = 0,
        count = 0,
        html = '';

    cart = cart.filter(cartItem => {
        const p = products.find(p => String(p.id) === String(cartItem.id));
        if (!p) return false;
        let qtyMax = Number(p.quantity);
        if (cartItem.qty > qtyMax) cartItem.qty = qtyMax;
        return cartItem.qty > 0;
    });

    cart.forEach(i => {
        total += i.price * i.qty;
        count += i.qty;
        html += `
            <div style="display:flex;justify-content:space-between;margin-bottom:15px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:10px;">
                <div>
                    <div style="font-weight:600;">${i.name}</div>
                    <div style="font-size:0.85rem;color:#aaa;">${i.qty} x ${formatCurrency(i.price)}</div>
                </div>
                <i class="fas fa-trash" style="color:#ff4d4d;cursor:pointer; display:flex; align-items:center;" onclick="window.removeFromCart('${i.id}')"></i>
            </div>`;
    });

    list.innerHTML = html || '<p style="text-align:center;color:#666; padding-top: 20px;">Giỏ hàng trống</p>';
    document.getElementById('cartTotal').innerText = formatCurrency(total);
    const cartCountEl = document.getElementById('cartCount');
    if (cartCountEl) cartCountEl.innerText = count;
}

window.openModal = (id) => {
    const p = products.find(i => String(i.id) === String(id));
    if (!p) return;
    window.currentProductId = id;

    const getIcon = (text) => {
        const t = text.toLowerCase();
        if (t.includes('cpu') || t.includes('chip')) return '<i class="fas fa-microchip"></i>';
        if (t.includes('vga') || t.includes('gpu')) return '<i class="fas fa-gamepad"></i>';
        if (t.includes('ram')) return '<i class="fas fa-memory"></i>';
        if (t.includes('ssd') || t.includes('hdd')) return '<i class="fas fa-hdd"></i>';
        if (t.includes('nguồn') || t.includes('pin')) return '<i class="fas fa-bolt"></i>';
        if (t.includes('màn')) return '<i class="fas fa-desktop"></i>';
        if (t.includes('tản') || t.includes('fan')) return '<i class="fas fa-fan"></i>';
        if (t.includes('main')) return '<i class="fas fa-chess-board"></i>';
        if (t.includes('vỏ') || t.includes('case')) return '<i class="fas fa-box"></i>';
        if (t.includes('phím') || t.includes('switch')) return '<i class="fas fa-keyboard"></i>';
        if (t.includes('chuột') || t.includes('mouse')) return '<i class="fas fa-mouse"></i>';
        if (t.includes('tai') || t.includes('head') || t.includes('loa') || t.includes('mic')) return '<i class="fas fa-headphones"></i>';
        if (t.includes('wifi') || t.includes('bluetooth') || t.includes('kết nối')) return '<i class="fas fa-wifi"></i>';
        if (t.includes('nặng') || t.includes('trọng lượng') || t.includes('g')) return '<i class="fas fa-weight-hanging"></i>';
        if (t.includes('màu') || t.includes('led')) return '<i class="fas fa-palette"></i>';
        return '<i class="fas fa-cog"></i>';
    };

    const specsArray = Array.isArray(p.specs) ? p.specs : [];
    const specsHtml = specsArray.map(s => {
        let label = 'Thông số',
            value = s;
        if (s.includes(':')) {
            const parts = s.split(':');
            label = parts[0].trim();
            value = parts.slice(1).join(':').trim();
        }
        return `
            <div class="spec-item">
                <div class="spec-icon">${getIcon(label)}</div>
                <div class="spec-content"><span class="spec-label">${label}</span><span class="spec-value">${value}</span></div>
            </div>`;
    }).join('');

    const qty = (p.quantity !== undefined && p.quantity !== '') ? Number(p.quantity) : 1;
    let buyBtnHtml = qty <= 0 ?
        `<button class="btn-buy-now" style="background: rgba(255,255,255,0.05); color: #666; box-shadow:none; cursor: not-allowed;" onclick="event.stopPropagation();"><i class="fas fa-ban"></i> Đã hết hàng</button>` :
        `<button class="btn-buy-now" onclick="window.addCurrentToCart()"><i class="fas fa-cart-plus"></i> Thêm vào giỏ ngay</button>`;

    const modalInner = document.querySelector('.modal-content');
    modalInner.innerHTML = `
        <span class="modal-close" onclick="window.closeModal()">&times;</span>
        <div class="modal-left"><img src="${p.img}" alt="${p.name}"></div>
        <div class="modal-right">
            <div class="modal-header">
                <h2 class="modal-title">${p.name}</h2>
                <div class="pro-price">${formatCurrency(p.price)}</div>
            </div>
            <div class="section-label"><i class="fas fa-info-circle"></i> Giới thiệu</div>
            <div class="tech-story">"${p.detailedDesc || p.desc}"</div>
            <div class="section-label"><i class="fas fa-microchip"></i> Cấu hình chi tiết</div>
            <div class="tech-specs-grid">${specsHtml}</div>
            <div class="modal-actions">${buyBtnHtml}</div>
        </div>
    `;
    document.getElementById('productModal').classList.add('active');
};

window.closeModal = () => document.getElementById('productModal').classList.remove('active');
window.addCurrentToCart = () => {
    if (window.currentProductId) {
        window.addToCart(window.currentProductId);
        window.closeModal();
    }
};

window.currentCheckoutType = 'zalo';

window.checkoutAction = (type) => {
    if (cart.length === 0) return window.showToast("Giỏ hàng trống!");
    window.currentCheckoutType = type;
    startAuthFlow();
};

window.openCheckoutModal = () => {
    if (cart.length === 0) return window.showToast("Giỏ hàng trống!");
    window.currentCheckoutType = 'direct';
    document.getElementById('checkoutModal').classList.add('active');
};

window.closeCheckoutModal = () => document.getElementById('checkoutModal').classList.remove('active');
window.closeSuccessModal = () => document.getElementById('successModal').classList.remove('active');

window.proceedDirectOrder = () => {
    const name = document.getElementById('cusName').value.trim();
    const phone = document.getElementById('cusPhone').value.trim();
    const address = document.getElementById('cusAddress').value.trim();

    if (!name || !phone || !address) {
        return window.showToast("Vui lòng điền đủ Họ tên, Số điện thoại và Địa chỉ!");
    }

    // ĐÃ SỬA: Check thêm điều kiện độ dài số điện thoại
    if (phone.length < 10) {
        return window.showToast("Số điện thoại không hợp lệ, vui lòng kiểm tra lại!");
    }

    startAuthFlow();
};

function startAuthFlow() {
    if (!auth) {
        window.showToast("Chế độ test Web Offline: Tạm thời bỏ qua xác thực");
        executeOrder();
        return;
    }

    if (!currentUser) {
        if (window.currentCheckoutType === 'direct') {
            window.closeCheckoutModal();
        }
        document.getElementById('authModal').classList.add('active');
        return;
    }

    executeOrder();
}

window.closeAuthModal = () => document.getElementById('authModal').classList.remove('active');

window.signInWithGoogle = () => {
    signInWithPopup(auth, googleProvider)
        .then((result) => {
            currentUser = result.user;
            window.closeAuthModal();
            window.showToast(`Chào mừng ${currentUser.displayName}!`);
            executeOrder();
        }).catch((error) => {
            console.error(error);
            window.showToast("Đăng nhập thất bại hoặc bị hủy bỏ!");
        });
};

const executeOrder = async() => {
    let btn = window.currentCheckoutType === 'direct' ?
        document.getElementById('btnConfirmOrder') :
        document.querySelector('.btn-zalo');

    let originalText = btn ? btn.innerHTML : "";
    if (btn) {
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý...';
        btn.style.pointerEvents = "none";
        btn.style.opacity = "0.7";
    }

    let total = 0;
    let miniCart = [];
    let orderDetailsText = "🛒 ĐƠN HÀNG TBOYTECH:\n";

    cart.forEach(i => {
        total += i.price * i.qty;
        orderDetailsText += `+ ${i.name} (x${i.qty}): ${formatCurrency(i.price*i.qty)}\n`;
        miniCart.push({ id: i.id, name: i.name, qty: i.qty });
    });

    let displayInfo = currentUser ? `${currentUser.displayName} (${currentUser.email})` : "Khách test (Offline)";

    if (window.currentCheckoutType === 'direct') {
        const cusPhone = document.getElementById('cusPhone').value.trim();
        const cusName = document.getElementById('cusName').value.trim();
        displayInfo = `${cusPhone} - Tên: ${cusName} (Google: ${currentUser ? currentUser.email : ''})`;
    }

    orderDetailsText += `----------------\nTỔNG TIỀN: ${formatCurrency(total)}\nKhách hàng: ${displayInfo}`;

    let orderPayload = {
        cart: miniCart,
        total: total,
        phone: displayInfo,
        orderType: window.currentCheckoutType
    };

    if (window.currentCheckoutType === 'direct') {
        orderPayload.customerName = document.getElementById('cusName').value.trim();
        orderPayload.customerPhone = document.getElementById('cusPhone').value.trim();
        orderPayload.customerAddress = document.getElementById('cusAddress').value.trim();
        orderPayload.customerNote = document.getElementById('cusNote').value.trim();
    }

    try {
        // ĐÃ SỬA: Loại bỏ logic update(ref(db), stockUpdates) trừ kho từ Client-Side
        // Tránh tình trạng lộ quyền ghi đè (Write) Firebase Database ra ngoài.

        const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyWOgLAeFKpOtM5M63mmB1dSFOiWVHqEXY6p9tSn4SK_FHoWNZR556y5Q7jLKy6Yw/exec";

        let response = await fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            body: JSON.stringify(orderPayload),
            headers: { "Content-Type": "text/plain;charset=utf-8" }
        });

        let result = await response.json();

        // NẾU GOOGLE SHEET BÁO HẾT HÀNG -> BÁO LỖI VÀ DỪNG LẠI KHÔNG XÓA GIỎ HÀNG
        if (result.error) {
            window.showToast(result.error);
            if (btn) {
                btn.innerHTML = originalText;
                btn.style.pointerEvents = "auto";
                btn.style.opacity = "1";
            }
            return;
        }

        // NẾU ĐỦ HÀNG -> XÓA GIỎ VÀ BÁO THÀNH CÔNG NHƯ BÌNH THƯỜNG
        cart = [];
        saveCart();
        document.body.classList.remove('cart-active');

        if (window.currentCheckoutType === 'direct') {
            window.closeCheckoutModal();
            document.getElementById('successModal').classList.add('active');
        } else {
            navigator.clipboard.writeText(orderDetailsText).then(() => {
                document.getElementById('zaloModal').classList.add('active');
            }).catch(err => {
                document.getElementById('zaloModal').classList.add('active');
            });
        }
    } catch (error) {
        console.error(error);
        window.showToast("Lỗi hệ thống, vui lòng thử lại sau!");
    } finally {
        if (btn) {
            btn.innerHTML = originalText;
            btn.style.pointerEvents = "auto";
            btn.style.opacity = "1";
        }
    }
};

window.closeZaloModal = () => document.getElementById('zaloModal').classList.remove('active');
window.goToZalo = () => {
    const isFacebookApp = /FB_IAB|FB4A|FBAV|Messenger/i.test(navigator.userAgent);
    const url = `https://zalo.me/${MY_ZALO_PHONE}`;
    if (isFacebookApp) window.location.href = url;
    else window.open(url, '_blank');
    window.closeZaloModal();
};

window.showToast = (msg) => {
    const div = document.createElement('div');
    div.className = 'toast';
    div.innerHTML = `<i class="fas fa-check-circle"></i> ${msg}`;
    document.getElementById('toast-container').appendChild(div);
    setTimeout(() => div.remove(), 3000);
};

window.onscroll = () => {
    document.querySelector('header').classList.toggle('sticky', window.scrollY > 0);
};

let lastTrailTime = 0;
document.addEventListener("mousemove", function(e) {
    const now = Date.now();
    if (now - lastTrailTime < 40) return;
    lastTrailTime = now;

    const trail = document.createElement("div");
    trail.className = "cursor-trail";
    trail.style.left = e.clientX + "px";
    trail.style.top = e.clientY + "px";
    document.body.appendChild(trail);

    setTimeout(() => { trail.remove(); }, 800);
});
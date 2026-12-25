import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, onValue, update } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyAVyfE6UokZhfdCLi84d50F-b7B3APZeew",
    authDomain: "tboy-product-1a536.firebaseapp.com",
    databaseURL: "https://tboy-product-1a536-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "tboy-product-1a536",
    storageBucket: "tboy-product-1a536.firebasestorage.app",
    messagingSenderId: "257793543334",
    appId: "1:257793543334:web:2f568177924640317eb867"
};

const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyWOgLAeFKpOtM5M63mmB1dSFOiWVHqEXY6p9tSn4SK_FHoWNZR556y5Q7jLKy6Yw/exec";
const ADMIN_PIN = "tboy2026";
const ORDER_STATUSES = [
    "Tiếp nhận đơn hàng",
    "Kiểm tra & Đóng gói",
    "Đang giao hàng",
    "Giao thành công",
    "Hủy",
    "Hoàn trả",
    "Chờ Zalo",
    "Chờ Xử Lý",
    "Hoàn tất",
    "Đã Hủy",
    "Đã Nhập Lại"
];

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let ordersList = [];
let customersList = [];
let productsList = [];
let activeOrderFilter = "all";

// Parse chuẩn số tiền VNĐ (xử lý cả số 11400000 lẫn chuỗi "11.400.000 ₫")
function parseVND(val) {
    if (typeof val === "number") return Number.isFinite(val) ? val : 0;
    const raw = String(val || "0").trim();
    const digitsOnly = raw.replace(/[^\d-]/g, "");
    return Number(digitsOnly) || 0;
}

const fmtVND = (n) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(parseVND(n));

function getOrderStepGroup(status) {
    const s = (status || "").toLowerCase();
    if (/hủy|hoàn trả|nhập lại/.test(s)) return "cancel";
    if (/giao thành công|hoàn tất|đã giao/.test(s)) return "step4";
    if (/đang giao|vận chuyển/.test(s)) return "step3";
    if (/kiểm tra|đóng gói|chờ xử lý/.test(s)) return "step2";
    return "step1";
}

function showToast(msg) {
    const box = document.getElementById("toastBox");
    if (!box) return;
    const el = document.createElement("div");
    el.className = "b2b-toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3000);
}

// Auth Gate
window.unlockAdmin = () => {
    const pin = document.getElementById("pinInput")?.value.trim();
    if (pin !== ADMIN_PIN) {
        showToast("Sai mã PIN quản trị!");
        return;
    }
    sessionStorage.setItem("tboy_b2b_auth", "1");
    document.getElementById("authGate").style.display = "none";
    document.getElementById("b2bShell").style.display = "grid";
    initDashboard();
};

window.lockAdmin = () => {
    sessionStorage.removeItem("tboy_b2b_auth");
    window.location.reload();
};

document.addEventListener("DOMContentLoaded", () => {
    if (sessionStorage.getItem("tboy_b2b_auth") === "1") {
        document.getElementById("authGate").style.display = "none";
        document.getElementById("b2bShell").style.display = "grid";
        initDashboard();
    }
});

// Tab Switcher
window.switchAdminTab = (tab, btn) => {
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    if (btn) btn.classList.add("active");
    document.getElementById(`panel-${tab}`)?.classList.add("active");

    const titles = {
        orders: ["QUẢN LÝ ĐƠN HÀNG", "Cập nhật trạng thái 1 chạm — đồng bộ trực tiếp Google Sheet & tồn kho Firebase"],
        customers: ["KHÁCH HÀNG CRM", "Theo dõi khách quen, tổng chi tiêu và lịch sử mua hàng"],
        products: ["KHO SẢN PHẨM", "Chỉnh giá & tồn kho đồng bộ 2 chiều với Google Sheet và Firebase"]
    };
    const [t, sub] = titles[tab] || titles.orders;
    document.getElementById("pageTitle").textContent = t;
    document.getElementById("pageSubtitle").textContent = sub;
};

function initDashboard() {
    onValue(ref(db, "products"), (snap) => {
        const val = snap.val();
        productsList = val ? Object.values(val) : [];
        document.getElementById("navCountProducts").textContent = productsList.length;
        const totalStock = productsList.reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
        document.getElementById("kpiStock").textContent = totalStock;
        window.renderProductsTable();
    });

    window.refreshAllData();
}

window.refreshAllData = async () => {
    try {
        const [ordRes, cusRes] = await Promise.all([
            fetch(`${APPS_SCRIPT_URL}?action=adminOrders`),
            fetch(`${APPS_SCRIPT_URL}?action=adminCustomers`)
        ]);
        const ordText = await ordRes.text();
        const cusText = await cusRes.text();

        if (ordText.trim().startsWith("{")) {
            const d = JSON.parse(ordText);
            if (Array.isArray(d.orders)) ordersList = d.orders;
        }
        if (cusText.trim().startsWith("{")) {
            const c = JSON.parse(cusText);
            if (Array.isArray(c.customers)) customersList = c.customers;
        }
        updateKPIs();
        window.renderOrdersTable();
        window.renderCustomersTable();
        showToast("Đã đồng bộ dữ liệu mới nhất!");
    } catch (e) {
        console.warn(e);
        document.getElementById("ordersTableBody").innerHTML = `<tr><td colspan="5" class="empty-cell">Chưa kết nối được Apps Script (kiểm tra lại bản triển khai doGet).</td></tr>`;
        document.getElementById("customersTableBody").innerHTML = `<tr><td colspan="5" class="empty-cell">Chưa kết nối được dữ liệu khách hàng.</td></tr>`;
    }
};

function updateKPIs() {
    document.getElementById("navCountOrders").textContent = ordersList.length;
    document.getElementById("navCountCustomers").textContent = customersList.length;
    document.getElementById("kpiTotalOrders").textContent = ordersList.length;

    const pending = ordersList.filter((o) => {
        const g = getOrderStepGroup(o.status);
        return g === "step1" || g === "step2" || g === "step3";
    }).length;
    document.getElementById("kpiPendingOrders").textContent = pending;

    const rev = ordersList
        .filter((o) => getOrderStepGroup(o.status) === "step4")
        .reduce((sum, o) => sum + parseVND(o.total), 0);
    document.getElementById("kpiRevenue").textContent = fmtVND(rev);
}

window.filterOrdersByStatus = (group, btn) => {
    activeOrderFilter = group;
    document.querySelectorAll("#orderStatusFilters .filter-chip").forEach((c) => c.classList.remove("active"));
    if (btn) btn.classList.add("active");
    window.renderOrdersTable();
};

window.renderOrdersTable = () => {
    const tbody = document.getElementById("ordersTableBody");
    if (!tbody) return;
    const kw = (document.getElementById("orderSearchInput")?.value || "").toLowerCase().trim();

    const filtered = ordersList.filter((o) => {
        const grp = getOrderStepGroup(o.status);
        const matchStatus = activeOrderFilter === "all" || grp === activeOrderFilter;
        const hay = `${o.orderId} ${o.customerName} ${o.authAccount} ${o.customerAddress} ${o.details} ${o.note || ""}`.toLowerCase();
        return matchStatus && (!kw || hay.includes(kw));
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">Không có đơn hàng phù hợp.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((o) => {
        const st = o.status || "Kiểm tra & Đóng gói";
        const grp = getOrderStepGroup(st);
        const cls = grp === "step4" ? "st-ok" : (grp === "cancel" ? "st-bad" : "st-warn");
        const opts = ORDER_STATUSES.map((opt) => `<option value="${opt}" ${opt === st ? "selected" : ""}>${opt}</option>`).join("");
        return `
            <tr>
                <td>
                    <b style="font-family:var(--font-mono);">#${o.orderId}</b><br>
                    <small style="color:var(--muted);">${o.time || ""}</small>
                </td>
                <td>
                    <b>${o.customerName || "Khách hàng"}</b><br>
                    <small style="color:var(--muted);">${o.authAccount || ""}</small><br>
                    <small>${o.customerAddress || ""}</small>
                </td>
                <td style="font-size:0.82rem;">
                    <div style="white-space:pre-line;">${o.details || ""}</div>
                    ${o.note && o.note !== "Trống" ? `<small style="color:var(--muted); display:block; margin-top:4px;"><i class="fas fa-note-sticky"></i> ${o.note}</small>` : ""}
                </td>
                <td><b style="color:var(--orange); font-family:var(--font-mono);">${fmtVND(o.total)}</b></td>
                <td>
                    <select class="status-select ${cls}" onchange="window.changeOrderStatus('${o.orderId}', this.value, this)">
                        ${opts}
                    </select>
                </td>
            </tr>
        `;
    }).join("");
};

window.changeOrderStatus = async (orderId, newStatus, selectEl) => {
    if (selectEl) selectEl.disabled = true;
    try {
        const res = await fetch(APPS_SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "updateOrderStatus", orderId, status: newStatus })
        });
        const data = await res.json().catch(() => ({}));
        if (data && data.error) {
            showToast("Lỗi: " + data.error);
        } else {
            showToast(`Đã cập nhật #${orderId} -> ${newStatus}`);
            await window.refreshAllData();
        }
    } catch (e) {
        showToast("Không kết nối được Apps Script!");
    } finally {
        if (selectEl) selectEl.disabled = false;
    }
};

window.renderCustomersTable = () => {
    const tbody = document.getElementById("customersTableBody");
    if (!tbody) return;
    const kw = (document.getElementById("customerSearchInput")?.value || "").toLowerCase().trim();
    const filtered = customersList.filter((c) => `${c.authAccount} ${c.history}`.toLowerCase().includes(kw));

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">Chưa có dữ liệu khách hàng.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((c) => {
        const count = Number(c.orderCount) || 1;
        const tag = count >= 3 ? "VIP" : (count === 2 ? "Khách Quen" : "Khách Mới");
        return `
            <tr>
                <td><b>${c.authAccount || ""}</b></td>
                <td><span class="tag-pill">${tag}</span></td>
                <td><b style="font-family:var(--font-mono);">${count}</b></td>
                <td><b style="color:var(--orange); font-family:var(--font-mono);">${fmtVND(c.totalSpent)}</b></td>
                <td style="font-family:var(--font-mono); font-size:0.78rem; color:var(--muted);">${c.history || ""}</td>
            </tr>
        `;
    }).join("");
};

window.renderProductsTable = () => {
    const tbody = document.getElementById("productsTableBody");
    if (!tbody) return;
    const kw = (document.getElementById("productSearchInput")?.value || "").toLowerCase().trim();
    const filtered = productsList.filter((p) => `${p.id} ${p.name} ${p.type}`.toLowerCase().includes(kw));

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">Không có sản phẩm phù hợp.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((p) => `
        <tr>
            <td style="font-family:var(--font-mono);">#${p.id}</td>
            <td><b>${p.name}</b></td>
            <td><span class="tag-pill">${p.type || ""}</span></td>
            <td><input class="inline-num" type="number" value="${p.price || 0}" onchange="window.updateProductField('${p.id}', 'price', this.value)"></td>
            <td><input class="inline-num" style="width:76px;" type="number" value="${p.quantity || 0}" onchange="window.updateProductField('${p.id}', 'quantity', this.value)"></td>
        </tr>
    `).join("");
};

window.updateProductField = async (id, field, val) => {
    const numVal = Number(val) || 0;
    // Cập nhật 2 chiều: vừa Firebase vừa Google Sheet (Products)
    try {
        await update(ref(db, `products/${id}`), { [field]: numVal }).catch(() => {});
        await fetch(APPS_SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "updateProduct", id, field, value: numVal })
        });
        showToast(`Đã lưu #${id} (${field}: ${numVal}) vào Sheet & Firebase`);
    } catch (e) {
        showToast("Lỗi đồng bộ sản phẩm: " + e.message);
    }
};

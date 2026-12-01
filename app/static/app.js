let token = localStorage.getItem("lava_token") || "";
let userEmail = localStorage.getItem("lava_email") || "";
let authMode = "login";
let products = [];
let cartItems = [];
let orderTab = "active";
let cachedOrders = [];
let selectedProduct = null;
let modalQty = 1;

function toast(msg) {
  const box = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function authHeaders() {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function updateAuthUI() {
  const statusEl = document.getElementById("userStatus");
  const btnAuth = document.getElementById("btnAuth");
  const btnAdmin = document.getElementById("btnAdmin");

  if (!token) {
    statusEl.textContent = "Гость (войдите для заказа)";
    btnAuth.textContent = "Войти";
    btnAuth.onclick = () => openModal("authModal");
    if (btnAdmin) btnAdmin.style.display = "none";
    return;
  }

  statusEl.textContent = `🔥 ${userEmail}`;
  btnAuth.textContent = "Выйти";
  btnAuth.onclick = logout;

  try {
    const res = await fetch("/auth/me", { headers: authHeaders() });
    if (res.ok) {
      const me = await res.json();
      if (btnAdmin) btnAdmin.style.display = me.is_admin ? "inline-flex" : "none";
    }
  } catch (_) {}
}

function logout() {
  token = "";
  userEmail = "";
  cartItems = [];
  localStorage.removeItem("lava_token");
  localStorage.removeItem("lava_email");
  updateAuthUI();
  document.getElementById("cartCount").textContent = "0";
  renderProducts();
  toast("Вы вышли из аккаунта");
}

function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("tabLogin").classList.toggle("active", mode === "login");
  document.getElementById("tabRegister").classList.toggle("active", mode === "register");
  document.getElementById("authTitle").textContent = mode === "login" ? "Вход в LavaMarket" : "Регистрация";
  document.getElementById("authSubmit").textContent = mode === "login" ? "Войти" : "Создать аккаунт";
}

async function handleAuth(e) {
  e.preventDefault();
  const email = document.getElementById("authEmail").value;
  const password = document.getElementById("authPassword").value;

  if (authMode === "register") {
    const res = await fetch("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) return toast(`Ошибка: ${data.detail || "не удалось зарегистрироваться"}`);
    toast("Аккаунт создан! Выполняем вход...");
  }

  const formData = new URLSearchParams();
  formData.append("username", email);
  formData.append("password", password);

  const loginRes = await fetch("/auth/login", { method: "POST", body: formData });
  const loginData = await loginRes.json();
  if (!loginRes.ok) return toast(`Ошибка входа: ${loginData.detail}`);

  token = loginData.access_token;
  userEmail = email;
  localStorage.setItem("lava_token", token);
  localStorage.setItem("lava_email", email);
  await updateAuthUI();
  closeModal("authModal");
  await loadCart();
  toast("Добро пожаловать в LavaMarket! 🌋");
}

async function loadProducts() {
  const res = await fetch("/products/");
  products = await res.json();
  renderProducts();
}

let currentCategory = "all";

const CATEGORY_LABELS = {
  pizza: "🍕 Пицца",
  rolls: "🍣 Роллы",
  drinks: "🥤 Напитки",
  snacks: "🍟 Закуски",
};

function setCategory(cat, btn) {
  currentCategory = cat;
  document.querySelectorAll(".cat-pill").forEach((el) => el.classList.remove("active"));
  if (btn) btn.classList.add("active");
  renderProducts();
}

function renderProducts() {
  const q = document.getElementById("searchInput").value.toLowerCase();
  const grid = document.getElementById("productsGrid");
  const filtered = products.filter((p) => {
    const matchName = p.name.toLowerCase().includes(q);
    const matchCat = currentCategory === "all" || p.category === currentCategory;
    return matchName && matchCat;
  });

  if (!filtered.length) {
    grid.innerHTML = `<p style="color:var(--muted)">В меню пока пусто.</p>`;
    return;
  }

  grid.innerHTML = filtered.map((p) => {
    const imgSrc = p.image_url || `/static/images/product-${p.id}.webp`;
    const inCart = cartItems.find((item) => item.product_id === p.id);
    let actionHTML = "";

    if (p.stock_quantity < 1) {
      actionHTML = `<button class="btn btn-lava" disabled>Закончилось</button>`;
    } else if (inCart) {
      actionHTML = `
        <div class="qty-control" onclick="event.stopPropagation()">
          <button onclick="changeCartQty(${p.id}, -1)">−</button>
          <span>${inCart.quantity}</span>
          <button onclick="changeCartQty(${p.id}, 1)">+</button>
        </div>
      `;
    } else {
      actionHTML = `
        <button class="btn btn-lava" onclick="event.stopPropagation(); addToCart(${p.id}, 1)">
          + В корзину
        </button>
      `;
    }

    return `
      <div class="card" onclick="openProductModal(${p.id})">
        <div class="card-img">
          <img src="${imgSrc}" alt="${p.name}" onerror="this.style.display='none'; this.parentElement.insertAdjacentHTML('beforeend', '🍕')" />
          <span class="stock-tag">Остаток: ${p.stock_quantity} шт.</span>
        </div>
        <div class="card-body">
          <div class="card-title">${p.name}</div>
          <div class="card-hint">Нажмите для подробностей</div>
          <div class="card-bottom">
            <span class="price">${p.price} ₽</span>
            ${actionHTML}
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function openProductModal(productId) {
  selectedProduct = products.find((p) => p.id === productId);
  if (!selectedProduct) return;

  modalQty = 1;
  document.getElementById("modalProdName").textContent = selectedProduct.name;
  document.getElementById("modalProdStock").textContent = `В наличии: ${selectedProduct.stock_quantity} шт.`;
  document.querySelector(".modal-prod-desc").textContent =
    selectedProduct.description || "Фирменное блюдо LavaMarket, приготовленное на раскалённом вулканическом камне.";

  const imgBox = document.getElementById("modalProdImg");
  const imgSrc = selectedProduct.image_url || `/static/images/product-${selectedProduct.id}.webp`;
  imgBox.innerHTML = `<img src="${imgSrc}" alt="${selectedProduct.name}" onerror="this.style.display='none'; this.parentElement.textContent='🍕'" />`;

  updateProductModalUI();
  openModal("productModal");
}

function changeModalQty(delta) {
  if (!selectedProduct) return;
  const next = modalQty + delta;
  if (next < 1) return;
  if (next > selectedProduct.stock_quantity) {
    return toast(`На складе доступно только ${selectedProduct.stock_quantity} шт.`);
  }
  modalQty = next;
  updateProductModalUI();
}

function updateProductModalUI() {
  document.getElementById("modalQtyValue").textContent = modalQty;
  const btn = document.getElementById("modalAddBtn");
  if (selectedProduct.stock_quantity < 1) {
    btn.disabled = true;
    btn.textContent = "Нет в наличии";
  } else {
    btn.disabled = false;
    btn.textContent = `+ В корзину • ${selectedProduct.price * modalQty} ₽`;
    btn.onclick = async () => {
      await addToCart(selectedProduct.id, modalQty);
      closeModal("productModal");
    };
  }
}

async function addToCart(productId, quantity = 1) {
  if (!token) return openModal("authModal");
  const res = await fetch("/cart/items", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ product_id: productId, quantity }),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка: ${data.detail}`);
  toast(`В корзине: ${data.product.name} (${data.quantity} шт.)`);
  await loadCart();
}

async function changeCartQty(productId, delta) {
  if (!token) return openModal("authModal");
  const existing = cartItems.find((i) => i.product_id === productId);
  if (!existing) return;

  if (delta > 0) return addToCart(productId, 1);
  if (existing.quantity <= 1) return removeCartItem(existing.id);

  await fetch(`/cart/items/${existing.id}`, { method: "DELETE", headers: authHeaders() });
  await fetch("/cart/items", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ product_id: productId, quantity: existing.quantity - 1 }),
  });
  await loadCart();
}

async function loadCart() {
  if (!token) {
    cartItems = [];
    renderProducts();
    return;
  }
  const res = await fetch("/cart/", { headers: authHeaders() });
  if (!res.ok) return;
  cartItems = await res.json();

  let count = 0;
  let total = 0;
  const box = document.getElementById("cartItems");

  if (!cartItems.length) {
    box.innerHTML = `<p style="color:var(--muted)">Корзина пуста. Выберите что-нибудь горячее!</p>`;
  } else {
    box.innerHTML = cartItems.map((i) => {
      count += i.quantity;
      total += i.product.price * i.quantity;
      return `
        <div class="cart-item">
          <div>
            <strong>${i.product.name}</strong>
            <div style="color:var(--muted); font-size:0.85rem">${i.product.price * i.quantity} ₽</div>
          </div>
          <div class="qty-control">
            <button onclick="changeCartQty(${i.product_id}, -1)">−</button>
            <span>${i.quantity}</span>
            <button onclick="changeCartQty(${i.product_id}, 1)">+</button>
          </div>
        </div>
      `;
    }).join("");
  }

  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = `${total} ₽`;
  renderProducts();
}

async function removeCartItem(itemId) {
  const res = await fetch(`/cart/items/${itemId}`, { method: "DELETE", headers: authHeaders() });
  if (res.ok) {
    toast("Позиция убрана из корзины");
    await loadCart();
  }
}

async function checkout() {
  if (!token) return openModal("authModal");
  const res = await fetch("/orders/", { method: "POST", headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка заказа: ${data.detail}`);
  toast(`Заказ #${data.id} оформлен на сумму ${data.total_price} ₽! 🔥`);
  toggleCart();
  await loadCart();
  await loadProducts();
}

/* Функции панели администратора */
async function adminCreateProduct(e) {
  e.preventDefault();
  if (!token) return toast("Войдите под аккаунтом админа");
  const payload = {
  name: document.getElementById("prodName").value,
  description: document.getElementById("prodDesc").value.trim() || null,
  price: parseFloat(document.getElementById("prodPrice").value),
  stock_quantity: parseInt(document.getElementById("prodStock").value, 10),
};
  const res = await fetch("/products/", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка (${res.status}): ${data.detail}`);
  toast(`Товар "${data.name}" добавлен!`);
  e.target.reset();
  await loadProducts();
  renderAdminProducts();
}

async function adminUpdateOrder(e) {
  e.preventDefault();
  if (!token) return toast("Войдите под аккаунтом админа");
  const orderId = document.getElementById("updOrderId").value;
  const status = document.getElementById("updOrderStatus").value;
  const res = await fetch(`/orders/${orderId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка (${res.status}): ${data.detail}`);
  toast(`Статус заказа #${orderId} изменён на ${status}`);
}

async function adminDeleteProduct(productId) {
  if (!token) return toast("Войдите под аккаунтом админа");
  const res = await fetch(`/products/${productId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) return toast(`Нельзя удалить товар (${res.status}) — возможно, он уже есть в заказах`);
  toast(`Товар #${productId} удалён`);
  await loadProducts();
  renderAdminProducts();
}

let editingProductId = null;

function startEditProduct(productId) {
  const p = products.find((item) => item.id === productId);
  if (!p) return;

  editingProductId = productId;
  document.getElementById("adminFormTitle").textContent = `Редактирование #${p.id}: ${p.name}`;
  document.getElementById("prodName").value = p.name;
  document.getElementById("prodCategory").value = p.category || "pizza";
  document.getElementById("prodDesc").value = p.description || "";
  document.getElementById("prodPrice").value = p.price;
  document.getElementById("prodStock").value = p.stock_quantity;
  document.getElementById("prodImageUrl").value = p.image_url || "";

  document.getElementById("adminFormBtn").textContent = "💾 Сохранить";
  document.getElementById("adminCancelEditBtn").style.display = "inline-flex";
  loadAdminGallery();
}

function cancelEditProduct() {
  editingProductId = null;
  document.getElementById("adminFormTitle").textContent = "Добавить блюдо в меню";
  document.getElementById("prodName").value = "";
  document.getElementById("prodCategory").value = "pizza";
  document.getElementById("prodDesc").value = "";
  document.getElementById("prodPrice").value = "";
  document.getElementById("prodStock").value = "";
  document.getElementById("prodImageUrl").value = "";
  const f = document.getElementById("prodImage");
  if (f) f.value = "";

  document.getElementById("adminFormBtn").textContent = "+ Создать товар";
  document.getElementById("adminCancelEditBtn").style.display = "none";
  loadAdminGallery();
}

async function adminSaveProduct(e) {
  e.preventDefault();
  if (!token) return toast("Войдите под аккаунтом админа");

  const payload = {
    name: document.getElementById("prodName").value,
    description: document.getElementById("prodDesc").value.trim() || null,
    price: parseFloat(document.getElementById("prodPrice").value),
    stock_quantity: parseInt(document.getElementById("prodStock").value, 10),
    category: document.getElementById("prodCategory").value,
    image_url: document.getElementById("prodImageUrl").value || null,
  };

  const url = editingProductId ? `/products/${editingProductId}` : "/products/";
  const method = editingProductId ? "PATCH" : "POST";

  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка (${res.status}): ${data.detail}`);

  const fileInput = document.getElementById("prodImage");
  if (fileInput && fileInput.files.length > 0) {
    const imgForm = new FormData();
    imgForm.append("file", fileInput.files[0]);
    const imgRes = await fetch(`/products/${data.id}/image`, {
      method: "POST",
      headers: authHeaders(),
      body: imgForm,
    });
    if (!imgRes.ok) toast("Товар сохранён, но фото не удалось загрузить");
  }

  toast(editingProductId ? `Товар "${data.name}" обновлён!` : `Товар "${data.name}" добавлен!`);
  cancelEditProduct();
  await loadProducts();
  renderAdminProducts();
}

function renderAdminProducts() {
  const box = document.getElementById("adminProductsList");
  if (!box) return;
  box.innerHTML = products.map((p) => `
    <div class="cart-item">
      <span><strong>#${p.id}</strong> ${p.name} — ${p.price} ₽ (${p.stock_quantity} шт.)</span>
      <div style="display:flex; gap:6px;">
        <button class="btn btn-ghost" onclick="startEditProduct(${p.id})">✏️ Изменить</button>
        <button class="btn btn-ghost" onclick="adminDeleteProduct(${p.id})">🗑️</button>
      </div>
    </div>
  `).join("");
}

function setOrderTab(tab) {
  orderTab = tab;
  document.getElementById("tabActiveOrders").classList.toggle("active", tab === "active");
  document.getElementById("tabArchiveOrders").classList.toggle("active", tab === "archive");
  renderOrders();
}

async function loadOrders() {
  if (!token) return toast("Сначала войдите в аккаунт");
  const res = await fetch("/orders/", { headers: authHeaders() });
  cachedOrders = await res.json();
  renderOrders();
}

function renderOrders() {
  const box = document.getElementById("ordersList");
  const filtered = cachedOrders.filter((o) =>
    orderTab === "active"
      ? ["created", "paid", "cooking"].includes(o.status)
      : ["delivered", "cancelled"].includes(o.status)
  );

  if (!filtered.length) {
    box.innerHTML = `<p style="color:var(--muted)">${
      orderTab === "active" ? "Активных заказов сейчас нет." : "Архив заказов пуст."
    }</p>`;
    return;
  }

  box.innerHTML = filtered.map((o) => `
    <div class="order-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong>Заказ #${o.id}</strong>
        <span class="${o.status === "paid" ? "status-paid" : ""}" style="color:var(--lava-2); font-weight:700;">
          ${o.status === "paid" ? "✓ ОПЛАЧЕН" : o.status.toUpperCase()}
        </span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <span style="color:var(--muted); font-size:0.85rem;">Позиций: ${o.items.length} • Сумма: <strong>${o.total_price} ₽</strong></span>
        <div style="display:flex; gap:6px;">
          ${o.status === "created" ? `<button class="btn btn-lava" onclick="startPayment(${o.id})">💳 Оплатить</button>` : ""}
          ${o.status === "created" ? `<button class="btn btn-ghost" onclick="cancelOrder(${o.id})">✕ Отменить</button>` : ""}
        </div>
      </div>
    </div>
  `).join("");
}

let activePayment = null;

async function startPayment(orderId) {
  if (!token) return toast("Сначала войдите в аккаунт");

  const res = await fetch("/payments/", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ order_id: orderId }),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка создания платежа: ${data.detail}`);

  activePayment = data;
  document.getElementById("lpOrderId").textContent = `#${data.order_id}`;
  document.getElementById("lpExternalId").textContent = data.external_id;
  document.getElementById("lpAmount").textContent = `${data.amount} ₽`;
  document.getElementById("lpSuccessBtn").textContent = `✅ Оплатить ${data.amount} ₽`;

  closeModal("ordersModal");
  openModal("lavapayModal");
}

async function simulateLavaPay(status) {
  if (!activePayment) return;

  // В реальном продакшене этот запрос отправляет сервер банка со своего бэкенда,
  // поэтому секретный ключ хранится только на сервере, а не в браузере.
  const res = await fetch("/payments/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-Secret": "super-secret-lavapay-key-2026",
    },
    body: JSON.stringify({
      external_id: activePayment.external_id,
      status,
    }),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка шлюза: ${data.detail}`);

  closeModal("lavapayModal");
  if (status === "succeeded") {
    toast(`Оплата прошла! Заказ #${activePayment.order_id} переведён в статус PAID 🌋`);
  } else {
    toast(`Платёж отклонён банком. Вы можете попробовать оплатить заказ ещё раз.`);
  }
  activePayment = null;
  await loadOrders();
  openModal("ordersModal");
}

async function cancelOrder(orderId) {
  const res = await fetch(`/orders/${orderId}/cancel`, {
    method: "PATCH",
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка: ${data.detail}`);
  toast(`Заказ #${orderId} отменён, товары вернулись на склад`);
  await loadOrders();
  await loadProducts();
}

function toggleCart() {
  document.getElementById("cartDrawer").classList.toggle("open");
  document.getElementById("cartBackdrop").classList.toggle("open");
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
  if (id === "ordersModal") loadOrders();
  if (id === "adminModal") renderAdminProducts();
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

function spawnEmbers() {
  const box = document.getElementById("embers");
  if (!box) return;
  for (let i = 0; i < 28; i++) {
    const e = document.createElement("span");
    e.className = "ember";
    e.style.left = `${Math.random() * 100}%`;
    e.style.animationDuration = `${3 + Math.random() * 4}s`;
    e.style.animationDelay = `${Math.random() * 5}s`;
    const size = 3 + Math.random() * 5;
    e.style.width = `${size}px`;
    e.style.height = `${size}px`;
    box.appendChild(e);
  }
}

async function loadAdminGallery() {
  const box = document.getElementById("adminImageGallery");
  if (!box || !token) return;
  const res = await fetch("/products/images/library", { headers: authHeaders() });
  if (!res.ok) return;
  const urls = await res.json();
  const selectedUrl = document.getElementById("prodImageUrl").value;

  box.innerHTML = urls.map((url) => `
    <img src="${url}" onclick="pickGalleryImage('${url}')"
         style="width:46px; height:46px; object-fit:cover; border-radius:8px; cursor:pointer;
                border:2px solid ${selectedUrl === url ? "var(--lava-1)" : "transparent"};"
         title="Выбрать это фото" />
  `).join("");
}

function pickGalleryImage(url) {
  document.getElementById("prodImageUrl").value = url;
  document.getElementById("prodImage").value = "";
  loadAdminGallery();
  toast("Фото выбрано из галереи");
}

function switchAdminTab(tab) {
  const isMenu = tab === "menu";
  document.getElementById("adminTabMenu").style.display = isMenu ? "block" : "none";
  document.getElementById("adminTabOrders").style.display = isMenu ? "none" : "block";

  document.getElementById("tabBtnMenu").className = isMenu ? "btn btn-lava" : "btn btn-ghost";
  document.getElementById("tabBtnOrders").className = !isMenu ? "btn btn-lava" : "btn btn-ghost";

  if (!isMenu) loadAdminOrders();
}

async function loadAdminOrders() {
  const box = document.getElementById("adminOrdersList");
  if (!box || !token) return;

  const res = await fetch("/orders/all", { headers: authHeaders() });
  if (!res.ok) {
    box.innerHTML = `<p style="color:var(--muted)">Не удалось загрузить заказы</p>`;
    return;
  }
  const orders = await res.json();
  if (!orders.length) {
    box.innerHTML = `<p style="color:var(--muted)">Заказов пока нет.</p>`;
    return;
  }

  const labels = {
    created: "🕒 Новый (не оплачен)",
    paid: "💳 Оплачен",
    cooking: "🔥 Готовится",
    delivered: "✅ Доставлен",
    cancelled: "❌ Отменён",
  };

  box.innerHTML = orders.map((o) => `
    <div class="order-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong>Заказ #${o.id} (Клиент #${o.user_id})</strong>
        <span style="color:var(--lava-2); font-weight:700;">${labels[o.status] || o.status}</span>
      </div>
      <div style="color:var(--muted); font-size:0.85rem; margin-bottom:10px;">
        Позиций: ${o.items.length} • Сумма: <strong>${o.total_price} ₽</strong>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        ${o.status === "paid" ? `<button class="btn btn-lava" onclick="adminChangeOrderStatus(${o.id}, 'cooking')">🔥 В готовку</button>` : ""}
        ${o.status === "cooking" ? `<button class="btn btn-lava" onclick="adminChangeOrderStatus(${o.id}, 'delivered')">🛵 Доставлен</button>` : ""}
        ${!["delivered", "cancelled"].includes(o.status) ? `<button class="btn btn-ghost" onclick="adminChangeOrderStatus(${o.id}, 'cancelled')">✕ Отменить</button>` : ""}
      </div>
    </div>
  `).join("");
}

async function adminChangeOrderStatus(orderId, newStatus) {
  const res = await fetch(`/orders/${orderId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ status: newStatus }),
  });
  const data = await res.json();
  if (!res.ok) return toast(`Ошибка: ${data.detail}`);

  toast(`Статус заказа #${orderId} изменён на «${newStatus}»`);
  await loadAdminOrders();
  await loadProducts();
}

// === Интерактивный свет за курсором и 3D-наклон карточек ===
document.addEventListener("mousemove", (e) => {
  document.body.style.setProperty("--mouse-x", `${e.clientX}px`);
  document.body.style.setProperty("--mouse-y", `${e.clientY}px`);

  const card = e.target.closest(".product-card, .card, .menu-card");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width - 0.5;
  const y = (e.clientY - rect.top) / rect.height - 0.5;
  card.style.transform = `perspective(700px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateY(-6px)`;
});

document.addEventListener("mouseout", (e) => {
  const card = e.target.closest(".product-card, .card, .menu-card");
  if (card) card.style.transform = "";
});

spawnEmbers();
updateAuthUI();
loadProducts();
loadCart();


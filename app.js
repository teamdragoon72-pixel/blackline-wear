
// =====================================
// BLACK LINE WEAR - Storefront
// Dynamic products + multi-image gallery
// =====================================

const AFFILIATE_STORAGE_KEY = "blw_affiliate_code";

let products = [];
let cart = [];

const money = n =>
  `${Number(n || 0).toLocaleString("en-US")} جنيه`;

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));

function parseArray(value) {
  if (Array.isArray(value)) return value;

  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// =====================================
// Gallery styles
// =====================================

(function addGalleryStyles() {
  if (document.getElementById("blw-gallery-styles")) return;

  const style = document.createElement("style");
  style.id = "blw-gallery-styles";

  style.textContent = `
    .blw-product-gallery {
      width: 100%;
      margin-bottom: 12px;
    }

    .blw-gallery-main {
      width: 100%;
      aspect-ratio: 4 / 5;
      overflow: hidden;
      border-radius: 12px;
      background: #171717;
    }

    .blw-gallery-main img {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
      transition: opacity .2s ease;
    }

    .blw-gallery-thumbs {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding: 9px 2px 4px;
      scrollbar-width: thin;
    }

    .blw-gallery-thumb {
      flex: 0 0 58px;
      width: 58px;
      height: 68px;
      padding: 0;
      margin: 0;
      border: 2px solid transparent;
      border-radius: 8px;
      overflow: hidden;
      background: #222;
      cursor: pointer;
    }

    .blw-gallery-thumb.active {
      border-color: #fff;
    }

    .blw-gallery-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .blw-gallery-count {
      color: #aaa;
      font-size: 12px;
      text-align: center;
      margin-top: 3px;
    }

    .blw-gallery-thumb:focus-visible {
      outline: 2px solid white;
      outline-offset: 2px;
    }
  `;

  document.head.appendChild(style);
})();

// =====================================
// Affiliate tracking
// =====================================

function captureAffiliateCode() {
  try {
    const code = (
      new URLSearchParams(window.location.search).get("ref") || ""
    ).trim().toUpperCase();

    if (/^BL[A-F0-9]{12}$/.test(code)) {
      localStorage.setItem(AFFILIATE_STORAGE_KEY, code);
    }
  } catch (error) {
    console.error("Affiliate tracking error:", error);
  }
}

function getAffiliateCode() {
  try {
    return localStorage.getItem(AFFILIATE_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

captureAffiliateCode();

// =====================================
// Products and image gallery
// =====================================

function getProduct(id) {
  return products.find(p => Number(p.id) === Number(id));
}

function getProductImages(product) {
  const savedImages = parseArray(product.images);

  const allImages = [
    product.main_image,
    ...savedImages
  ]
    .map(url => String(url || "").trim())
    .filter(Boolean);

  // Remove duplicate image URLs and limit to 8 images
  return [...new Set(allImages)].slice(0, 8);
}

function changeProductGalleryImage(productId, imageIndex) {
  const product = getProduct(productId);
  if (!product) return;

  const images = getProductImages(product);
  const index = Number(imageIndex);

  if (!Number.isInteger(index) || !images[index]) return;

  const mainImage = document.getElementById(
    `gallery-main-${productId}`
  );

  const thumbs = document.querySelectorAll(
    `[data-gallery-product="${productId}"]`
  );

  if (!mainImage) return;

  mainImage.src = images[index];

  thumbs.forEach((thumb, i) => {
    thumb.classList.toggle("active", i === index);
    thumb.setAttribute(
      "aria-pressed",
      i === index ? "true" : "false"
    );
  });
}

// Make the function available to thumbnail buttons
window.changeProductGalleryImage = changeProductGalleryImage;

function renderProductGallery(product) {
  const images = getProductImages(product);

  if (!images.length) {
    return `
      <div class="product-art">
        ${escapeHtml(product.name)}
      </div>
    `;
  }

  const mainImage = images[0];

  const thumbnails = images.length > 1
    ? `
      <div class="blw-gallery-thumbs">
        ${images.map((url, index) => `
          <button
            type="button"
            class="blw-gallery-thumb ${index === 0 ? "active" : ""}"
            data-gallery-product="${Number(product.id)}"
            aria-label="عرض الصورة ${index + 1}"
            aria-pressed="${index === 0 ? "true" : "false"}"
            onclick="changeProductGalleryImage(${Number(product.id)}, ${index})"
          >
            <img
              src="${escapeHtml(url)}"
              alt="${escapeHtml(product.name)} - صورة ${index + 1}"
              loading="lazy"
            >
          </button>
        `).join("")}
      </div>
      <div class="blw-gallery-count">
        ${images.length} صور للمنتج
      </div>
    `
    : "";

  return `
    <div class="blw-product-gallery">
      <div class="blw-gallery-main">
        <img
          id="gallery-main-${Number(product.id)}"
          src="${escapeHtml(mainImage)}"
          alt="${escapeHtml(product.name)}"
          loading="lazy"
        >
      </div>
      ${thumbnails}
    </div>
  `;
}

// =====================================
// Render products
// =====================================

function renderProducts() {
  for (const category of ["men", "women"]) {
    const box = document.getElementById(category + "Products");

    if (!box) continue;

    const group = products.filter(
      p => String(p.category || "").toLowerCase() === category
    );

    if (!group.length) {
      box.innerHTML =
        '<p class="empty">لا توجد منتجات متاحة في هذا القسم حاليًا.</p>';
      continue;
    }

    box.innerHTML = group.map(product => {
      const sizes = parseArray(product.sizes);
      const colors = parseArray(product.colors);

      const sizeOptions = sizes.map(size => `
        <option value="${escapeHtml(size)}">
          ${escapeHtml(size)}
        </option>
      `).join("");

      const colorOptions = colors.map(color => `
        <option value="${escapeHtml(color)}">
          ${escapeHtml(color)}
        </option>
      `).join("");

      return `
        <article class="product">

          ${renderProductGallery(product)}

          <h3>${escapeHtml(product.name)}</h3>

          ${
            product.description
              ? `<p>${escapeHtml(product.description)}</p>`
              : ""
          }

          <label for="size-${product.id}">المقاس</label>

          <select
            id="size-${product.id}"
            ${sizes.length ? "" : "disabled"}
          >
            <option value="">
              ${sizes.length ? "اختر المقاس" : "لا توجد مقاسات"}
            </option>
            ${sizeOptions}
          </select>

          <label for="color-${product.id}">اللون</label>

          <select
            id="color-${product.id}"
            ${colors.length ? "" : "disabled"}
          >
            <option value="">
              ${colors.length ? "اختر اللون" : "لا توجد ألوان"}
            </option>
            ${colorOptions}
          </select>

          <div class="product-foot">
            <strong>${money(product.price)}</strong>

            <button
              onclick="addToCart(${Number(product.id)})"
              ${(!sizes.length || !colors.length) ? "disabled" : ""}
            >
              أضف للسلة +
            </button>
          </div>

        </article>
      `;
    }).join("");
  }
}

// =====================================
// Load products from database
// =====================================

async function loadProducts() {
  for (const category of ["men", "women"]) {
    const box = document.getElementById(category + "Products");

    if (box) {
      box.innerHTML =
        '<p class="empty">جاري تحميل المنتجات...</p>';
    }
  }

  try {
    const response = await fetch("/api/products", {
      cache: "no-store"
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "تعذر تحميل المنتجات");
    }

    products = (result.products || []).map(product => ({
      ...product,
      id: Number(product.id),
      price: Number(product.price),
      sizes: parseArray(product.sizes),
      colors: parseArray(product.colors),
      images: parseArray(product.images)
    })).filter(product =>
      Number.isFinite(product.id) && product.price > 0
    );

    renderProducts();
    renderCart();

  } catch (error) {
    console.error("Products loading error:", error);

    for (const category of ["men", "women"]) {
      const box = document.getElementById(category + "Products");

      if (box) {
        box.innerHTML = `
          <p class="empty">
            ${escapeHtml(error.message)}. حاول تحديث الصفحة.
          </p>
        `;
      }
    }
  }
}

// =====================================
// Shopping cart
// =====================================

function addToCart(id) {
  const product = getProduct(id);

  if (!product) {
    alert("المنتج غير متاح");
    return;
  }

  const size =
    document.getElementById(`size-${id}`)?.value || "";

  const color =
    document.getElementById(`color-${id}`)?.value || "";

  if (
    !product.sizes.includes(size) ||
    !product.colors.includes(color)
  ) {
    alert("من فضلك اختر مقاس ولون متاحين أولًا");
    return;
  }

  const existing = cart.find(item =>
    item.id === id &&
    item.size === size &&
    item.color === color
  );

  if (existing) {
    existing.qty++;
  } else {
    cart.push({
      id,
      qty: 1,
      size,
      color
    });
  }

  renderCart();
}

function removeFromCart(index) {
  cart.splice(index, 1);
  renderCart();
}

function cartSubtotal() {
  return cart.reduce((sum, item) => {
    return sum +
      (getProduct(item.id)?.price || 0) * item.qty;
  }, 0);
}

function renderCart() {
  const countBox = document.getElementById("cartCount");
  const totalBox = document.getElementById("cartTotal");
  const itemsBox = document.getElementById("cartItems");

  if (countBox) {
    countBox.textContent = cart.reduce(
      (sum, item) => sum + item.qty,
      0
    );
  }

  if (totalBox) {
    totalBox.textContent = money(cartSubtotal());
  }

  if (!itemsBox) return;

  itemsBox.innerHTML = cart.length
    ? cart.map((item, index) => {
        const product = getProduct(item.id);

        if (!product) return "";

        return `
          <div class="cart-line">
            <div>
              ${escapeHtml(product.name)}
              <br>
              <small>
                المقاس: ${escapeHtml(item.size)}
                <br>
                اللون: ${escapeHtml(item.color)}
                <br>
                ${item.qty} × ${money(product.price)}
              </small>
            </div>

            <button onclick="removeFromCart(${index})">
              حذف
            </button>
          </div>
        `;
      }).join("")
    : '<p class="empty">السلة فارغة حاليًا.</p>';
}

// =====================================
// Cart panel
// =====================================

const panel = document.getElementById("cartPanel");
const overlay = document.getElementById("overlay");

function openCart() {
  panel?.classList.add("open");
  overlay?.classList.add("open");
}

function closeCart() {
  panel?.classList.remove("open");
  overlay?.classList.remove("open");
}

document.getElementById("openCart")
  ?.addEventListener("click", openCart);

document.getElementById("closeCart")
  ?.addEventListener("click", closeCart);

overlay?.addEventListener("click", closeCart);

// =====================================
// Checkout
// =====================================

const dialog = document.getElementById("orderDialog");

document.getElementById("checkout")
  ?.addEventListener("click", () => {
    if (!cart.length) {
      alert("السلة فارغة");
      return;
    }

    closeCart();
    dialog?.showModal();
  });

document.getElementById("closeDialog")
  ?.addEventListener("click", () => dialog?.close());

document.getElementById("orderForm")
  ?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!cart.length) {
      alert("السلة فارغة");
      return;
    }

    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');

    button.disabled = true;
    button.textContent = "جارٍ إرسال الطلب...";

    try {
      const formData = Object.fromEntries(
        new FormData(form).entries()
      );

      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...formData,
          affiliateCode: getAffiliateCode(),
          items: cart.map(item => ({
            id: item.id,
            qty: item.qty,
            size: item.size,
            color: item.color
          }))
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.details
            ? `${result.error} — ${result.details}`
            : result.error || "تعذر إرسال الطلب"
        );
      }

      alert(
        "تم تسجيل طلبك بنجاح. رقم الطلب: " +
        result.orderId
      );

      cart = [];
      renderCart();
      form.reset();
      dialog.close();

    } catch (error) {
      alert(error.message || "حدث خطأ أثناء إرسال الطلب");

    } finally {
      button.disabled = false;
      button.textContent = "تأكيد الطلب";
    }
  });

// =====================================
// Start storefront
// =====================================

loadProducts();

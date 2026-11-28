
const DB_BINDING = "blackline-wear-orders";

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function parseArray(value) {
  if (Array.isArray(value)) return value;

  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function text(value) {
  return value == null ? "" : String(value);
}

export async function onRequestGet({ env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({
        success: false,
        error: `D1 binding "${DB_BINDING}" غير موجود`
      }, 500);
    }

    // معرفة الأعمدة الموجودة فعلًا في جدول المنتجات
    const schema = await db
      .prepare("PRAGMA table_info(products)")
      .all();

    const columns = new Set(
      (schema.results || []).map(column => column.name)
    );

    if (!columns.size) {
      return json({
        success: false,
        error: "جدول products غير موجود أو لا يحتوي على أعمدة"
      }, 500);
    }

    // الأعمدة الأساسية فقط لا يمكن الاستغناء عنها
    const required = ["id", "name", "price"];
    const missing = required.filter(name => !columns.has(name));

    if (missing.length) {
      return json({
        success: false,
        error: "أعمدة أساسية ناقصة في جدول المنتجات",
        details: missing.join(", ")
      }, 500);
    }

    // قراءة المنتجات بدون افتراض وجود أعمدة اختيارية
    const result = await db.prepare(`
      SELECT *
      FROM products
      ORDER BY id DESC
    `).all();

    let products = result.results || [];

    // إظهار المنتجات النشطة فقط إذا كان العمود موجودًا
    if (columns.has("is_active")) {
      products = products.filter(
        product => Number(product.is_active) !== 0
      );
    }

    products = products.map(product => {
      const images = parseArray(product.images);

      const mainImage = text(
        product.main_image ||
        product.image_url ||
        product.image
      ).trim();

      if (mainImage && !images.includes(mainImage)) {
        images.unshift(mainImage);
      }

      return {
        id: product.id,
        name: text(product.name),
        description: text(product.description),
        price: Number(product.price || 0),

        // لو العمود مش موجود نرجع قيمة فارغة بدل ما يحصل خطأ
        category: text(product.category),

        sizes: parseArray(product.sizes),
        colors: parseArray(product.colors),
        images,

        main_image: mainImage || images[0] || "",

        is_active: columns.has("is_active")
          ? Number(product.is_active)
          : 1
      };
    });

    return json({
      success: true,
      products
    });

  } catch (error) {
    console.error("Public products API error:", error);

    return json({
      success: false,
      error: "حدث خطأ أثناء تحميل المنتجات",
      details: error.message || "Unknown error"
    }, 500);
  }
}

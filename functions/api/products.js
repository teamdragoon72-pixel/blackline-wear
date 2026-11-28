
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
  if (Array.isArray(value)) {
    return value;
  }

  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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

    const result = await db.prepare(`
      SELECT
        id,
        name,
        description,
        price,
        category,
        sizes,
        colors,
        images,
        main_image,
        is_active
      FROM products
      WHERE is_active = 1
      ORDER BY id DESC
    `).all();

    const products = (result.results || []).map(product => {
      const images = parseArray(product.images);
      const mainImage = String(product.main_image || "").trim();

      // لو الصورة الرئيسية مش موجودة داخل قائمة الصور نضيفها
      if (mainImage && !images.includes(mainImage)) {
        images.unshift(mainImage);
      }

      return {
        id: product.id,
        name: product.name || "",
        description: product.description || "",
        price: Number(product.price || 0),
        category: product.category || "",
        sizes: parseArray(product.sizes),
        colors: parseArray(product.colors),
        images,
        main_image: mainImage || images[0] || "",
        is_active: Number(product.is_active)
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

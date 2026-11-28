
const DB_BINDING = "blackline-wear-orders";

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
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

async function getDatabase(env) {
  const db = env[DB_BINDING];

  if (!db) {
    const error = new Error(
      `D1 binding "${DB_BINDING}" غير موجود`
    );

    error.status = 500;
    throw error;
  }

  return db;
}

async function getProductColumns(db) {
  const result = await db
    .prepare("PRAGMA table_info(products)")
    .all();

  const columns = new Set(
    (result.results || []).map(column => column.name)
  );

  if (!columns.size) {
    const error = new Error(
      "جدول products غير موجود في قاعدة البيانات"
    );

    error.status = 500;
    throw error;
  }

  const required = ["id", "name", "price"];

  const missing = required.filter(
    name => !columns.has(name)
  );

  if (missing.length) {
    const error = new Error(
      `جدول products ناقص أعمدة أساسية: ${missing.join(", ")}`
    );

    error.status = 500;
    throw error;
  }

  return columns;
}

async function readJson(request) {
  try {
    const data = await request.json();

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      throw new Error("بيانات الطلب يجب أن تكون كائن JSON");
    }

    return data;

  } catch (error) {
    const wrapped = new Error(
      `بيانات الطلب غير صالحة: ${error.message}`
    );

    wrapped.status = 400;
    throw wrapped;
  }
}

function normalizeProduct(data) {
  const name = String(data.name || "").trim();
  const price = Number(data.price);

  if (!name) {
    const error = new Error("اسم المنتج مطلوب");
    error.status = 400;
    throw error;
  }

  if (!Number.isFinite(price) || price <= 0) {
    const error = new Error("السعر غير صحيح");
    error.status = 400;
    throw error;
  }

  const sizes = Array.isArray(data.sizes)
    ? data.sizes
    : [];

  const colors = Array.isArray(data.colors)
    ? data.colors
    : [];

  const images = Array.isArray(data.images)
    ? data.images
    : [];

  const mainImage = String(
    data.main_image || ""
  ).trim();

  return {
    name,
    description: String(
      data.description || ""
    ).trim(),

    price,

    category: String(
      data.category || ""
    ).trim(),

    sizes: JSON.stringify(sizes),
    colors: JSON.stringify(colors),
    images: JSON.stringify(images),

    main_image: mainImage || images[0] || "",

    is_active: data.is_active === false ? 0 : 1
  };
}

function errorResponse(error, action) {
  console.error(
    `Admin products ${action} error:`,
    error
  );

  return json({
    success: false,
    error: error.message || `حدث خطأ أثناء ${action}`,
    details: error.cause?.message || null
  }, error.status || 500);
}


// ======================================
// GET: جلب المنتجات
// ======================================

export async function onRequestGet({ env }) {
  try {
    const db = await getDatabase(env);

    await getProductColumns(db);

    const result = await db.prepare(`
      SELECT *
      FROM products
      ORDER BY id DESC
    `).all();

    const products = (result.results || []).map(product => ({
      ...product,

      sizes: parseArray(product.sizes),
      colors: parseArray(product.colors),
      images: parseArray(product.images)
    }));

    return json({
      success: true,
      products
    });

  } catch (error) {
    return errorResponse(error, "تحميل المنتجات");
  }
}


// ======================================
// POST: إضافة منتج جديد
// ======================================

export async function onRequestPost({ request, env }) {
  try {
    const db = await getDatabase(env);

    const columns = await getProductColumns(db);

    const data = await readJson(request);

    const product = normalizeProduct(data);

    const fields = [
      "name",
      "description",
      "price",
      "category",
      "sizes",
      "colors",
      "images",
      "main_image",
      "is_active"
    ].filter(field => columns.has(field));

    const placeholders = fields
      .map(() => "?")
      .join(", ");

    const values = fields.map(
      field => product[field]
    );

    const result = await db.prepare(`
      INSERT INTO products (${fields.join(", ")})
      VALUES (${placeholders})
    `).bind(...values).run();

    return json({
      success: true,
      message: "تم إضافة المنتج بنجاح",
      product_id: result.meta?.last_row_id ?? null
    });

  } catch (error) {
    return errorResponse(error, "إضافة المنتج");
  }
}


// ======================================
// PUT: تعديل منتج
// ======================================

export async function onRequestPut({ request, env }) {
  try {
    const db = await getDatabase(env);

    const columns = await getProductColumns(db);

    const data = await readJson(request);

    const id = Number(data.id);

    if (!Number.isInteger(id) || id <= 0) {
      return json({
        success: false,
        error: "رقم المنتج غير صحيح"
      }, 400);
    }

    const product = normalizeProduct(data);

    const fields = [
      "name",
      "description",
      "price",
      "category",
      "sizes",
      "colors",
      "images",
      "main_image",
      "is_active"
    ].filter(field => columns.has(field));

    const assignments = fields.map(
      field => `${field} = ?`
    );

    const values = fields.map(
      field => product[field]
    );

    if (columns.has("updated_at")) {
      assignments.push(
        "updated_at = CURRENT_TIMESTAMP"
      );
    }

    values.push(id);

    const result = await db.prepare(`
      UPDATE products
      SET ${assignments.join(", ")}
      WHERE id = ?
    `).bind(...values).run();

    if (!result.meta?.changes) {
      return json({
        success: false,
        error: "المنتج غير موجود"
      }, 404);
    }

    return json({
      success: true,
      message: "تم تعديل المنتج بنجاح"
    });

  } catch (error) {
    return errorResponse(error, "تعديل المنتج");
  }
}


// ======================================
// DELETE: حذف منتج
// ======================================

export async function onRequestDelete({ request, env }) {
  try {
    const db = await getDatabase(env);

    await getProductColumns(db);

    const data = await readJson(request);

    const id = Number(data.id);

    if (!Number.isInteger(id) || id <= 0) {
      return json({
        success: false,
        error: "رقم المنتج غير صحيح"
      }, 400);
    }

    const result = await db.prepare(`
      DELETE FROM products
      WHERE id = ?
    `).bind(id).run();

    if (!result.meta?.changes) {
      return json({
        success: false,
        error: "المنتج غير موجود"
      }, 404);
    }

    return json({
      success: true,
      message: "تم حذف المنتج بنجاح"
    });

  } catch (error) {
    return errorResponse(error, "حذف المنتج");
  }
}

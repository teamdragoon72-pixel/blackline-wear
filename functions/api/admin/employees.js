
const DB_BINDING = "blackline-wear-orders";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const hash = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations: 100000,
        hash: "SHA-256"
      },
      key,
      256
    )
  );

  return `pbkdf2$100000$${toBase64(salt)}$${toBase64(hash)}`;
}

// عرض الموظفين غير المحذوفين
export async function onRequestGet({ env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({ error: "قاعدة البيانات غير متصلة" }, 500);
    }

    const result = await db.prepare(`
      SELECT id, full_name, username, is_active, created_at
      FROM employees
      WHERE is_deleted = 0
      ORDER BY id DESC
    `).all();

    return json({
      success: true,
      employees: result.results || []
    });

  } catch (error) {
    console.error("Employees list error:", error);
    return json({ error: "تعذر تحميل الموظفين" }, 500);
  }
}

// إنشاء موظف جديد
export async function onRequestPost({ request, env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({ error: "قاعدة البيانات غير متصلة" }, 500);
    }

    const body = await request.json();

    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!fullName || !username || !password) {
      return json({ error: "كل البيانات مطلوبة" }, 400);
    }

    if (fullName.length > 100 || username.length > 40) {
      return json({ error: "الاسم أو اسم المستخدم طويل جدًا" }, 400);
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
      return json({
        error: "اسم المستخدم يجب أن يحتوي على حروف إنجليزية أو أرقام فقط"
      }, 400);
    }

    if (password.length < 8 || password.length > 200) {
      return json({
        error: "كلمة المرور يجب ألا تقل عن 8 أحرف"
      }, 400);
    }

    const passwordHash = await hashPassword(password);

    const result = await db.prepare(`
      INSERT INTO employees
      (full_name, username, password_hash, is_active, is_deleted)
      VALUES (?, ?, ?, 1, 0)
    `).bind(fullName, username, passwordHash).run();

    return json({
      success: true,
      message: "تم إنشاء حساب الموظف بنجاح",
      employee_id: result.meta.last_row_id
    }, 201);

  } catch (error) {
    console.error("Employee creation failed:", error);

    if (String(error?.message || error).toLowerCase().includes("unique")) {
      return json({ error: "اسم المستخدم مستخدم بالفعل" }, 409);
    }

    return json({
      error: "فشل إنشاء الحساب: " + String(error?.message || error)
    }, 500);
  }
}

// تعديل بيانات الموظف أو تفعيل وإيقاف حسابه
export async function onRequestPatch({ request, env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({ error: "قاعدة البيانات غير متصلة" }, 500);
    }

    const body = await request.json();
    const id = Number(body.id);

    if (!Number.isInteger(id) || id <= 0) {
      return json({ error: "رقم الموظف غير صحيح" }, 400);
    }

    const updates = [];
    const values = [];

    if (body.full_name !== undefined) {
      const fullName = String(body.full_name).trim();

      if (!fullName || fullName.length > 100) {
        return json({ error: "اسم الموظف غير صحيح" }, 400);
      }

      updates.push("full_name = ?");
      values.push(fullName);
    }

    if (body.username !== undefined) {
      const username = String(body.username).trim();

      if (!username || username.length > 40 ||
          !/^[a-zA-Z0-9_.-]+$/.test(username)) {
        return json({ error: "اسم المستخدم غير صحيح" }, 400);
      }

      updates.push("username = ?");
      values.push(username);
    }

    if (body.password !== undefined && body.password !== "") {
      const password = String(body.password);

      if (password.length < 8 || password.length > 200) {
        return json({
          error: "كلمة المرور يجب ألا تقل عن 8 أحرف"
        }, 400);
      }

      const passwordHash = await hashPassword(password);

      updates.push("password_hash = ?");
      values.push(passwordHash);
    }

    if (body.is_active !== undefined) {
      const activeValue = body.is_active;

      const isActive =
        activeValue === true || activeValue === 1 ? 1 :
        activeValue === false || activeValue === 0 ? 0 : null;

      if (isActive === null) {
        return json({ error: "حالة الحساب غير صحيحة" }, 400);
      }

      updates.push("is_active = ?");
      values.push(isActive);
    }

    if (updates.length === 0) {
      return json({ error: "لا توجد بيانات لتعديلها" }, 400);
    }

    values.push(id);

    const result = await db.prepare(`
      UPDATE employees
      SET ${updates.join(", ")}
      WHERE id = ? AND is_deleted = 0
    `).bind(...values).run();

    if (!result.meta.changes) {
      return json({ error: "الموظف غير موجود" }, 404);
    }

    return json({
      success: true,
      message: "تم تحديث بيانات الموظف بنجاح"
    });

  } catch (error) {
    console.error("Employee update failed:", error);

    if (String(error?.message || error).toLowerCase().includes("unique")) {
      return json({ error: "اسم المستخدم مستخدم بالفعل" }, 409);
    }

    return json({
      error: "حدث خطأ أثناء تعديل بيانات الموظف"
    }, 500);
  }
}

// حذف الموظف من لوحة الإدارة مع الاحتفاظ بسجله التاريخي
export async function onRequestDelete({ request, env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({ error: "قاعدة البيانات غير متصلة" }, 500);
    }

    const body = await request.json();
    const id = Number(body.id);

    if (!Number.isInteger(id) || id <= 0) {
      return json({ error: "رقم الموظف غير صحيح" }, 400);
    }

    const result = await db.prepare(`
      UPDATE employees
      SET is_deleted = 1, is_active = 0
      WHERE id = ? AND is_deleted = 0
    `).bind(id).run();

    if (!result.meta.changes) {
      return json({ error: "الموظف غير موجود" }, 404);
    }

    return json({
      success: true,
      message: "تم حذف الموظف من القائمة وإيقاف حسابه مع الاحتفاظ بسجلاته"
    });

  } catch (error) {
    console.error("Employee deletion failed:", error);

    return json({
      error: "حدث خطأ أثناء حذف الموظف"
    }, 500);
  }
}

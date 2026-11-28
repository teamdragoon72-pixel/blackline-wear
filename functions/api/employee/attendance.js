
const DB_BINDING = "blackline-wear-orders";
const COOKIE_NAME = "blw_employee";

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

function fromBase64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);

  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

function getEmployeeCookie(request) {
  const cookies = request.headers.get("Cookie") || "";
  const entry = cookies.split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(`${COOKIE_NAME}=`));

  return entry ? entry.slice(`${COOKIE_NAME}=`.length) : null;
}

async function verifyEmployeeSession(token, secret) {
  if (!token || !secret) return null;

  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [employeeIdText, expiryText, signature] = parts;
    const employeeId = Number(employeeIdText);
    const expiry = Number(expiryText);

    if (
      !Number.isInteger(employeeId) ||
      employeeId <= 0 ||
      !Number.isFinite(expiry) ||
      expiry <= Date.now()
    ) {
      return null;
    }

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      fromBase64(signature),
      new TextEncoder().encode(`${employeeId}.${expiry}`)
    );

    return valid ? employeeId : null;
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const db = env[DB_BINDING];

  if (!db || !env.EMPLOYEE_SESSION_SECRET) {
    return { error: "إعدادات النظام غير مكتملة", status: 500 };
  }

  const employeeId = await verifyEmployeeSession(
    getEmployeeCookie(request),
    env.EMPLOYEE_SESSION_SECRET
  );

  if (!employeeId) {
    return { error: "انتهت جلسة الدخول، سجل دخولك مرة أخرى", status: 401 };
  }

  const employee = await db.prepare(`
    SELECT id, full_name
    FROM employees
    WHERE id = ?
      AND is_active = 1
      AND is_deleted = 0
    LIMIT 1
  `).bind(employeeId).first();

  if (!employee) {
    return { error: "الحساب غير نشط أو غير موجود", status: 401 };
  }

  return { db, employee };
}

export async function onRequestGet({ request, env }) {
  try {
    const auth = await authenticate(request, env);

    if (auth.error) {
      return json({ success: false, error: auth.error }, auth.status);
    }

    const { db, employee } = auth;

    const activeAttendance = await db.prepare(`
      SELECT id, check_in_at, last_seen_at
      FROM employee_attendance
      WHERE employee_id = ?
        AND check_out_at IS NULL
      ORDER BY id DESC
      LIMIT 1
    `).bind(employee.id).first();

    const history = await db.prepare(`
      SELECT id, check_in_at, check_out_at, last_seen_at
      FROM employee_attendance
      WHERE employee_id = ?
      ORDER BY id DESC
      LIMIT 30
    `).bind(employee.id).all();

    return json({
      success: true,
      employee: {
        id: employee.id,
        name: employee.full_name
      },
      is_checked_in: !!activeAttendance,
      attendance: activeAttendance || null,
      history: history.results || []
    });

  } catch (error) {
    return json({
      success: false,
      error: "حدث خطأ أثناء جلب سجل الحضور"
    }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const auth = await authenticate(request, env);

    if (auth.error) {
      return json({ success: false, error: auth.error }, auth.status);
    }

    const { db, employee } = auth;
    const body = await request.json();
    const action = String(body.action || "");
    const now = new Date().toISOString();

    const activeAttendance = await db.prepare(`
      SELECT id
      FROM employee_attendance
      WHERE employee_id = ?
        AND check_out_at IS NULL
      ORDER BY id DESC
      LIMIT 1
    `).bind(employee.id).first();

    if (action === "check-in") {
      if (activeAttendance) {
        return json({
          success: true,
          message: "أنت مسجل حضور بالفعل",
          attendance_id: activeAttendance.id
        });
      }

      const result = await db.prepare(`
        INSERT INTO employee_attendance
          (employee_id, check_in_at, last_seen_at)
        VALUES (?, ?, ?)
      `).bind(employee.id, now, now).run();

      return json({
        success: true,
        message: "تم تسجيل الحضور بنجاح",
        attendance_id: result.meta.last_row_id,
        check_in_at: now
      });
    }

    if (action === "heartbeat") {
      if (!activeAttendance) {
        return json({
          success: false,
          error: "لا يوجد تسجيل حضور مفتوح"
        }, 400);
      }

      await db.prepare(`
        UPDATE employee_attendance
        SET last_seen_at = ?
        WHERE id = ? AND employee_id = ?
      `).bind(now, activeAttendance.id, employee.id).run();

      return json({
        success: true,
        message: "تم تحديث آخر ظهور",
        last_seen_at: now
      });
    }

    if (action === "check-out") {
      if (!activeAttendance) {
        return json({
          success: false,
          error: "لا يوجد تسجيل حضور مفتوح"
        }, 400);
      }

      await db.prepare(`
        UPDATE employee_attendance
        SET check_out_at = ?, last_seen_at = ?
        WHERE id = ? AND employee_id = ?
      `).bind(now, now, activeAttendance.id, employee.id).run();

      return json({
        success: true,
        message: "تم تسجيل الانصراف بنجاح",
        check_out_at: now
      });
    }

    return json({
      success: false,
      error: "نوع العملية غير صحيح"
    }, 400);

  } catch (error) {
    return json({
      success: false,
      error: "حدث خطأ أثناء تنفيذ عملية الحضور"
    }, 500);
  }
}


const DB_BINDING = "blackline-wear-orders";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function calculatePerformance(employee) {
  const assigned = Number(employee.assigned_orders || 0);
  const followed = Number(employee.followed_orders || 0);
  const confirmed = Number(employee.confirmed_orders || 0);
  const avgResponse = employee.avg_response_minutes;

  // نسبة الطلبات التي بدأ الموظف متابعتها
  const followupRate = assigned > 0
    ? Math.min(100, (followed / assigned) * 100)
    : 0;

  // نسبة التأكيد من الطلبات التي تمت متابعتها
  const confirmationRate = followed > 0
    ? Math.min(100, (confirmed / followed) * 100)
    : 0;

  // تقييم سرعة الاستجابة
  let responseScore = 0;

  if (avgResponse !== null && avgResponse !== undefined) {
    const minutes = Number(avgResponse);

    if (minutes <= 5) responseScore = 100;
    else if (minutes <= 15) responseScore = 90;
    else if (minutes <= 30) responseScore = 80;
    else if (minutes <= 60) responseScore = 65;
    else if (minutes <= 180) responseScore = 45;
    else responseScore = 20;
  }

  // الدرجة النهائية من 100
  const score = Math.round(
    (responseScore * 0.4) +
    (followupRate * 0.3) +
    (confirmationRate * 0.3)
  );

  let rating = "لا توجد بيانات كافية";

  if (followed > 0) {
    if (score >= 90) rating = "ممتاز";
    else if (score >= 75) rating = "جيد جدًا";
    else if (score >= 60) rating = "جيد";
    else if (score >= 40) rating = "يحتاج تحسين";
    else rating = "ضعيف";
  }

  return {
    followup_rate: Math.round(followupRate),
    confirmation_rate: Math.round(confirmationRate),
    response_score: responseScore,
    performance_score: followed > 0 ? score : 0,
    performance_rating: rating
  };
}

export async function onRequestGet({ env }) {
  try {
    const db = env[DB_BINDING];

    if (!db) {
      return json({ error: "قاعدة البيانات غير متصلة" }, 500);
    }

    const result = await db.prepare(`
      SELECT
        e.id,
        e.full_name,
        e.username,
        e.is_active,
        e.created_at,

        (
          SELECT COUNT(*)
          FROM order_assignments oa
          WHERE oa.employee_id = e.id
        ) AS assigned_orders,

        (
          SELECT COUNT(DISTINCT f.order_id)
          FROM order_followups f
          WHERE f.employee_id = e.id
        ) AS followed_orders,

        (
          SELECT COUNT(*)
          FROM order_followups f
          WHERE f.employee_id = e.id
        ) AS total_followups,

        (
          SELECT COUNT(DISTINCT f.order_id)
          FROM order_followups f
          WHERE f.employee_id = e.id
            AND f.outcome = 'confirmed'
        ) AS confirmed_orders,

        (
          SELECT COUNT(*)
          FROM order_followups f
          WHERE f.employee_id = e.id
            AND f.outcome = 'needs_followup'
            AND f.next_followup_at IS NOT NULL
            AND datetime(f.next_followup_at) <= datetime('now')
            AND NOT EXISTS (
              SELECT 1
              FROM order_followups f2
              WHERE f2.employee_id = f.employee_id
                AND f2.order_id = f.order_id
                AND (
                  f2.created_at > f.created_at
                  OR (
                    f2.created_at = f.created_at
                    AND f2.id > f.id
                  )
                )
            )
        ) AS overdue_followups,

        (
          SELECT AVG(
            (julianday(first_followup.created_at) -
             julianday(oa.assigned_at)) * 1440
          )
          FROM order_assignments oa
          JOIN order_followups first_followup
            ON first_followup.id = (
              SELECT f.id
              FROM order_followups f
              WHERE f.employee_id = oa.employee_id
                AND f.order_id = oa.order_id
                AND datetime(f.created_at) >= datetime(oa.assigned_at)
              ORDER BY f.created_at ASC, f.id ASC
              LIMIT 1
            )
          WHERE oa.employee_id = e.id
            AND oa.assigned_at IS NOT NULL
        ) AS avg_response_minutes,

        (
          SELECT COUNT(DISTINCT oa.order_id)
          FROM order_assignments oa
          WHERE oa.employee_id = e.id
            AND EXISTS (
              SELECT 1
              FROM order_followups f
              WHERE f.employee_id = oa.employee_id
                AND f.order_id = oa.order_id
                AND datetime(f.created_at) >= datetime(oa.assigned_at)
            )
        ) AS responded_orders,

        (
          SELECT f.outcome
          FROM order_followups f
          WHERE f.employee_id = e.id
          ORDER BY f.created_at DESC, f.id DESC
          LIMIT 1
        ) AS latest_outcome,

        (
          SELECT f.created_at
          FROM order_followups f
          WHERE f.employee_id = e.id
          ORDER BY f.created_at DESC, f.id DESC
          LIMIT 1
        ) AS latest_followup_at,

        (
          SELECT f.order_id
          FROM order_followups f
          WHERE f.employee_id = e.id
          ORDER BY f.created_at DESC, f.id DESC
          LIMIT 1
        ) AS latest_order_id

      FROM employees e
      WHERE e.is_deleted = 0
      ORDER BY e.id DESC
    `).all();

    const employees = (result.results || []).map(employee => {
      const assigned = Number(employee.assigned_orders || 0);
      const responded = Number(employee.responded_orders || 0);

      const responseRate = assigned > 0
        ? Math.round((responded / assigned) * 100)
        : 0;

      const performance = calculatePerformance(employee);

      return {
        ...employee,
        response_rate: responseRate,
        avg_response_minutes:
          employee.avg_response_minutes === null
            ? null
            : Math.round(Number(employee.avg_response_minutes)),
        ...performance
      };
    });

    return json({
      success: true,
      employees
    });

  } catch (error) {
    console.error("Employee stats error:", error);

    return json({
      error: "تعذر تحميل إحصائيات الموظفين",
      details: String(error?.message || error)
    }, 500);
  }
}

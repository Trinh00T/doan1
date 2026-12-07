
# MAIN.PY - BACKEND FASTAPI STUDYPROGRESS

from datetime import date

from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from auth import router as auth_router, get_current_user
from target_routes import router as target_router

from task_routes import (
    router as task_router,
    schedule_router
)

from time_routes import router as time_router
from resource_routes import router as resource_router
from availability_routes import router as availability_router

from storage import user_connection
from prediction import predict_target


# =========================================================
# 1. KHOI TAO FASTAPI
# =========================================================

app = FastAPI(
    title="StudentProgress API",
    description=(
        "He thong ho tro quan ly, phan tich "
        "va du bao tien do hoc tap"
    ),
    version="1.0.0"
)


# =========================================================
# 2. CAU HINH CORS
# =========================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "https://doan1-pi.vercel.app",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# 3. DANG KY CAC ROUTER
# =========================================================

app.include_router(auth_router)
app.include_router(target_router)
app.include_router(task_router)
app.include_router(schedule_router)
app.include_router(time_router)
app.include_router(resource_router)
app.include_router(availability_router)


# =========================================================
# 4. API KIEM TRA BACKEND
# =========================================================

@app.get("/")
def home():
    return {
        "message": "StudentProgress API",
        "status": "running",
        "model": "Linear Regression"
    }


# =========================================================
# 5. DASHBOARD TONG QUAN
# =========================================================

@app.get("/api/dashboard")
def get_dashboard(user=Depends(get_current_user)):

    user_id = user["id"]
    today = date.today()

    with user_connection(user_id) as conn:

        stats = conn.execute(
            """
            SELECT
                COUNT(*) AS total_targets,

                COUNT(*) FILTER (
                    WHERE target_completion_pct >= 100
                       OR LOWER(COALESCE(status, '')) IN (
                           'hoan thanh',
                           'hoàn thành'
                       )
                ) AS completed_targets,

                COUNT(*) FILTER (
                    WHERE deadline < %s
                      AND target_completion_pct < 100
                      AND LOWER(COALESCE(status, '')) NOT IN (
                          'hoan thanh',
                          'hoàn thành'
                      )
                ) AS overdue_targets,

                COALESCE(
                    AVG(target_completion_pct), 0
                ) AS avg_progress_pct,

                COALESCE(
                    MIN(student_id), %s
                ) AS student_id

            FROM public.targets
            WHERE user_id = %s
            """,
            (today, f"SV{user_id:04d}", user_id)
        ).fetchone()

    return [{
        "student_id": stats["student_id"],

        "total_targets": int(
            stats["total_targets"] or 0
        ),

        "avg_progress_pct": round(
            float(stats["avg_progress_pct"] or 0), 2
        ),

        "completed_targets": int(
            stats["completed_targets"] or 0
        ),

        "overdue_targets": int(
            stats["overdue_targets"] or 0
        ),

        "days_needed": 0,
        "remaining_hours": 0,
        "schedule_status": "Chua danh gia"
    }]


# =========================================================
# 6. LICH SU TIEN DO - LOC THEO MUC TIEU
#    VA HO TRO PHAN TRANG
# =========================================================

@app.get("/api/progress-history")
def get_progress_history(
    target_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    user=Depends(get_current_user)
):

    user_id = user["id"]

    with user_connection(user_id) as conn:

        # Neu co target_id thi chi lay lich su cua muc tieu do
        if target_id:

            records = conn.execute(
                """
                SELECT *
                FROM public.progress_history
                WHERE user_id = %s
                  AND target_id = %s
                ORDER BY date DESC
                LIMIT %s OFFSET %s
                """,
                (user_id, target_id, limit, offset)
            ).fetchall()

        # Neu khong co target_id thi lay theo phan trang
        else:

            records = conn.execute(
                """
                SELECT *
                FROM public.progress_history
                WHERE user_id = %s
                ORDER BY date DESC, target_id
                LIMIT %s OFFSET %s
                """,
                (user_id, limit, offset)
            ).fetchall()

    return records


# =========================================================
# 7. CANH BAO TIEN DO BANG RULE-BASED
# =========================================================

@app.get("/api/alerts")
def get_alerts(user=Depends(get_current_user)):

    user_id = user["id"]

    with user_connection(user_id) as conn:

        records = conn.execute(
            """
            SELECT
                h.student_id,
                h.target_id,
                h.date,
                h.planned_progress_pct,
                h.actual_progress_pct

            FROM public.progress_history h

            INNER JOIN public.targets t
                ON t.target_id = h.target_id
                AND t.user_id = h.user_id

            WHERE h.user_id = %s

              AND h.date = (
                  SELECT MAX(h2.date)
                  FROM public.progress_history h2
                  WHERE h2.user_id = h.user_id
                    AND h2.target_id = h.target_id
              )

            ORDER BY h.target_id
            """,
            (user_id,)
        ).fetchall()

    results = []

    for record in records:

        planned = float(
            record["planned_progress_pct"] or 0
        )

        actual = float(
            record["actual_progress_pct"] or 0
        )

        gap = planned - actual

        if gap >= 20:

            risk_level = "Cao"

            message = (
                "Tien do thuc te cham dang ke so voi ke hoach. "
                "Can uu tien thoi gian cho muc tieu nay."
            )

        elif gap >= 10:

            risk_level = "Trung bình"

            message = (
                "Tien do thuc te dang cham hon ke hoach. "
                "Nen tang thoi gian hoc va theo doi thuong xuyen."
            )

        else:

            risk_level = "Thấp"

            message = (
                "Tien do dang bam sat hoac vuot ke hoach. "
                "Tiep tuc duy tri lich hoc hien tai."
            )

        results.append({
            "student_id": record["student_id"],
            "target_id": record["target_id"],
            "date": str(record["date"]),

            "planned_progress_pct": round(
                planned, 2
            ),

            "actual_progress_pct": round(
                actual, 2
            ),

            "progress_gap_pct": round(
                gap, 2
            ),

            "risk_level": risk_level,
            "message": message,
            "method": "Rule-Based Detection"
        })

    return results


# =========================================================
# 8. KET QUA DU BAO CUA TAI KHOAN
# =========================================================

@app.get("/api/forecasts")
def get_forecasts(user=Depends(get_current_user)):

    user_id = user["id"]

    with user_connection(user_id) as conn:

        targets = conn.execute(
            """
            SELECT target_id
            FROM public.targets
            WHERE user_id = %s
            ORDER BY created_at DESC, target_id
            """,
            (user_id,)
        ).fetchall()

    results = []

    for target in targets:

        result = predict_target(
            target["target_id"],
            user_id
        )

        if result is not None:
            results.append(result)

    return results


# =========================================================
# 9. LICH HOC DA DUOC LUU
# =========================================================

@app.get("/api/study-schedule")
def get_study_schedule(user=Depends(get_current_user)):

    user_id = user["id"]

    with user_connection(user_id) as conn:

        records = conn.execute(
            """
            SELECT
                schedule_id,
                target_id,
                task_id,
                date,
                task_name,
                priority,
                allocated_hours
            FROM public.study_schedule
            WHERE user_id = %s
            ORDER BY date, priority DESC, task_id
            """,
            (user_id,)
        ).fetchall()

    return records


# =========================================================
# 10. DU BAO TRUC TIEP CHO MOT MUC TIEU
# =========================================================

@app.get("/api/predict/{target_id}")
def get_prediction(
    target_id: str,
    user=Depends(get_current_user)
):
    try:
        result = predict_target(target_id, user["id"])
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err))

    if result is None:
        raise HTTPException(
            status_code=404,
            detail=(
                "Chua du du lieu cua muc tieu nay de du bao. "
                "Can it nhat 8 ngay lich su lien tiep."
            )
        )

    return result


# =========================================================
# 11. THONG KE THOI GIAN HOC
# =========================================================

@app.get("/api/study-time-summary")
def get_study_time_summary(user=Depends(get_current_user)):
    user_id = user["id"]

    with user_connection(user_id) as conn:
        summary = conn.execute(
            """
            SELECT
                COALESCE((
                    SELECT SUM(estimated_hours)
                    FROM public.tasks
                    WHERE user_id = %s
                ), 0) AS total_planned_hours,

                COALESCE((
                    SELECT SUM(study_hours)
                    FROM public.study_time
                    WHERE user_id = %s
                ), 0) AS total_actual_hours,

                (
                    SELECT COUNT(*)
                    FROM public.tasks
                    WHERE user_id = %s
                ) AS planned_records,

                (
                    SELECT COUNT(*)
                    FROM public.study_time
                    WHERE user_id = %s
                ) AS actual_records,

                (
                    SELECT COUNT(DISTINCT target_id)
                    FROM public.tasks
                    WHERE user_id = %s
                ) AS targets_with_plan,

                (
                    SELECT COUNT(DISTINCT target_id)
                    FROM public.study_time
                    WHERE user_id = %s
                ) AS targets_with_actual_time
            """,
            (user_id,) * 6
        ).fetchone()

    planned = round(
        float(summary["total_planned_hours"] or 0), 2
    )

    actual = round(
        float(summary["total_actual_hours"] or 0), 2
    )

    return {
        "total_planned_hours": planned,
        "total_actual_hours": actual,
        "planned_records": int(summary["planned_records"] or 0),
        "actual_records": int(summary["actual_records"] or 0),
        "targets_with_plan": int(summary["targets_with_plan"] or 0),
        "targets_with_actual_time": int(summary["targets_with_actual_time"] or 0),
        "remaining_hours": round(max(planned - actual, 0), 2),
        "remaining_hours_status": (
            "Thong ke tu du lieu nhiem vu va gio hoc da ghi nhan"
        )
    }

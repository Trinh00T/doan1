
import uuid

from datetime import date, timedelta

from fastapi import (
    APIRouter,
    HTTPException,
    Depends,
    Query
)

from pydantic import BaseModel, Field

from auth import get_current_user
from storage import user_connection


# =========================================================
# 1. KHOI TAO ROUTER
# =========================================================

router = APIRouter(
    prefix="/api/tasks",
    tags=["Tasks"]
)

# Router rieng cho chuc nang de xuat lich hoc
schedule_router = APIRouter(
    prefix="/api/schedule",
    tags=["Study Schedule"]
)


PRIORITIES = ["Thap", "Trung binh", "Cao"]

STATUSES = [
    "Chua bat dau",
    "Dang thuc hien",
    "Hoan thanh"
]


# =========================================================
# 2. MODEL DU LIEU CONG VIEC
# =========================================================

class TaskCreate(BaseModel):
    target_id: str = Field(min_length=1)
    task_name: str = Field(min_length=3)
    task_description: str = ""
    deadline: date | None = None
    priority: str = "Trung binh"

    estimated_hours: float | None = Field(
        default=None,
        gt=0,
        le=1000
    )


class TaskUpdate(BaseModel):
    task_name: str = Field(min_length=3)
    task_description: str = ""
    deadline: date
    priority: str = "Trung binh"
    status: str = "Chua bat dau"

    estimated_hours: float | None = Field(
        default=None,
        gt=0,
        le=1000
    )


# =========================================================
# 3. KIEM TRA DU LIEU
# =========================================================

def validate_task(name, priority, status=None):

    if len(name.strip()) < 3:
        raise HTTPException(
            status_code=400,
            detail="Ten cong viec khong hop le"
        )

    if priority not in PRIORITIES:
        raise HTTPException(
            status_code=400,
            detail="Muc do uu tien khong hop le"
        )

    if status is not None and status not in STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Trang thai khong hop le"
        )


# =========================================================
# 3.1. UOC LUONG THOI GIAN NHIEM VU
# =========================================================

def estimate_task_hours(task_name, task_description=""):

    content = f"{task_name} {task_description}".lower()

    if any(word in content for word in [
        "báo cáo", "bao cao",
        "đồ án", "do an",
        "thuyết trình", "thuyet trinh",
        "nghiên cứu", "nghien cuu",
        "luận văn", "luan van"
    ]):
        return 4.0

    if any(word in content for word in [
        "lập trình", "lap trinh",
        "code", "xây dựng", "xay dung",
        "phát triển", "phat trien",
        "thực hành", "thuc hanh",
        "thiết kế", "thiet ke",
        "cài đặt", "cai dat"
    ]):
        return 3.0

    if any(word in content for word in [
        "bài tập", "bai tap",
        "giải bài", "giai bai",
        "bài thực hành", "bai thuc hanh"
    ]):
        return 2.0

    if any(word in content for word in [
        "đọc", "doc",
        "ôn tập", "on tap",
        "học", "hoc",
        "xem lại", "xem lai",
        "tìm hiểu", "tim hieu",
        "ghi nhớ", "ghi nho"
    ]):
        return 1.5

    return 1.0


# =========================================================
# 4. KIEM TRA QUYEN SO HUU MUC TIEU
# =========================================================

def get_owned_target(conn, target_id, user_id):

    target = conn.execute(
        """
        SELECT *
        FROM public.targets
        WHERE target_id = %s
          AND user_id = %s
        FOR UPDATE
        """,
        (target_id, user_id)
    ).fetchone()

    if target is None:
        raise HTTPException(
            status_code=404,
            detail="Khong tim thay muc tieu"
        )

    if target["progress_mode"] != "task_based":
        raise HTTPException(
            status_code=400,
            detail="Muc tieu khong ho tro tien do theo cong viec"
        )

    return target


# =========================================================
# 5. TINH TIEN DO VA LUU LICH SU
# =========================================================

def update_progress(conn, target, user_id):

    target_id = target["target_id"]
    today = date.today()

    tasks = conn.execute(
        """
        SELECT *
        FROM public.tasks
        WHERE target_id = %s
          AND user_id = %s
        """,
        (target_id, user_id)
    ).fetchall()

    total = len(tasks)

    completed = sum(
        1 for task in tasks
        if task["status"] == "Hoan thanh"
    )

    overdue = sum(
        1 for task in tasks
        if task["status"] != "Hoan thanh"
        and task["deadline"] is not None
        and task["deadline"] < today
    )

    actual = round(
        completed / total * 100, 2
    ) if total > 0 else 0

    start_date = target["start_date"]
    target_deadline = target["deadline"]

    if start_date is None or target_deadline is None:
        planned = 0.0
    else:
        duration = (target_deadline - start_date).days
        elapsed = (today - start_date).days

        if duration <= 0:
            planned = 100.0 if today >= target_deadline else 0.0
        else:
            planned = round(
                max(0, min(100, elapsed / duration * 100)),
                2
            )

    gap = round(actual - planned, 2)

    if actual >= 100:
        status = "Hoan thanh"
    elif overdue > 0 or gap < -15:
        status = "Cham tien do"
    elif gap < -5:
        status = "Co nguy co cham"
    else:
        status = "Dung tien do"

    time_record = conn.execute(
        """
        SELECT COALESCE(SUM(study_hours), 0) AS hours
        FROM public.study_time
        WHERE user_id = %s
          AND target_id = %s
          AND study_date = %s
        """,
        (user_id, target_id, today)
    ).fetchone()

    study_hours = float(time_record["hours"])

    availability = conn.execute(
        """
        SELECT available_hours
        FROM public.availability
        WHERE user_id = %s
          AND date = %s
        """,
        (user_id, today)
    ).fetchone()

    available_hours = (
        float(availability["available_hours"])
        if availability is not None
        else None
    )

    conn.execute(
        """
        UPDATE public.targets
        SET target_completion_pct = %s,
            status = %s,
            updated_at = %s
        WHERE target_id = %s
          AND user_id = %s
        """,
        (
            actual,
            status,
            today,
            target_id,
            user_id
        )
    )

    log_id = "PL" + uuid.uuid4().hex.upper()

    conn.execute(
        """
        INSERT INTO public.progress_history (
            log_id,
            user_id,
            student_id,
            target_id,
            subject_id,
            date,
            planned_progress_pct,
            actual_progress_pct,
            progress_gap_pct,
            study_hours,
            available_hours,
            completed_tasks,
            overdue_tasks,
            remaining_work_pct,
            status,
            data_source
        )
        VALUES (
            %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            'user_activity'
        )
        ON CONFLICT (user_id, target_id, date)
        DO UPDATE SET
            planned_progress_pct =
                EXCLUDED.planned_progress_pct,
            actual_progress_pct =
                EXCLUDED.actual_progress_pct,
            progress_gap_pct =
                EXCLUDED.progress_gap_pct,
            study_hours = EXCLUDED.study_hours,
            available_hours = EXCLUDED.available_hours,
            completed_tasks = EXCLUDED.completed_tasks,
            overdue_tasks = EXCLUDED.overdue_tasks,
            remaining_work_pct =
                EXCLUDED.remaining_work_pct,
            status = EXCLUDED.status
        """,
        (
            log_id,
            user_id,
            target["student_id"],
            target_id,
            target["subject_id"],
            today,
            planned,
            actual,
            gap,
            study_hours,
            available_hours,
            completed,
            overdue,
            round(100 - actual, 2),
            status
        )
    )

    return actual


# =========================================================
# 6. LAY DANH SACH CONG VIEC CA NHAN
# =========================================================

@router.get("")
def get_tasks(
    target_id: str | None = None,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        if target_id:
            tasks = conn.execute(
                """
                SELECT *
                FROM public.tasks
                WHERE user_id = %s
                  AND target_id = %s
                ORDER BY deadline, task_id
                """,
                (user["id"], target_id)
            ).fetchall()

        else:
            tasks = conn.execute(
                """
                SELECT *
                FROM public.tasks
                WHERE user_id = %s
                ORDER BY deadline, task_id
                """,
                (user["id"],)
            ).fetchall()

    return tasks


# =========================================================
# 7. THEM CONG VIEC
# =========================================================

@router.post("", status_code=201)
def create_task(
    data: TaskCreate,
    user=Depends(get_current_user)
):

    validate_task(
        data.task_name,
        data.priority
    )

    task_id = "TASK" + uuid.uuid4().hex.upper()

    with user_connection(user["id"]) as conn:

        target = get_owned_target(
            conn,
            data.target_id,
            user["id"]
        )

        estimated_hours = (
            data.estimated_hours
            if data.estimated_hours is not None
            else estimate_task_hours(
                data.task_name,
                data.task_description
            )
        )

        task_deadline = data.deadline or target["deadline"]

        task = conn.execute(
            """
            INSERT INTO public.tasks (
                task_id,
                user_id,
                target_id,
                task_name,
                task_description,
                deadline,
                priority,
                status,
                estimated_hours,
                created_at
            )
            VALUES (
                %s, %s, %s, %s, %s,
                %s, %s, 'Chua bat dau', %s, %s
            )
            RETURNING *
            """,
            (
                task_id,
                user["id"],
                data.target_id,
                data.task_name.strip(),
                data.task_description.strip(),
                task_deadline,
                data.priority,
                estimated_hours,
                date.today()
            )
        ).fetchone()

        progress = update_progress(
            conn, target, user["id"]
        )

    return {
        "message": "Them cong viec thanh cong",
        "task": task,
        "target_id": data.target_id,
        "target_progress_pct": progress
    }


# =========================================================
# 8. CAP NHAT CONG VIEC
# =========================================================

@router.put("/{task_id}")
def update_task(
    task_id: str,
    data: TaskUpdate,
    user=Depends(get_current_user)
):

    validate_task(
        data.task_name,
        data.priority,
        data.status
    )

    with user_connection(user["id"]) as conn:

        old_task = conn.execute(
            """
            SELECT *
            FROM public.tasks
            WHERE task_id = %s
              AND user_id = %s
            """,
            (task_id, user["id"])
        ).fetchone()

        if old_task is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay cong viec"
            )

        target = get_owned_target(
            conn,
            old_task["target_id"],
            user["id"]
        )

        task = conn.execute(
            """
            UPDATE public.tasks
            SET task_name = %s,
                task_description = %s,
                deadline = %s,
                priority = %s,
                status = %s,
                estimated_hours =
                    COALESCE(%s, estimated_hours),
                updated_at = %s
            WHERE task_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (
                data.task_name.strip(),
                data.task_description.strip(),
                data.deadline,
                data.priority,
                data.status,
                data.estimated_hours,
                date.today(),
                task_id,
                user["id"]
            )
        ).fetchone()

        if task is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay cong viec"
            )

        progress = update_progress(
            conn, target, user["id"]
        )

    return {
        "message": "Cap nhat cong viec thanh cong",
        "task": task,
        "target_id": old_task["target_id"],
        "target_progress_pct": progress
    }


# =========================================================
# 9. XOA CONG VIEC
# =========================================================

@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        task = conn.execute(
            """
            SELECT *
            FROM public.tasks
            WHERE task_id = %s
              AND user_id = %s
            """,
            (task_id, user["id"])
        ).fetchone()

        if task is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay cong viec"
            )

        target = get_owned_target(
            conn,
            task["target_id"],
            user["id"]
        )

        deleted = conn.execute(
            """
            DELETE FROM public.tasks
            WHERE task_id = %s
              AND user_id = %s
            RETURNING task_id
            """,
            (task_id, user["id"])
        ).fetchone()

        if deleted is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay cong viec"
            )

        progress = update_progress(
            conn, target, user["id"]
        )

    return {
        "message": "Xoa cong viec thanh cong",
        "task_id": task_id,
        "target_id": task["target_id"],
        "target_progress_pct": progress
    }


# =========================================================
# 10. DE XUAT DIEU CHINH LICH HOC
# =========================================================

@schedule_router.get("/recommend/{target_id}")
def recommend_schedule(
    target_id: str,
    available_hours: float = Query(
        default=2,
        gt=0,
        le=24
    ),
    days: int = Query(
        default=7,
        ge=1,
        le=30
    ),
    user=Depends(get_current_user)
):

    user_id = user["id"]
    today = date.today()

    with user_connection(user_id) as conn:

        # Kiem tra quyen so huu muc tieu
        target = conn.execute(
            """
            SELECT target_id, target_name, deadline
            FROM public.targets
            WHERE target_id = %s
              AND user_id = %s
            """,
            (target_id, user_id)
        ).fetchone()

        if target is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay muc tieu"
            )

        # Lay cac cong viec chua hoan thanh
        tasks = conn.execute(
            """
            SELECT
                task_id,
                task_name,
                task_description,
                deadline,
                priority,
                status,
                estimated_hours
            FROM public.tasks
            WHERE target_id = %s
              AND user_id = %s
              AND status <> 'Hoan thanh'
            ORDER BY
                CASE priority
                    WHEN 'Cao' THEN 1
                    WHEN 'Trung binh' THEN 2
                    WHEN 'Thap' THEN 3
                    ELSE 4
                END,
                deadline ASC,
                task_id
            """,
            (target_id, user_id)
        ).fetchall()

    # Neu khong con cong viec
    if not tasks:
        return {
            "target_id": target_id,
            "target_name": target["target_name"],
            "available_hours_per_day": available_hours,
            "days": days,
            "total_task_hours": 0,
            "scheduled_hours": 0,
            "unscheduled_hours": 0,
            "overdue": False,
            "message": "Muc tieu khong con cong viec can thuc hien.",
            "recommendations": []
        }

    # Sap xep uu tien
    priority_order = {
        "Cao": 1,
        "Trung binh": 2,
        "Thap": 3
    }

    tasks = sorted(
        tasks,
        key=lambda task: (
            priority_order.get(task["priority"], 4),
            task["deadline"] or date.max,
            task["task_id"]
        )
    )

    # Tao danh sach cong viec can phan bo
    pending_tasks = []

    total_task_hours = 0.0
    overdue = False

    for task in tasks:

        estimated = task["estimated_hours"]

        if estimated is None or float(estimated) <= 0:
            estimated = estimate_task_hours(
                task["task_name"],
                task["task_description"] or ""
            )

        remaining = float(estimated)

        total_task_hours += remaining

        if task["deadline"] and task["deadline"] < today:
            overdue = True

        pending_tasks.append({
            "task_id": task["task_id"],
            "task_name": task["task_name"],
            "priority": task["priority"],
            "deadline": task["deadline"],
            "remaining_hours": remaining
        })

    # PHAN BO CONG VIEC THEO NGAY
    recommendations = []

    for day_index in range(days):

        current_date = today + timedelta(days=day_index)
        remaining_daily_hours = float(available_hours)

        for task in pending_tasks:

            if remaining_daily_hours <= 0:
                break

            if task["remaining_hours"] <= 0:
                continue

            allocated = min(
                task["remaining_hours"],
                remaining_daily_hours
            )

            recommendations.append({
                "date": current_date.isoformat(),
                "task_id": task["task_id"],
                "task_name": task["task_name"],
                "priority": task["priority"],
                "deadline": (
                    task["deadline"].isoformat()
                    if task["deadline"]
                    else None
                ),
                "allocated_hours": round(allocated, 2)
            })

            task["remaining_hours"] = round(
                task["remaining_hours"] - allocated,
                2
            )

            remaining_daily_hours = round(
                remaining_daily_hours - allocated,
                2
            )

    # TONG HOP KET QUA
    scheduled_hours = round(
        sum(
            item["allocated_hours"]
            for item in recommendations
        ),
        2
    )

    unscheduled_hours = round(
        sum(
            task["remaining_hours"]
            for task in pending_tasks
        ),
        2
    )

    if unscheduled_hours > 0:
        message = (
            "Da phan bo lich hoc trong khoang thoi gian yeu cau. "
            "Mot so cong viec van chua duoc xep lich."
        )
    else:
        message = (
            "Da phan bo tat ca cong viec vao lich hoc de xuat."
        )

    return {
        "target_id": target_id,
        "target_name": target["target_name"],
        "available_hours_per_day": available_hours,
        "days": days,
        "total_task_hours": round(total_task_hours, 2),
        "scheduled_hours": scheduled_hours,
        "unscheduled_hours": unscheduled_hours,
        "overdue": overdue,
        "message": message,
        "recommendations": recommendations
    }

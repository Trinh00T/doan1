
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from datetime import date, timedelta

from auth import get_current_user
from storage import user_connection

router = APIRouter(
    prefix="/api/targets",
    tags=["Targets"]
)


class TargetCreate(BaseModel):
    student_id: str = ""
    subject_id: str = Field(min_length=1)
    target_name: str = Field(min_length=3)
    target_description: str = ""
    duration_days: int = Field(gt=0, le=3650)


class TargetUpdate(BaseModel):
    target_name: str = Field(min_length=3)
    target_description: str = ""
    start_date: date
    deadline: date


# =========================================================
# 1. DONG BO TRANG THAI MUC TIEU
# =========================================================

def normalize_target_statuses(conn, user_id):
    """
    Quy tac:
    - Tien do >= 100%: Hoan thanh.
    - Muc tieu chua hoan thanh: Dang thuc hien.
    - Khong tu dong danh dau Qua han.
    - Cap nhat truc tiep du lieu trong Supabase.
    """

    conn.execute(
        """
        UPDATE public.targets
        SET
            status = CASE
                WHEN COALESCE(target_completion_pct, 0) >= 100
                THEN 'Hoan thanh'
                ELSE 'Dang thuc hien'
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE user_id = %s
          AND (
              status IS DISTINCT FROM
              CASE
                  WHEN COALESCE(target_completion_pct, 0) >= 100
                  THEN 'Hoan thanh'
                  ELSE 'Dang thuc hien'
              END
          )
        """,
        (user_id,)
    )


# =========================================================
# 2. CAU LENH LAY DANH SACH MUC TIEU
# =========================================================

def get_targets_query():
    return """
        SELECT
            *,
            CASE
                WHEN COALESCE(target_completion_pct, 0) >= 100
                  OR LOWER(TRIM(COALESCE(status, ''))) IN (
                      'hoàn thành',
                      'hoan thanh',
                      'completed'
                  )
                THEN 'Hoàn thành'
                ELSE 'Đang thực hiện'
            END AS effective_status
        FROM public.targets
        WHERE user_id = %s
        ORDER BY
            CASE
                WHEN target_id ~ '^TG[0-9]+$'
                THEN substring(
                    target_id FROM '^TG([0-9]+)$'
                )::BIGINT
                ELSE 0
            END DESC,
            created_at DESC
    """


# =========================================================
# 3. TAO MA MUC TIEU TU DONG
# =========================================================

def generate_target_id(conn):
    """
    Tao ma TG tu dong:
    TG0001, TG0002, TG0003...
    """

    conn.execute(
        "SELECT pg_advisory_xact_lock(781234567)"
    )

    result = conn.execute(
        """
        SELECT COALESCE(
            MAX(
                substring(
                    target_id FROM '^TG([0-9]+)$'
                )::BIGINT
            ),
            0
        ) AS max_number
        FROM public.targets
        WHERE target_id ~ '^TG[0-9]+$'
        """
    ).fetchone()

    next_number = int(result["max_number"] or 0) + 1

    return f"TG{next_number:04d}"


# =========================================================
# 4. LAY DANH SACH MUC TIEU
# =========================================================

@router.get("")
def get_targets(user=Depends(get_current_user)):

    with user_connection(user["id"]) as conn:

        # Dong bo trang thai trong database
        normalize_target_statuses(conn, user["id"])

        targets = conn.execute(
            get_targets_query(),
            (user["id"],)
        ).fetchall()

    return targets


# =========================================================
# 5. THEM MUC TIEU
# =========================================================

@router.post("", status_code=201)
def create_target(
    data: TargetCreate,
    user=Depends(get_current_user)
):

    target_name = data.target_name.strip()
    subject_id = data.subject_id.strip()

    if len(target_name) < 3 or not subject_id:
        raise HTTPException(
            status_code=400,
            detail="Thông tin mục tiêu không hợp lệ"
        )

    start_date = date.today()

    deadline = start_date + timedelta(
        days=data.duration_days - 1
    )

    student_id = f"SV{int(user['id']):04d}"

    with user_connection(user["id"]) as conn:

        target_id = generate_target_id(conn)

        new_target = conn.execute(
            """
            INSERT INTO public.targets (
                target_id,
                user_id,
                student_id,
                subject_id,
                target_name,
                target_description,
                start_date,
                deadline,
                target_completion_pct,
                progress_mode,
                status,
                created_at
            )
            VALUES (
                %s, %s, %s, %s, %s, %s,
                %s, %s, 0,
                'task_based',
                'Dang thuc hien',
                CURRENT_TIMESTAMP
            )
            RETURNING *
            """,
            (
                target_id,
                user["id"],
                student_id,
                subject_id,
                target_name,
                data.target_description.strip(),
                start_date,
                deadline
            )
        ).fetchone()

    return {
        "message": "Thêm mục tiêu thành công",
        "target": new_target
    }


# =========================================================
# 6. CAP NHAT MUC TIEU
# =========================================================

@router.put("/{target_id}")
def update_target(
    target_id: str,
    data: TargetUpdate,
    user=Depends(get_current_user)
):

    if data.deadline < data.start_date:
        raise HTTPException(
            status_code=400,
            detail="Hạn hoàn thành phải sau ngày bắt đầu"
        )

    target_name = data.target_name.strip()

    if len(target_name) < 3:
        raise HTTPException(
            status_code=400,
            detail="Tên mục tiêu phải có ít nhất 3 ký tự"
        )

    with user_connection(user["id"]) as conn:

        target = conn.execute(
            """
            UPDATE public.targets
            SET
                target_name = %s,
                target_description = %s,
                start_date = %s,
                deadline = %s,

                status = CASE
                    WHEN COALESCE(target_completion_pct, 0) >= 100
                    THEN 'Hoan thanh'
                    ELSE 'Dang thuc hien'
                END,

                updated_at = CURRENT_TIMESTAMP

            WHERE target_id = %s
              AND user_id = %s

            RETURNING *
            """,
            (
                target_name,
                data.target_description.strip(),
                data.start_date,
                data.deadline,
                target_id,
                user["id"]
            )
        ).fetchone()

        if target is None:
            raise HTTPException(
                status_code=404,
                detail="Không tìm thấy mục tiêu"
            )

    return {
        "message": "Cập nhật mục tiêu thành công",
        "target": target
    }


# =========================================================
# 7. XOA MUC TIEU
# =========================================================

@router.delete("/{target_id}")
def delete_target(
    target_id: str,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        target = conn.execute(
            """
            DELETE FROM public.targets
            WHERE target_id = %s
              AND user_id = %s
            RETURNING target_id
            """,
            (
                target_id,
                user["id"]
            )
        ).fetchone()

        if target is None:
            raise HTTPException(
                status_code=404,
                detail="Không tìm thấy mục tiêu"
            )

    return {
        "message": "Xóa mục tiêu thành công",
        "target_id": target_id
    }

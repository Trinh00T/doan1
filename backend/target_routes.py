
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from datetime import date, timedelta
import uuid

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


# Quy tắc trạng thái thống nhất cho toàn hệ thống:
# 1. Tiến độ >= 100% hoặc trạng thái hoàn thành => Hoàn thành
# 2. Deadline đã qua => Quá hạn
# 3. Các trường hợp còn lại => Đang thực hiện
def get_targets_query():
    return """
        SELECT
            *,
            CASE
                WHEN COALESCE(target_completion_pct, 0) >= 100
                  OR LOWER(COALESCE(status, '')) IN (
                      'hoàn thành',
                      'hoan thanh',
                      'completed'
                  )
                THEN 'Hoàn thành'

                WHEN deadline < CURRENT_DATE
                THEN 'Quá hạn'

                ELSE 'Đang thực hiện'
            END AS effective_status
        FROM public.targets
        WHERE user_id = %s
        ORDER BY created_at DESC, target_id
    """


@router.get("")
def get_targets(user=Depends(get_current_user)):
    with user_connection(user["id"]) as conn:
        targets = conn.execute(
            get_targets_query(),
            (user["id"],)
        ).fetchall()

    return targets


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
    deadline = start_date + timedelta(days=data.duration_days - 1)

    student_id = f"SV{user['id']:04d}"
    target_id = "TG" + uuid.uuid4().hex.upper()

    with user_connection(user["id"]) as conn:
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
                %s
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
                deadline,
                date.today()
            )
        ).fetchone()

    return {
        "message": "Thêm mục tiêu thành công",
        "target": new_target
    }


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
                updated_at = %s
            WHERE target_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (
                target_name,
                data.target_description.strip(),
                data.start_date,
                data.deadline,
                date.today(),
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

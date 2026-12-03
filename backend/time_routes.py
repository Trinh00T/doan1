import uuid

from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from auth import get_current_user
from storage import user_connection


router = APIRouter(
    prefix="/api/study-time",
    tags=["Study Time"]
)


# 1. DU LIEU THEM THOI GIAN HOC
class StudyTimeCreate(BaseModel):
    target_id: str = Field(min_length=1)
    study_date: date
    study_hours: float = Field(gt=0, le=24)
    description: str = ""


# 2. DU LIEU CAP NHAT THOI GIAN HOC
class StudyTimeUpdate(BaseModel):
    study_date: date
    study_hours: float = Field(gt=0, le=24)
    description: str = ""


# 3. KIEM TRA QUYEN SO HUU MUC TIEU
def require_owned_target(conn, target_id, user_id):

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

    return target


# 4. KIEM TRA TONG THOI GIAN HOC
def validate_hours(
    conn, user_id, study_date,
    study_hours, exclude_id=""
):

    # Khoa tai khoan de tranh ghi dong thoi
    conn.execute(
        "SELECT pg_advisory_xact_lock(%s::bigint)",
        (user_id,)
    )

    result = conn.execute(
        """
        SELECT COALESCE(SUM(study_hours), 0) AS hours
        FROM public.study_time
        WHERE user_id = %s
          AND study_date = %s
          AND time_id != %s
        """,
        (user_id, study_date, exclude_id)
    ).fetchone()

    if float(result["hours"]) + study_hours > 24:
        raise HTTPException(
            status_code=400,
            detail="Tong thoi gian hoc trong ngay khong duoc vuot 24 gio"
        )

    if study_date > date.today():
        raise HTTPException(
            status_code=400,
            detail="Ngay hoc thuc te khong duoc nam trong tuong lai"
        )


# 5. DONG BO THOI GIAN VOI LICH SU TIEN DO
def sync_history(conn, user_id, target_id, study_date):

    conn.execute(
        """
        UPDATE public.progress_history
        SET study_hours = (
            SELECT COALESCE(SUM(study_hours), 0)
            FROM public.study_time
            WHERE user_id = %s
              AND target_id = %s
              AND study_date = %s
        )
        WHERE user_id = %s
          AND target_id = %s
          AND date = %s
        """,
        (
            user_id,
            target_id,
            study_date,
            user_id,
            target_id,
            study_date
        )
    )


# 6. LAY DANH SACH THOI GIAN HOC CA NHAN
@router.get("")
def get_study_time(
    target_id: str | None = None,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        if target_id:
            records = conn.execute(
                """
                SELECT *
                FROM public.study_time
                WHERE user_id = %s
                  AND target_id = %s
                ORDER BY study_date DESC, time_id
                """,
                (user["id"], target_id)
            ).fetchall()

        else:
            records = conn.execute(
                """
                SELECT *
                FROM public.study_time
                WHERE user_id = %s
                ORDER BY study_date DESC, time_id
                """,
                (user["id"],)
            ).fetchall()

    return records


# 7. THEM THOI GIAN HOC
@router.post("", status_code=201)
def create_study_time(
    data: StudyTimeCreate,
    user=Depends(get_current_user)
):

    time_id = "TIME" + uuid.uuid4().hex.upper()

    with user_connection(user["id"]) as conn:

        require_owned_target(
            conn,
            data.target_id,
            user["id"]
        )

        validate_hours(
            conn,
            user["id"],
            data.study_date,
            data.study_hours
        )

        record = conn.execute(
            """
            INSERT INTO public.study_time (
                time_id,
                user_id,
                target_id,
                study_date,
                study_hours,
                description,
                created_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                time_id,
                user["id"],
                data.target_id,
                data.study_date,
                data.study_hours,
                data.description.strip(),
                date.today()
            )
        ).fetchone()

        sync_history(
            conn,
            user["id"],
            data.target_id,
            data.study_date
        )

    return {
        "message": "Them thoi gian hoc thanh cong",
        "record": record
    }


# 8. CAP NHAT THOI GIAN HOC
@router.put("/{time_id}")
def update_study_time(
    time_id: str,
    data: StudyTimeUpdate,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        old_record = conn.execute(
            """
            SELECT *
            FROM public.study_time
            WHERE time_id = %s
              AND user_id = %s
            """,
            (time_id, user["id"])
        ).fetchone()

        if old_record is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay thoi gian hoc"
            )

        require_owned_target(
            conn,
            old_record["target_id"],
            user["id"]
        )

        validate_hours(
            conn,
            user["id"],
            data.study_date,
            data.study_hours,
            time_id
        )

        old_record = conn.execute(
            """
            SELECT *
            FROM public.study_time
            WHERE time_id = %s
              AND user_id = %s
            FOR UPDATE
            """,
            (time_id, user["id"])
        ).fetchone()

        if old_record is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay thoi gian hoc"
            )

        record = conn.execute(
            """
            UPDATE public.study_time
            SET study_date = %s,
                study_hours = %s,
                description = %s,
                updated_at = %s
            WHERE time_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (
                data.study_date,
                data.study_hours,
                data.description.strip(),
                date.today(),
                time_id,
                user["id"]
            )
        ).fetchone()

        # Dong bo ngay hoc cu
        sync_history(
            conn,
            user["id"],
            old_record["target_id"],
            old_record["study_date"]
        )

        # Dong bo ngay hoc moi
        sync_history(
            conn,
            user["id"],
            record["target_id"],
            record["study_date"]
        )

    return {
        "message": "Cap nhat thoi gian hoc thanh cong",
        "record": record
    }


# 9. XOA THOI GIAN HOC
@router.delete("/{time_id}")
def delete_study_time(
    time_id: str,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        record = conn.execute(
            """
            SELECT *
            FROM public.study_time
            WHERE time_id = %s
              AND user_id = %s
            """,
            (time_id, user["id"])
        ).fetchone()

        if record is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay thoi gian hoc"
            )

        require_owned_target(
            conn,
            record["target_id"],
            user["id"]
        )

        conn.execute(
            "SELECT pg_advisory_xact_lock(%s::bigint)",
            (user["id"],)
        )

        deleted = conn.execute(
            """
            DELETE FROM public.study_time
            WHERE time_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (time_id, user["id"])
        ).fetchone()

        if deleted is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay thoi gian hoc"
            )

        sync_history(
            conn,
            user["id"],
            deleted["target_id"],
            deleted["study_date"]
        )

    return {
        "message": "Xoa thoi gian hoc thanh cong",
        "time_id": time_id
    }
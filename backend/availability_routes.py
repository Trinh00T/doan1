import uuid

from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from auth import get_current_user
from storage import user_connection


router = APIRouter(
    prefix="/api/availability",
    tags=["Availability"]
)


# 1. DU LIEU THOI GIAN CO THE HOC
class AvailabilityRequest(BaseModel):
    date: date
    available_hours: float = Field(ge=0, le=24)


# 2. LAY DANH SACH THOI GIAN CO THE HOC
@router.get("")
def get_availability(
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        records = conn.execute(
            """
            SELECT *
            FROM public.availability
            WHERE user_id = %s
            ORDER BY date DESC
            """,
            (user["id"],)
        ).fetchall()

    return records


# 3. THEM HOAC CAP NHAT THOI GIAN CO THE HOC
@router.post("")
def save_availability(
    data: AvailabilityRequest,
    user=Depends(get_current_user)
):

    availability_id = "AV" + uuid.uuid4().hex.upper()

    with user_connection(user["id"]) as conn:

        record = conn.execute(
            """
            INSERT INTO public.availability (
                availability_id,
                user_id,
                date,
                available_hours
            )
            VALUES (%s, %s, %s, %s)

            ON CONFLICT (user_id, date)
            DO UPDATE SET
                available_hours =
                    EXCLUDED.available_hours

            RETURNING *
            """,
            (
                availability_id,
                user["id"],
                data.date,
                data.available_hours
            )
        ).fetchone()

        # Dong bo lich su tien do
        conn.execute(
            """
            UPDATE public.progress_history
            SET available_hours = %s
            WHERE user_id = %s
              AND date = %s
            """,
            (
                data.available_hours,
                user["id"],
                data.date
            )
        )

    return {
        "message": "Luu thoi gian co the hoc thanh cong",
        "record": record
    }


# 4. XOA THOI GIAN CO THE HOC
@router.delete("/{availability_id}")
def delete_availability(
    availability_id: str,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        record = conn.execute(
            """
            DELETE FROM public.availability
            WHERE availability_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (
                availability_id,
                user["id"]
            )
        ).fetchone()

        if record is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay thoi gian co the hoc"
            )

        # Xoa gia tri tuong ung trong lich su
        conn.execute(
            """
            UPDATE public.progress_history
            SET available_hours = NULL
            WHERE user_id = %s
              AND date = %s
            """,
            (
                user["id"],
                record["date"]
            )
        )

    return {
        "message": "Xoa thoi gian co the hoc thanh cong",
        "availability_id": availability_id
    }
import uuid

from urllib.parse import urlparse
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from auth import get_current_user
from storage import user_connection


router = APIRouter(
    prefix="/api/resources",
    tags=["Resources"]
)


# 1. DU LIEU THEM TAI NGUYEN
class ResourceCreate(BaseModel):
    target_id: str = Field(min_length=1)
    resource_name: str = Field(min_length=2)
    resource_type: str = Field(min_length=1)
    resource_url: str = ""
    description: str = ""


# 2. DU LIEU CAP NHAT TAI NGUYEN
class ResourceUpdate(BaseModel):
    resource_name: str = Field(min_length=2)
    resource_type: str = Field(min_length=1)
    resource_url: str = ""
    description: str = ""


# 3. KIEM TRA DUONG DAN
def validate_url(url):

    url = url.strip()

    if not url:
        return ""

    try:
        parsed = urlparse(url)

        if (
            parsed.scheme not in ["http", "https"]
            or not parsed.hostname
        ):
            raise ValueError()

    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Duong dan tai nguyen khong hop le"
        )

    return url


# 4. KIEM TRA THONG TIN TAI NGUYEN
def validate_resource(data):

    if len(data.resource_name.strip()) < 2:
        raise HTTPException(
            status_code=400,
            detail="Ten tai nguyen khong hop le"
        )

    if not data.resource_type.strip():
        raise HTTPException(
            status_code=400,
            detail="Loai tai nguyen khong hop le"
        )

    return validate_url(data.resource_url)


# 5. KIEM TRA QUYEN SO HUU MUC TIEU
def require_owned_target(conn, target_id, user_id):

    target = conn.execute(
        """
        SELECT target_id
        FROM public.targets
        WHERE target_id = %s
          AND user_id = %s
        FOR KEY SHARE
        """,
        (target_id, user_id)
    ).fetchone()

    if target is None:
        raise HTTPException(
            status_code=404,
            detail="Khong tim thay muc tieu"
        )

    return target


# 6. LAY DANH SACH TAI NGUYEN CA NHAN
@router.get("")
def get_resources(
    target_id: str | None = None,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        if target_id:
            resources = conn.execute(
                """
                SELECT *
                FROM public.study_resources
                WHERE user_id = %s
                  AND target_id = %s
                ORDER BY created_at DESC, resource_id
                """,
                (user["id"], target_id)
            ).fetchall()

        else:
            resources = conn.execute(
                """
                SELECT *
                FROM public.study_resources
                WHERE user_id = %s
                ORDER BY created_at DESC, resource_id
                """,
                (user["id"],)
            ).fetchall()

    return resources


# 7. THEM TAI NGUYEN
@router.post("", status_code=201)
def create_resource(
    data: ResourceCreate,
    user=Depends(get_current_user)
):

    resource_url = validate_resource(data)

    resource_id = "RES" + uuid.uuid4().hex.upper()

    with user_connection(user["id"]) as conn:

        require_owned_target(
            conn,
            data.target_id,
            user["id"]
        )

        resource = conn.execute(
            """
            INSERT INTO public.study_resources (
                resource_id,
                user_id,
                target_id,
                resource_name,
                resource_type,
                resource_url,
                description
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                resource_id,
                user["id"],
                data.target_id,
                data.resource_name.strip(),
                data.resource_type.strip(),
                resource_url,
                data.description.strip()
            )
        ).fetchone()

    return {
        "message": "Them tai nguyen thanh cong",
        "resource": resource
    }


# 8. CAP NHAT TAI NGUYEN
@router.put("/{resource_id}")
def update_resource(
    resource_id: str,
    data: ResourceUpdate,
    user=Depends(get_current_user)
):

    resource_url = validate_resource(data)

    with user_connection(user["id"]) as conn:

        resource = conn.execute(
            """
            UPDATE public.study_resources
            SET resource_name = %s,
                resource_type = %s,
                resource_url = %s,
                description = %s
            WHERE resource_id = %s
              AND user_id = %s
            RETURNING *
            """,
            (
                data.resource_name.strip(),
                data.resource_type.strip(),
                resource_url,
                data.description.strip(),
                resource_id,
                user["id"]
            )
        ).fetchone()

        if resource is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay tai nguyen"
            )

    return {
        "message": "Cap nhat tai nguyen thanh cong",
        "resource": resource
    }


# 9. XOA TAI NGUYEN
@router.delete("/{resource_id}")
def delete_resource(
    resource_id: str,
    user=Depends(get_current_user)
):

    with user_connection(user["id"]) as conn:

        resource = conn.execute(
            """
            DELETE FROM public.study_resources
            WHERE resource_id = %s
              AND user_id = %s
            RETURNING resource_id
            """,
            (resource_id, user["id"])
        ).fetchone()

        if resource is None:
            raise HTTPException(
                status_code=404,
                detail="Khong tim thay tai nguyen"
            )

    return {
        "message": "Xoa tai nguyen thanh cong",
        "resource_id": resource_id
    }
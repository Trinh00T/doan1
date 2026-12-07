
import os
import bcrypt
import jwt
import psycopg

from pathlib import Path
from dotenv import load_dotenv
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field

from storage import get_connection


# 1. CAU HINH MOI TRUONG
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("Chua cau hinh JWT_SECRET_KEY")

ALGORITHM = "HS256"
TOKEN_ISSUER = "studyprogress-supabase"

router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"]
)

security = HTTPBearer()


# 2. DU LIEU DANG KY
class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2)
    email: EmailStr
    password: str = Field(min_length=8)


# 3. DU LIEU DANG NHAP
class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# 4. DANG KY TAI KHOAN
@router.post("/register", status_code=201)
def register(data: RegisterRequest):

    email = str(data.email).strip().lower()
    full_name = data.full_name.strip()
    password = data.password.encode("utf-8")

    if len(full_name) < 2:
        raise HTTPException(
            status_code=400,
            detail="Ho ten phai co it nhat 2 ky tu"
        )

    if len(password) > 72:
        raise HTTPException(
            status_code=400,
            detail="Mat khau qua dai"
        )

    password_hash = bcrypt.hashpw(
        password,
        bcrypt.gensalt()
    ).decode("utf-8")

    try:
        with get_connection() as conn:
            user = conn.execute(
                """
                INSERT INTO public.users (
                    full_name,
                    email,
                    password_hash
                )
                VALUES (%s, %s, %s)
                RETURNING id, full_name, email
                """,
                (full_name, email, password_hash)
            ).fetchone()

    except psycopg.errors.UniqueViolation:
        raise HTTPException(
            status_code=409,
            detail="Email da duoc dang ky"
        )

    return {
        "message": "Dang ky thanh cong",
        "user": user
    }


# 5. DANG NHAP
@router.post("/login")
def login(data: LoginRequest):

    email = str(data.email).strip().lower()
    password = data.password.encode("utf-8")

    if len(password) > 72:
        raise HTTPException(
            status_code=401,
            detail="Email hoac mat khau khong dung"
        )

    with get_connection() as conn:
        user = conn.execute(
            """
            SELECT
                id,
                full_name,
                email,
                password_hash
            FROM public.users
            WHERE LOWER(TRIM(email)) = %s
            LIMIT 1
            """,
            (email,)
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Email hoac mat khau khong dung"
        )

    try:
        password_hash = user["password_hash"]

        if isinstance(password_hash, str):
            password_hash = password_hash.encode("utf-8")

        password_valid = bcrypt.checkpw(
            password,
            password_hash
        )

    except (ValueError, TypeError, AttributeError):
        password_valid = False

    if not password_valid:
        raise HTTPException(
            status_code=401,
            detail="Email hoac mat khau khong dung"
        )

    # TAO JWT TOKEN
    expire = datetime.now(timezone.utc) + timedelta(hours=2)

    token = jwt.encode(
        {
            "sub": str(user["id"]),
            "full_name": user["full_name"],
            "email": user["email"],
            "exp": expire,
            "iss": TOKEN_ISSUER
        },
        SECRET_KEY,
        algorithm=ALGORITHM
    )

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "full_name": user["full_name"],
            "email": user["email"]
        }
    }


# 6. XAC MINH TAI KHOAN
def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            issuer=TOKEN_ISSUER,
            options={
                "require": ["sub", "exp", "iss"]
            }
        )

        user_id = int(payload["sub"])

        # LAY THONG TIN TU JWT
        if (
            "full_name" in payload
            and "email" in payload
        ):
            return {
                "id": user_id,
                "full_name": payload["full_name"],
                "email": payload["email"]
            }

    except (
        jwt.PyJWTError,
        ValueError,
        KeyError,
        TypeError
    ):
        raise HTTPException(
            status_code=401,
            detail="Token khong hop le hoac het han"
        )

    # TUONG THICH VOI TOKEN CU
    with get_connection() as conn:
        user = conn.execute(
            """
            SELECT id, full_name, email
            FROM public.users
            WHERE id = %s
            """,
            (user_id,)
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Tai khoan khong ton tai"
        )

    return user


# 7. LAY THONG TIN TAI KHOAN
@router.get("/me")
def get_me(user=Depends(get_current_user)):
    return user

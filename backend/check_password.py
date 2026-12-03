import bcrypt
from getpass import getpass
from storage import get_connection

email = "student.demo@gmail.com"
password = getpass("Nhap mat khau dang dang nhap: ")

with get_connection() as conn:
    user = conn.execute(
        """
        SELECT id, email, password_hash
        FROM public.users
        WHERE LOWER(email) = LOWER(%s)
        """,
        (email,)
    ).fetchone()

if not user:
    print("KHONG TIM THAY TAI KHOAN")
else:
    stored_hash = user["password_hash"]

    if isinstance(stored_hash, str):
        stored_hash = stored_hash.encode("utf-8")

    try:
        matched = bcrypt.checkpw(
            password.encode("utf-8"),
            stored_hash
        )
        print("USER ID:", user["id"])
        print("KET QUA:", "MAT KHAU KHOP" if matched else "MAT KHAU KHONG KHOP")
    except ValueError:
        print("PASSWORD HASH KHONG DUNG DINH DANG BCRYPT")
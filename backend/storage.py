
import os
from pathlib import Path
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv


# DUONG DAN THU MUC BACKEND
BASE_DIR = Path(__file__).resolve().parent

# DOC FILE .ENV TRONG THU MUC BACKEND
load_dotenv(BASE_DIR / ".env")


# KET NOI SUPABASE
def get_connection():
    password = os.getenv("DB_PASSWORD")

    if not password:
        raise RuntimeError(
            "Chua cau hinh DB_PASSWORD. "
            "Vui long kiem tra file backend/.env"
        )

    return psycopg.connect(
        host="aws-0-ap-southeast-2.pooler.supabase.com",
        port=5432,
        dbname="postgres",
        user="studyprogress_app.mzcfdujxyvucxwfyvogl",
        password=password,
        sslmode="require",
        connect_timeout=15,
        row_factory=dict_row
    )


# KET NOI DATABASE THEO TAI KHOAN
@contextmanager
def user_connection(user_id):

    with get_connection() as conn:

        with conn.transaction():

            # THIET LAP RLS CHO TAI KHOAN DANG DANG NHAP
            conn.execute(
                """
                SELECT set_config(
                    'app.user_id',
                    %s,
                    true
                )
                """,
                (str(user_id),)
            )

            yield conn

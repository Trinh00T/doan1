
import os
from pathlib import Path
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from dotenv import load_dotenv


# DUONG DAN THU MUC BACKEND
BASE_DIR = Path(__file__).resolve().parent

# DOC FILE .ENV
load_dotenv(BASE_DIR / ".env")

# LAY MAT KHAU DATABASE
DB_PASSWORD = os.getenv("DB_PASSWORD")

if not DB_PASSWORD:
    raise RuntimeError(
        "Chua cau hinh DB_PASSWORD. "
        "Kiem tra backend/.env hoac Render Environment."
    )


# CAU HINH KET NOI
CONNECTION_CONFIG = {
    "host": "aws-0-ap-southeast-2.pooler.supabase.com",
    "port": 5432,
    "dbname": "postgres",
    "user": "studyprogress_app.mzcfdujxyvucxwfyvogl",
    "password": DB_PASSWORD,
    "sslmode": "require",
    "connect_timeout": 15,
    "row_factory": dict_row,
}


# CONNECTION POOL
pool = ConnectionPool(
    conninfo="",
    kwargs=CONNECTION_CONFIG,
    min_size=1,
    max_size=5,
    timeout=15,
    open=True,
)


# KET NOI DATABASE THONG THUONG
@contextmanager
def get_connection():
    with pool.connection() as conn:
        yield conn


# KET NOI DATABASE THEO TAI KHOAN
@contextmanager
def user_connection(user_id):
    with pool.connection() as conn:
        with conn.transaction():

            # THIET LAP RLS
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


import os
import pandas as pd
import psycopg
from dotenv import load_dotenv


# ==========================================
# 1. CAU HINH
# ==========================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")

load_dotenv(os.path.join(BASE_DIR, ".env"))

USER_ID = 4

DB_PASSWORD = os.getenv("DB_PASSWORD")

if not DB_PASSWORD:
    raise RuntimeError(
        "Chua cau hinh DB_PASSWORD trong file .env"
    )


# ==========================================
# 2. KET NOI SUPABASE
# ==========================================

def get_connection():
    return psycopg.connect(
        host="aws-0-ap-southeast-2.pooler.supabase.com",
        port=5432,
        dbname="postgres",
        user="studyprogress_app.mzcfdujxyvucxwfyvogl",
        password=DB_PASSWORD,
        sslmode="require",
        connect_timeout=15,
        row_factory=psycopg.rows.dict_row
    )


# ==========================================
# 3. DOC FILE CSV
# ==========================================

def read_csv(filename):
    path = os.path.join(DATA_DIR, filename)

    if not os.path.exists(path):
        raise FileNotFoundError(
            f"Khong tim thay file: {path}"
        )

    df = pd.read_csv(path)

    df = df.astype(object).where(
        pd.notna(df), None
    )

    print(f"Da doc: {filename} - {len(df)} dong")

    return df


# ==========================================
# 4. KIEM TRA COT
# ==========================================

def check_columns(df, required_columns, filename):
    missing = [
        col for col in required_columns
        if col not in df.columns
    ]

    if missing:
        raise ValueError(
            f"{filename} thieu cac cot: {missing}"
        )


# ==========================================
# 5. CHUYEN DU LIEU
# ==========================================

def records(df, columns):
    return [
        tuple(row)
        for row in df[columns].itertuples(
            index=False,
            name=None
        )
    ]


# ==========================================
# 6. NHAP DU LIEU
# ==========================================

def insert_many(cur, table, columns, rows):
    if not rows:
        return

    col_names = ", ".join(columns)
    placeholders = ", ".join(
        ["%s"] * len(columns)
    )

    sql = f"""
        INSERT INTO public.{table} ({col_names})
        VALUES ({placeholders})
    """

    cur.executemany(sql, rows)


# ==========================================
# 7. KIEM TRA LIEN KET DU LIEU
# ==========================================

def validate_relationships(
    students,
    subjects,
    targets,
    tasks,
    logs,
    availability
):

    student_ids = set(students["student_id"])
    subject_ids = set(subjects["subject_id"])
    target_ids = set(targets["target_id"])

    # Kiem tra Targets
    if not set(targets["student_id"]).issubset(student_ids):
        raise ValueError(
            "Targets co student_id khong ton tai trong Students"
        )

    if not set(targets["subject_id"]).issubset(subject_ids):
        raise ValueError(
            "Targets co subject_id khong ton tai trong Subjects"
        )

    # Kiem tra Tasks
    if not set(tasks["target_id"]).issubset(target_ids):
        raise ValueError(
            "Tasks co target_id khong ton tai trong Targets"
        )

    # Kiem tra Progress Logs
    if not set(logs["target_id"]).issubset(target_ids):
        raise ValueError(
            "Progress Logs co target_id khong ton tai trong Targets"
        )

    # Kiem tra student_id
    target_students = targets.set_index(
        "target_id"
    )["student_id"]

    task_students = tasks["target_id"].map(
        target_students
    )

    log_students = logs["target_id"].map(
        target_students
    )

    if not task_students.equals(tasks["student_id"]):
        raise ValueError(
            "student_id trong Tasks khong khop voi Targets"
        )

    if not log_students.equals(logs["student_id"]):
        raise ValueError(
            "student_id trong Progress Logs khong khop voi Targets"
        )

    # Kiem tra Availability
    if not set(availability["student_id"]).issubset(student_ids):
        raise ValueError(
            "Availability co student_id khong ton tai trong Students"
        )

    print("Kiem tra lien ket du lieu: THANH CONG")


# ==========================================
# 8. KHOI PHUC DU LIEU
# ==========================================

def main():

    print("\n========== BAT DAU KHOI PHUC ==========\n")

    # Doc 6 file CSV
    students = read_csv("Students.csv")
    subjects = read_csv("Subjects.csv")
    targets = read_csv("Targets.csv")
    tasks = read_csv("Tasks.csv")
    logs = read_csv("Progress_Logs.csv")
    availability = read_csv("Availability.csv")

    # Doi ten due_date thanh deadline
    if "due_date" in tasks.columns:
        tasks.rename(
            columns={"due_date": "deadline"},
            inplace=True
        )

    # Kiem tra cot Students
    check_columns(
        students,
        [
            "student_id", "full_name", "gender",
            "year_of_study", "major", "email", "created_at"
        ],
        "Students.csv"
    )

    # Kiem tra cot Subjects
    check_columns(
        subjects,
        [
            "lesson_id", "subject_id", "subject_name",
            "chapter", "lesson_order", "lesson_name",
            "estimated_minutes", "estimate_type",
            "source_name", "source_url",
            "source_section", "content_origin"
        ],
        "Subjects.csv"
    )

    # Kiem tra cot Targets
    check_columns(
        targets,
        [
            "target_id", "student_id", "subject_id",
            "target_name", "target_description",
            "start_date", "deadline",
            "target_completion_pct", "status", "created_at"
        ],
        "Targets.csv"
    )

    # Kiem tra cot Tasks
    check_columns(
        tasks,
        [
            "task_id", "target_id", "student_id",
            "subject_id", "task_name", "deadline",
            "priority", "status", "estimated_hours"
        ],
        "Tasks.csv"
    )

    # Kiem tra cot Progress Logs
    check_columns(
        logs,
        [
            "log_id", "student_id", "target_id",
            "subject_id", "date", "planned_progress_pct",
            "actual_progress_pct", "progress_gap_pct",
            "study_hours", "available_hours",
            "completed_tasks", "overdue_tasks",
            "remaining_work_pct", "status", "data_source"
        ],
        "Progress_Logs.csv"
    )

    # Kiem tra cot Availability
    check_columns(
        availability,
        [
            "availability_id", "student_id",
            "date", "available_hours"
        ],
        "Availability.csv"
    )

    # Dong bo subject_id theo Targets
    subject_map = targets.set_index(
        "target_id"
    )["subject_id"]

    tasks["subject_id"] = tasks["target_id"].map(
        subject_map
    )

    logs["subject_id"] = logs["target_id"].map(
        subject_map
    )

    if tasks["subject_id"].isna().any():
        raise ValueError(
            "Tasks co target_id khong hop le"
        )

    if logs["subject_id"].isna().any():
        raise ValueError(
            "Progress Logs co target_id khong hop le"
        )

    # Kiem tra lien ket
    validate_relationships(
        students,
        subjects,
        targets,
        tasks,
        logs,
        availability
    )

    # Kiem tra ID trung
    unique_checks = [
        (students, "student_id", "Students"),
        (subjects, "lesson_id", "Subjects"),
        (targets, "target_id", "Targets"),
        (tasks, "task_id", "Tasks"),
        (logs, "log_id", "Progress Logs"),
        (availability, "availability_id", "Availability")
    ]

    for df, column, name in unique_checks:

        if df[column].duplicated().any():
            raise ValueError(
                f"{name} co gia tri {column} bi trung"
            )

    # Gan user_id = 4
    for df in [
        students,
        subjects,
        targets,
        tasks,
        logs,
        availability
    ]:
        df.insert(0, "user_id", USER_ID)

    # So dong mong doi
    expected = {
        "students": 100,
        "subjects": 69,
        "targets": 300,
        "tasks": 2400,
        "progress_history": 18000,
        "availability": 6000
    }

    actual = {
        "students": len(students),
        "subjects": len(subjects),
        "targets": len(targets),
        "tasks": len(tasks),
        "progress_history": len(logs),
        "availability": len(availability)
    }

    if actual != expected:
        raise ValueError(
            f"So dong khong dung!\n"
            f"Mong doi: {expected}\n"
            f"Thuc te: {actual}"
        )

    print("\nKiem tra so dong: THANH CONG")

    # ======================================
    # 9. ANH XA COT DATABASE
    # ======================================

    students_cols = [
        "user_id", "student_id", "full_name",
        "gender", "year_of_study", "major",
        "email", "created_at"
    ]

    subjects_cols = [
        "user_id", "lesson_id", "subject_id",
        "subject_name", "chapter", "lesson_order",
        "lesson_name", "estimated_minutes",
        "estimate_type", "source_name",
        "source_url", "source_section", "content_origin"
    ]

    targets_cols = [
        "target_id", "user_id", "student_id",
        "subject_id", "target_name",
        "target_description", "start_date",
        "deadline", "target_completion_pct",
        "status", "created_at"
    ]

    tasks_cols = [
        "task_id", "user_id", "target_id",
        "task_name", "deadline", "priority",
        "status", "estimated_hours"
    ]

    logs_cols = [
        "log_id", "user_id", "student_id",
        "target_id", "subject_id", "date",
        "planned_progress_pct", "actual_progress_pct",
        "progress_gap_pct", "study_hours",
        "available_hours", "completed_tasks",
        "overdue_tasks", "remaining_work_pct",
        "status", "data_source"
    ]

    availability_cols = [
        "availability_id", "user_id", "student_id",
        "date", "available_hours"
    ]

    # ======================================
    # 10. KET NOI VA NHAP DU LIEU
    # ======================================

    with get_connection() as conn:

        with conn.transaction():

            with conn.cursor() as cur:

                # THIET LAP RLS CHO STUDENT
                cur.execute(
                    """
                    SELECT set_config(
                        'app.user_id',
                        %s,
                        true
                    )
                    """,
                    (str(USER_ID),)
                )

                print(
                    "\nDa thiet lap RLS cho user_id =",
                    USER_ID
                )

                # Kiem tra tai khoan
                cur.execute(
                    """
                    SELECT id
                    FROM public.users
                    WHERE id = %s
                    """,
                    (USER_ID,)
                )

                if not cur.fetchone():
                    raise ValueError(
                        "Khong tim thay tai khoan Student user_id=4"
                    )

                # Kiem tra cac bang da co du lieu
                tables = [
                    "students",
                    "subjects",
                    "targets",
                    "tasks",
                    "progress_history",
                    "availability"
                ]

                for table in tables:

                    cur.execute(
                        f"""
                        SELECT COUNT(*) AS total
                        FROM public.{table}
                        WHERE user_id = %s
                        """,
                        (USER_ID,)
                    )

                    count = cur.fetchone()["total"]

                    if count > 0:
                        raise ValueError(
                            f"Bang {table} da co {count} dong "
                            f"cua user_id={USER_ID}. "
                            f"Dung de tranh nhap trung du lieu."
                        )

                print(
                    "\nTai khoan va cac bang da duoc kiem tra."
                )

                # Nhap Students
                insert_many(
                    cur,
                    "students",
                    students_cols,
                    records(students, students_cols)
                )

                print("Da nhap Students")

                # Nhap Subjects
                insert_many(
                    cur,
                    "subjects",
                    subjects_cols,
                    records(subjects, subjects_cols)
                )

                print("Da nhap Subjects")

                # Nhap Targets
                insert_many(
                    cur,
                    "targets",
                    targets_cols,
                    records(targets, targets_cols)
                )

                print("Da nhap Targets")

                # Nhap Tasks
                insert_many(
                    cur,
                    "tasks",
                    tasks_cols,
                    records(tasks, tasks_cols)
                )

                print("Da nhap Tasks")

                # Nhap Progress History
                insert_many(
                    cur,
                    "progress_history",
                    logs_cols,
                    records(logs, logs_cols)
                )

                print("Da nhap Progress History")

                # Nhap Availability
                insert_many(
                    cur,
                    "availability",
                    availability_cols,
                    records(availability, availability_cols)
                )

                print("Da nhap Availability")

                # Kiem tra so dong sau khi nhap
                for table, expected_count in expected.items():

                    cur.execute(
                        f"""
                        SELECT COUNT(*) AS total
                        FROM public.{table}
                        WHERE user_id = %s
                        """,
                        (USER_ID,)
                    )

                    actual_count = cur.fetchone()["total"]

                    if actual_count != expected_count:
                        raise ValueError(
                            f"Bang {table}: "
                            f"mong doi {expected_count}, "
                            f"thuc te {actual_count}"
                        )

    # ======================================
    # 11. KET QUA
    # ======================================

    print("\n====================================")
    print("KHOI PHUC DU LIEU THANH CONG!")
    print("Tai khoan: Student")
    print("User ID:", USER_ID)
    print("------------------------------------")

    for table, count in expected.items():
        print(f"{table}: {count} dong")

    print("------------------------------------")
    print("Tong so ban ghi:", sum(expected.values()))
    print("====================================")


# ==========================================
# 12. CHAY CHUONG TRINH
# ==========================================

if __name__ == "__main__":
    main()

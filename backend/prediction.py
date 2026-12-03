
# PREDICTION.PY - STUDYPROGRESS
# DU BAO TIEN DO BANG LINEAR REGRESSION

from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from storage import user_connection


# 1. TAI MO HINH DA HUAN LUYEN

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = (
    BASE_DIR / "models" / "linear_regression.joblib"
)

if not MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Khong tim thay mo hinh: {MODEL_PATH}"
    )

model_data = joblib.load(MODEL_PATH)

model = model_data["model"]
features = list(model_data["features"])


# CAC COT DU LIEU CAN LAY TU DATABASE
REQUIRED_COLUMNS = [
    "actual_progress_pct",
    "planned_progress_pct",
    "progress_gap_pct",
    "study_hours",
    "available_hours",
    "completed_tasks",
    "overdue_tasks",
    "remaining_work_pct",
]


# 2. DU BAO TIEN DO CA NHAN

def predict_target(target_id, user_id):

    # Lay du lieu cua tai khoan dang dang nhap
    with user_connection(user_id) as conn:

        target = conn.execute(
            """
            SELECT target_id, student_id
            FROM public.targets
            WHERE target_id = %s
              AND user_id = %s
            """,
            (target_id, user_id)
        ).fetchone()

        if target is None:
            return None

        history = conn.execute(
            """
            SELECT
                student_id,
                target_id,
                date,
                actual_progress_pct,
                planned_progress_pct,
                progress_gap_pct,
                study_hours,
                available_hours,
                completed_tasks,
                overdue_tasks,
                remaining_work_pct
            FROM public.progress_history
            WHERE target_id = %s
              AND user_id = %s
            ORDER BY date
            """,
            (target_id, user_id)
        ).fetchall()

    # 3. KIEM TRA DU LIEU

    if not history:
        return None

    df = pd.DataFrame(history)

    df["date"] = pd.to_datetime(
        df["date"],
        errors="coerce"
    )

    # Chuyen cac cot so sang dang numeric
    for column in REQUIRED_COLUMNS:
        df[column] = pd.to_numeric(
            df[column],
            errors="coerce"
        )

    df = (
        df.dropna(
            subset=["date"] + REQUIRED_COLUMNS
        )
        .sort_values("date")
        .reset_index(drop=True)
    )

    # Can it nhat 8 ban ghi
    if len(df) < 8:
        return None

    # Kiem tra 8 ngay gan nhat co lien tiep
    recent_dates = df["date"].tail(8)

    if not recent_dates.diff().dropna().eq(
        pd.Timedelta(days=1)
    ).all():
        return None

    # 4. TAO DAC TRUNG MACHINE LEARNING

    df["lag_1"] = (
        df["actual_progress_pct"].shift(1)
    )

    df["lag_3"] = (
        df["actual_progress_pct"].shift(3)
    )

    df["lag_7"] = (
        df["actual_progress_pct"].shift(7)
    )

    df["rolling_mean_7"] = (
        df["actual_progress_pct"]
        .shift(1)
        .rolling(7)
        .mean()
    )

    df["day_number"] = np.arange(
        1, len(df) + 1
    )

    # Lay ban ghi gan nhat
    latest = df.tail(1).copy()

    # 5. KIEM TRA DAC TRUNG MO HINH

    missing_features = [
        column
        for column in features
        if column not in latest.columns
    ]

    if missing_features:
        raise RuntimeError(
            f"Mo hinh thieu dac trung: {missing_features}"
        )

    if latest[features].isna().any().any():
        return None

    # Dung dung thu tu features khi huan luyen
    X = latest[features]

    # 6. DU BAO BANG LINEAR REGRESSION

    delta = float(
        model.predict(X)[0]
    )

    actual = float(
        latest["actual_progress_pct"].iloc[0]
    )

    predicted = float(
        np.clip(actual + delta, 0, 100)
    )

    forecast_date = (
        latest["date"].iloc[0]
        + pd.Timedelta(days=1)
    )

    # 7. TRA VE KET QUA

    return {
        "student_id": str(
            latest["student_id"].iloc[0]
        ),
        "target_id": str(target_id),
        "date": latest["date"].iloc[0].strftime(
            "%Y-%m-%d"
        ),
        "forecast_date": forecast_date.strftime(
            "%Y-%m-%d"
        ),
        "actual_progress_pct": round(actual, 2),
        "predicted_progress": round(predicted, 2),
        "predicted_change": round(
            predicted - actual, 2
        ),
        "model_name": "Linear Regression"
    }

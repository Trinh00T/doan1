# PREDICTION.PY - STUDYPROGRESS
# DU BAO TIEN DO THEO KHOANG NGAY CUA TUNG MUC TIEU

from pathlib import Path
from datetime import date, timedelta

import joblib
import numpy as np
import pandas as pd

from storage import user_connection


BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "linear_regression.joblib"

if not MODEL_PATH.exists():
    raise FileNotFoundError(f"Khong tim thay mo hinh: {MODEL_PATH}")

model_data = joblib.load(MODEL_PATH)
model = model_data["model"]
features = list(model_data["features"])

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


def _number(value, default=0.0):
    try:
        if pd.isna(value):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def predict_target(target_id, user_id):
    """
    Du bao trong khoang ngay bat dau -> han hoan thanh cua muc tieu.
    - Ngay co progress_history: hien thi tien do thuc te.
    - Ngay sau ban ghi lich su moi nhat: du bao noi tiep den deadline.
    - Ngay chua co lich su va nam truoc ngay moi nhat: de trong, khong tu tao so lieu.
    """

    with user_connection(user_id) as conn:
        target = conn.execute(
            """
            SELECT
                target_id, student_id, start_date, deadline,
                target_completion_pct, status
            FROM public.targets
            WHERE target_id = %s AND user_id = %s
            """,
            (target_id, user_id),
        ).fetchone()

        if target is None:
            return None

        history = conn.execute(
            """
            SELECT
                student_id, target_id, date,
                actual_progress_pct, planned_progress_pct,
                progress_gap_pct, study_hours, available_hours,
                completed_tasks, overdue_tasks, remaining_work_pct
            FROM public.progress_history
            WHERE target_id = %s AND user_id = %s
            ORDER BY date
            """,
            (target_id, user_id),
        ).fetchall()

    if not target.get("start_date") or not target.get("deadline"):
        raise ValueError(
            "Muc tieu chua co ngay bat dau hoac han hoan thanh."
        )

    start_day = pd.to_datetime(target["start_date"]).date()
    end_day = pd.to_datetime(target["deadline"]).date()

    if start_day > end_day:
        raise ValueError("Ngay bat dau cua muc tieu lon hon han hoan thanh.")

    if (end_day - start_day).days > 730:
        raise ValueError("Khoang thoi gian muc tieu qua dai (toi da 730 ngay).")

    target_progress = _number(target.get("target_completion_pct"))
    target_status = str(target.get("status") or "").strip().lower()
    is_completed = (
        target_progress >= 100
        or target_status in {"hoan thanh", "hoàn thành", "completed", "done"}
    )
    is_overdue = (
        not is_completed
        and (
            end_day < date.today()
            or target_status in {"qua han", "quá hạn", "overdue", "late"}
        )
    )

    # Muc tieu hoan thanh/qua han chi hien thi trang thai va lich su,
    # khong chay ML va khong yeu cau 8 ngay lich su.
    if is_completed or is_overdue:
        history_df = pd.DataFrame(history)
        actual_by_day = {}

        if not history_df.empty and "date" in history_df.columns:
            history_df["date"] = pd.to_datetime(
                history_df["date"], errors="coerce"
            )
            if "actual_progress_pct" in history_df.columns:
                history_df["actual_progress_pct"] = pd.to_numeric(
                    history_df["actual_progress_pct"], errors="coerce"
                )
                for _, record in history_df.dropna(
                    subset=["date", "actual_progress_pct"]
                ).iterrows():
                    record_day = record["date"].date()
                    if start_day <= record_day <= end_day:
                        actual_by_day[record_day] = _number(
                            record["actual_progress_pct"]
                        )

        daily = []
        day = start_day
        while day <= end_day:
            value = actual_by_day.get(day)
            daily.append({
                "date": day.isoformat(),
                "actual_progress_pct": (
                    round(value, 2) if value is not None else None
                ),
                "predicted_progress": None,
                "type": "actual" if value is not None else "no_data",
            })
            day += timedelta(days=1)

        latest_history_day = max(actual_by_day) if actual_by_day else None
        return {
            "student_id": str(target["student_id"]),
            "target_id": str(target_id),
            "start_date": start_day.isoformat(),
            "end_date": end_day.isoformat(),
            "date": latest_history_day.isoformat() if latest_history_day else None,
            "forecast_date": None,
            "actual_progress_pct": (
                100.0 if is_completed else round(target_progress, 2)
            ),
            "predicted_progress": None,
            "predicted_change": None,
            "model_name": (
                "Không cần dự báo - mục tiêu đã hoàn thành"
                if is_completed
                else "Không dự báo - mục tiêu đã quá hạn"
            ),
            "target_status": (
                "Đã hoàn thành" if is_completed else "Đã quá hạn"
            ),
            "is_completed": is_completed,
            "is_overdue": is_overdue,
            "is_terminal": True,
            "daily_predictions": daily,
        }

    if not history:
        return None

    df = pd.DataFrame(history)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")

    for column in REQUIRED_COLUMNS:
        df[column] = pd.to_numeric(df[column], errors="coerce")

    df = (
        df.dropna(subset=["date", "actual_progress_pct"])
        .sort_values("date")
        .drop_duplicates(subset=["date"], keep="last")
        .reset_index(drop=True)
    )

    if df.empty:
        return None

    # Ban ghi moi nhat la tien do hien tai. Trong truong hop nguoi dung
    # doi thoi gian muc tieu, ban ghi nay co the cach xa chuoi lich su cu.
    latest = df.iloc[-1]
    latest_day = latest["date"].date()
    actual_latest = _number(latest["actual_progress_pct"])

    # Tim 7 ngay lien tiep gan nhat TRUOC ban ghi hien tai.
    # Khong ghep ngay 30/10 va 07/12 thanh hai ngay lien tiep.
    previous_rows = df[df["date"].dt.date < latest_day].tail(7)

    if len(previous_rows) < 7:
        return None

    previous_dates = previous_rows["date"]
    if not previous_dates.diff().dropna().eq(
        pd.Timedelta(days=1)
    ).all():
        return None

    # Model dung delta next_day_progress. De tao lag cho ngay 07/12,
    # lay hinh dang/toc do cua 7 ngay lien tiep gan nhat trong lich su cu,
    # sau do can chinh muc cuoi chuoi ve tien do hien tai 25%.
    # Day la cac gia tri lag uoc tinh, khong ghi nguoc vao database.
    previous_progress = (
        previous_rows["actual_progress_pct"].astype(float).to_numpy()
    )
    rebase_offset = actual_latest - float(previous_progress[-1])
    rebased_previous = np.clip(
        previous_progress + rebase_offset, 0, 100
    ).tolist()

    # Chuoi 8 gia tri gom 7 lag uoc tinh + tien do thuc te moi nhat.
    progress_values = rebased_previous + [actual_latest]

    for column in REQUIRED_COLUMNS:
        df[column] = df[column].fillna(df[column].median()).fillna(0)

    # Dung trung binh thong tin phu tro tu 7 ban ghi lich su lien tiep gan nhat.
    recent = previous_rows.copy()
    for column in [
        "study_hours", "available_hours",
        "completed_tasks", "overdue_tasks"
    ]:
        recent[column] = pd.to_numeric(recent[column], errors="coerce")

    avg_study_hours = _number(recent["study_hours"].mean())
    avg_available_hours = _number(recent["available_hours"].mean())
    completed_tasks = _number(latest["completed_tasks"])
    overdue_tasks = _number(latest["overdue_tasks"])

    history_map = {
        row["date"].date(): _number(row["actual_progress_pct"])
        for _, row in df.iterrows()
        if start_day <= row["date"].date() <= end_day
    }

    forecast_map = {}
    current_progress = actual_latest
    day_number = max((latest_day - start_day).days + 1, 1)

    next_day = latest_day + timedelta(days=1)
    while next_day <= end_day:
        elapsed = (next_day - start_day).days
        duration = max((end_day - start_day).days, 1)
        planned = float(np.clip(elapsed / duration * 100, 0, 100))

        row = {
            "actual_progress_pct": current_progress,
            "planned_progress_pct": planned,
            "progress_gap_pct": planned - current_progress,
            "study_hours": avg_study_hours,
            "available_hours": avg_available_hours,
            "completed_tasks": completed_tasks,
            "overdue_tasks": overdue_tasks,
            "remaining_work_pct": max(100.0 - current_progress, 0.0),
            "lag_1": progress_values[-1],
            "lag_3": progress_values[-3],
            "lag_7": progress_values[-7],
            "rolling_mean_7": float(np.mean(progress_values[-7:])),
            "day_number": day_number + 1,
        }

        missing_features = [name for name in features if name not in row]
        if missing_features:
            raise RuntimeError(
                f"Mo hinh co dac trung chua duoc tao: {missing_features}"
            )

        X = pd.DataFrame([[row[name] for name in features]], columns=features)

        prediction_type = model_data.get(
            "prediction_type", "next_day_progress_delta"
        )
        model_output = float(model.predict(X)[0])

        if prediction_type == "next_day_progress_delta":
            predicted = current_progress + model_output
        elif prediction_type == "next_day_progress":
            predicted = model_output
        else:
            raise RuntimeError(
                f"Kieu du bao khong duoc ho tro: {prediction_type}"
            )

        predicted = float(np.clip(predicted, current_progress, 100))
        forecast_map[next_day] = predicted

        progress_values.append(predicted)
        current_progress = predicted
        day_number += 1
        next_day += timedelta(days=1)

    # Tao day du tung ngay trong thoi han cua muc tieu.
    daily_predictions = []
    day = start_day
    while day <= end_day:
        if day in history_map:
            daily_predictions.append({
                "date": day.isoformat(),
                "actual_progress_pct": round(history_map[day], 2),
                "predicted_progress": None,
                "type": "actual",
            })
        elif day in forecast_map:
            daily_predictions.append({
                "date": day.isoformat(),
                "actual_progress_pct": None,
                "predicted_progress": round(forecast_map[day], 2),
                "type": "forecast",
            })
        else:
            daily_predictions.append({
                "date": day.isoformat(),
                "actual_progress_pct": None,
                "predicted_progress": None,
                "type": "no_data",
            })
        day += timedelta(days=1)

    first_forecast = next(
        (item for item in daily_predictions if item["type"] == "forecast"),
        None,
    )

    return {
        "student_id": str(latest["student_id"]),
        "target_id": str(target_id),
        "start_date": start_day.isoformat(),
        "end_date": end_day.isoformat(),
        "date": latest_day.isoformat(),
        "forecast_date": (
            latest_day + timedelta(days=1)
        ).isoformat(),
        "actual_progress_pct": round(actual_latest, 2),
        "predicted_progress": (
            first_forecast["predicted_progress"]
            if first_forecast else round(actual_latest, 2)
        ),
        "predicted_change": round(
            (
                first_forecast["predicted_progress"]
                if first_forecast else actual_latest
            ) - actual_latest,
            2,
        ),
        "model_name": "Linear Regression",
        "prediction_type": model_data.get(
            "prediction_type", "next_day_progress_delta"
        ),
        "target_status": "Đang thực hiện",
        "is_completed": False,
        "is_overdue": False,
        "is_terminal": False,
        "daily_predictions": daily_predictions,
    }

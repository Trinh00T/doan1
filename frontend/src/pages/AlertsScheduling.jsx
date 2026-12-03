
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertTriangle,
  CalendarDays,
  RefreshCw,
  Search,
  Clock3,
  CheckCircle2,
  CalendarClock,
  Hourglass,
  AlertCircle,
} from "lucide-react";

const API =
  (import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : "https://studyprogress.onrender.com") + "/api";


// =========================================================
// 1. CAC HAM HO TRO
// =========================================================

function formatNumber(value) {
  return Number(value || 0).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });
}

function formatDate(value) {
  if (!value) return "";

  const parts = String(value).split("-");

  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  return value;
}

function priorityColor(priority) {
  if (priority === "Cao") return "#dc2626";
  if (
    priority === "Trung bình" ||
    priority === "Trung binh"
  ) {
    return "#d97706";
  }

  return "#16a34a";
}

function riskColor(level) {
  if (level === "Cao") return "#dc2626";

  if (
    level === "Trung bình" ||
    level === "Trung binh"
  ) {
    return "#d97706";
  }

  return "#16a34a";
}


// =========================================================
// 2. COMPONENT CHINH
// =========================================================

function AlertsScheduling({ token }) {
  const [alerts, setAlerts] = useState([]);
  const [targets, setTargets] = useState([]);
  const [selectedTarget, setSelectedTarget] = useState("");

  const [availableHours, setAvailableHours] = useState("2");
  const [days, setDays] = useState("7");

  const [schedule, setSchedule] = useState(null);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [error, setError] = useState("");
  const [alertError, setAlertError] = useState("");
  const [scheduleError, setScheduleError] = useState("");

  // HEADER XAC THUC JWT
  const getHeaders = useCallback(() => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  }), [token]);


  // =======================================================
  // 3. TAI DU LIEU MUC TIEU VA CANH BAO
  // =======================================================

  const loadData = useCallback(async (signal) => {
    if (!token) {
      setError("Không tìm thấy access token. Vui lòng đăng nhập lại.");
      setTargets([]);
      setAlerts([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    setAlertError("");

    try {
      const headers = getHeaders();

      const [targetsRes, alertsRes] = await Promise.all([
        fetch(`${API}/targets`, {
          method: "GET",
          headers,
          cache: "no-store",
          signal,
        }),

        fetch(`${API}/alerts`, {
          method: "GET",
          headers,
          cache: "no-store",
          signal,
        }),
      ]);

      const targetsData = await targetsRes.json().catch(() => ({}));

      if (
        targetsRes.status === 401 ||
        targetsRes.status === 403
      ) {
        throw new Error(
          "Phiên đăng nhập hết hạn hoặc không có quyền truy cập mục tiêu."
        );
      }

      if (!targetsRes.ok) {
        throw new Error(
          typeof targetsData.detail === "string"
            ? targetsData.detail
            : `Không thể tải danh sách mục tiêu (HTTP ${targetsRes.status}).`
        );
      }

      if (!Array.isArray(targetsData)) {
        throw new Error("Danh sách mục tiêu không đúng định dạng.");
      }

      if (signal?.aborted) return;

      setTargets(targetsData);

      setSelectedTarget((current) => {
        const ids = targetsData.map((item) =>
          String(item.target_id)
        );

        return ids.includes(current)
          ? current
          : ids[0] || "";
      });

      // XU LY DU LIEU CANH BAO
      const alertsData = await alertsRes.json().catch(() => ({}));

      if (
        alertsRes.status === 401 ||
        alertsRes.status === 403
      ) {
        setAlerts([]);
        setAlertError(
          "Không có quyền truy cập dữ liệu cảnh báo. Vui lòng kiểm tra JWT."
        );
      } else if (alertsRes.status === 404) {
        setAlerts([]);
        setAlertError(
          "Không tìm thấy API /api/alerts trong Backend."
        );
      } else if (!alertsRes.ok) {
        setAlerts([]);
        setAlertError(
          typeof alertsData.detail === "string"
            ? alertsData.detail
            : `Không thể tải dữ liệu cảnh báo (HTTP ${alertsRes.status}).`
        );
      } else if (!Array.isArray(alertsData)) {
        setAlerts([]);
        setAlertError("Dữ liệu cảnh báo không đúng định dạng.");
      } else {
        setAlerts(alertsData);
        setAlertError("");
      }

    } catch (err) {
      if (err.name === "AbortError") return;

      setError(err.message || "Không thể tải dữ liệu.");
      setTargets([]);
      setAlerts([]);

    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token, getHeaders]);


  // =======================================================
  // 4. TU DONG TAI DU LIEU
  // =======================================================

  useEffect(() => {
    const controller = new AbortController();

    loadData(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadData]);


  // =======================================================
  // 5. TAO LICH HOC DE XUAT
  // =======================================================

  async function generateSchedule() {
    if (!token || !selectedTarget) {
      setScheduleError("Vui lòng chọn mục tiêu học tập.");
      return;
    }

    const hours = Number(availableHours);
    const numberOfDays = Number(days);

    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      setScheduleError(
        "Số giờ học mỗi ngày phải lớn hơn 0 và không vượt quá 24 giờ."
      );
      return;
    }

    if (
      !Number.isInteger(numberOfDays) ||
      numberOfDays < 1 ||
      numberOfDays > 30
    ) {
      setScheduleError(
        "Số ngày lập lịch phải là số nguyên từ 1 đến 30."
      );
      return;
    }

    setGenerating(true);
    setScheduleError("");
    setSchedule(null);

    try {
      const params = new URLSearchParams({
        available_hours: String(hours),
        days: String(numberOfDays),
      });

      const response = await fetch(
        `${API}/schedule/recommend/${encodeURIComponent(selectedTarget)}?${params.toString()}`,
        {
          method: "GET",
          headers: getHeaders(),
          cache: "no-store",
        }
      );

      const data = await response.json().catch(() => ({}));

      if (
        response.status === 401 ||
        response.status === 403
      ) {
        throw new Error(
          "Phiên đăng nhập hết hạn hoặc không có quyền tạo lịch học."
        );
      }

      if (response.status === 404) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Không tìm thấy mục tiêu hoặc API đề xuất lịch học."
        );
      }

      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : `Không thể tạo lịch học đề xuất (HTTP ${response.status}).`
        );
      }

      if (!Array.isArray(data.recommendations)) {
        throw new Error(
          "Dữ liệu lịch học trả về không đúng định dạng."
        );
      }

      setSchedule(data);

    } catch (err) {
      setScheduleError(
        err.message || "Không thể tạo lịch học đề xuất."
      );

    } finally {
      setGenerating(false);
    }
  }


  // =======================================================
  // 6. THONG KE CANH BAO
  // =======================================================

  const high = alerts.filter(
    (a) => a.risk_level === "Cao"
  ).length;

  const medium = alerts.filter(
    (a) =>
      a.risk_level === "Trung bình" ||
      a.risk_level === "Trung binh"
  ).length;

  const low = alerts.filter(
    (a) =>
      a.risk_level === "Thấp" ||
      a.risk_level === "Thap"
  ).length;

  const selectedAlert = alerts.find(
    (a) =>
      String(a.target_id) === String(selectedTarget)
  );


  // =======================================================
  // 7. NHOM CONG VIEC THEO NGAY
  // =======================================================

  const groupedRecommendations = useMemo(() => {
    if (!schedule?.recommendations) return [];

    const groups = {};

    schedule.recommendations.forEach((item) => {
      if (!groups[item.date]) {
        groups[item.date] = [];
      }

      groups[item.date].push(item);
    });

    return Object.entries(groups).sort(
      ([dateA], [dateB]) => dateA.localeCompare(dateB)
    );
  }, [schedule]);


  // =======================================================
  // 8. DINH DANG GIAO DIEN
  // =======================================================

  const fieldStyle = {
    width: "100%",
    padding: "11px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: 9,
    background: "#fff",
    fontSize: 14,
    boxSizing: "border-box",
  };

  const cardStyle = {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 20,
    marginBottom: 20,
  };

  const buttonStyle = {
    padding: "11px 17px",
    background: "#4f46e5",
    color: "white",
    border: "none",
    borderRadius: 9,
    fontWeight: 600,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
  };

  const sectionTitleStyle = {
    display: "flex",
    gap: 9,
    alignItems: "center",
  };

  const tableCellStyle = {
    padding: "12px 10px",
    borderBottom: "1px solid #e2e8f0",
    textAlign: "left",
    fontSize: 14,
  };


  // =======================================================
  // 9. GIAO DIEN
  // =======================================================

  return (
    <div style={{ paddingBottom: 30 }}>

      {/* TIEU DE */}
      <div className="page-heading">
        <div>
          <h1>Cảnh báo và điều chỉnh kế hoạch</h1>

          <p>
            Phát hiện chậm tiến độ và đề xuất lịch học
            bằng phương pháp Rule-Based
          </p>
        </div>
      </div>


      {/* ================================================= */}
      {/* TONG QUAN CANH BAO */}
      {/* ================================================= */}

      <div style={cardStyle}>
        <h3 style={sectionTitleStyle}>
          <AlertTriangle size={21} />
          Tổng quan mức độ nguy cơ
        </h3>

        {loading && (
          <p>Đang tải dữ liệu cảnh báo...</p>
        )}

        {error && (
          <p style={{ color: "#dc2626" }}>{error}</p>
        )}

        {alertError && (
          <p style={{ color: "#dc2626" }}>
            {alertError}
          </p>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 12,
            marginTop: 16,
          }}
        >
          {[
            ["Tổng mục tiêu có đánh giá", alerts.length, "#334155"],
            ["Nguy cơ cao", high, "#dc2626"],
            ["Nguy cơ trung bình", medium, "#d97706"],
            ["Nguy cơ thấp", low, "#16a34a"],
          ].map(([label, value, color]) => (
            <div
              key={label}
              style={{
                padding: 16,
                borderRadius: 11,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  color: "#64748b",
                }}
              >
                {label}
              </div>

              <div
                style={{
                  fontSize: 28,
                  fontWeight: 700,
                  color,
                  marginTop: 7,
                }}
              >
                {value}
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => loadData()}
          disabled={loading}
          style={{
            ...buttonStyle,
            background: "#eef2ff",
            color: "#4338ca",
            marginTop: 16,
            opacity: loading ? 0.6 : 1,
          }}
        >
          <RefreshCw size={16} />
          {loading ? "Đang tải..." : "Làm mới cảnh báo"}
        </button>
      </div>


      {/* ================================================= */}
      {/* CANH BAO THEO MUC TIEU */}
      {/* ================================================= */}

      <div style={cardStyle}>
        <h3 style={sectionTitleStyle}>
          <Search size={21} />
          Cảnh báo theo mục tiêu
        </h3>

        <div style={{ maxWidth: 440, margin: "15px 0" }}>
          <label
            htmlFor="alert-target"
            style={{
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            Chọn mục tiêu học tập
          </label>

          <select
            id="alert-target"
            style={{
              ...fieldStyle,
              marginTop: 7,
            }}
            value={selectedTarget}
            disabled={loading || targets.length === 0}
            onChange={(e) => {
              setSelectedTarget(e.target.value);
              setSchedule(null);
              setScheduleError("");
            }}
          >
            {targets.length === 0 && (
              <option value="">Chưa có mục tiêu</option>
            )}

            {targets.map((target) => (
              <option
                key={target.target_id}
                value={target.target_id}
              >
                {target.target_id}
                {target.target_name
                  ? ` - ${target.target_name}`
                  : ""}
              </option>
            ))}
          </select>
        </div>

        {selectedAlert ? (
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: 11,
              padding: 17,
            }}
          >
            <p>
              <strong>Tiến độ kế hoạch:</strong>{" "}
              {formatNumber(selectedAlert.planned_progress_pct)}%
            </p>

            <p>
              <strong>Tiến độ thực tế:</strong>{" "}
              {formatNumber(selectedAlert.actual_progress_pct)}%
            </p>

            <p>
              <strong>Chênh lệch chậm tiến độ:</strong>{" "}
              {formatNumber(selectedAlert.progress_gap_pct)} điểm %
            </p>

            <p>
              <strong>Mức nguy cơ:</strong>{" "}
              <span
                style={{
                  fontWeight: 700,
                  color: riskColor(selectedAlert.risk_level),
                }}
              >
                {selectedAlert.risk_level}
              </span>
            </p>

            <p>
              <strong>Nhận xét:</strong>{" "}
              {selectedAlert.message}
            </p>

            <small style={{ color: "#64748b" }}>
              Phương pháp: Rule-Based Detection
              {" | "}
              Ngày dữ liệu: {formatDate(selectedAlert.date)}
            </small>
          </div>
        ) : (
          <p style={{ color: "#64748b" }}>
            {alertError
              ? "Chưa thể hiển thị cảnh báo do API chưa khả dụng."
              : loading
                ? "Đang tải dữ liệu..."
                : "Chưa có dữ liệu cảnh báo cho mục tiêu này."}
          </p>
        )}
      </div>


      {/* ================================================= */}
      {/* DE XUAT DIEU CHINH LICH HOC */}
      {/* ================================================= */}

      <div style={cardStyle}>
        <h3 style={sectionTitleStyle}>
          <CalendarDays size={21} />
          Đề xuất điều chỉnh lịch học
        </h3>

        <p style={{ color: "#64748b" }}>
          Nhập thời gian có thể học để hệ thống phân bổ
          nhiệm vụ theo mức độ ưu tiên.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 15,
            marginTop: 17,
            marginBottom: 18,
          }}
        >
          <div>
            <label
              htmlFor="available-hours"
              style={{
                fontWeight: 600,
                fontSize: 14,
              }}
            >
              Số giờ học mỗi ngày
            </label>

            <input
              id="available-hours"
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              value={availableHours}
              onChange={(e) => setAvailableHours(e.target.value)}
              style={{
                ...fieldStyle,
                marginTop: 7,
              }}
            />
          </div>

          <div>
            <label
              htmlFor="schedule-days"
              style={{
                fontWeight: 600,
                fontSize: 14,
              }}
            >
              Số ngày lập lịch
            </label>

            <input
              id="schedule-days"
              type="number"
              min="1"
              max="30"
              step="1"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              style={{
                ...fieldStyle,
                marginTop: 7,
              }}
            />
          </div>
        </div>

        <button
          type="button"
          style={{
            ...buttonStyle,
            background: "#7c00e8",
            opacity: generating ? 0.6 : 1,
          }}
          onClick={generateSchedule}
          disabled={
            generating ||
            loading ||
            !selectedTarget ||
            !(Number(availableHours) > 0) ||
            Number(availableHours) > 24 ||
            !Number.isInteger(Number(days)) ||
            Number(days) < 1 ||
            Number(days) > 30
          }
        >
          <Clock3 size={17} />

          {generating
            ? "Đang tạo lịch..."
            : "Tạo lịch học đề xuất"}
        </button>


        {/* LOI TAO LICH */}
        {scheduleError && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              color: "#dc2626",
              background: "#fef2f2",
              padding: 13,
              borderRadius: 9,
              marginTop: 15,
            }}
          >
            <AlertCircle size={18} />
            <span>{scheduleError}</span>
          </div>
        )}


        {/* ================================================= */}
        {/* KET QUA LICH HOC */}
        {/* ================================================= */}

        {schedule && (
          <div style={{ marginTop: 24 }}>

            <h3 style={{ marginBottom: 15 }}>
              Kết quả đề xuất lịch học
            </h3>

            <div
              style={{
                background: "#f5f3ff",
                border: "1px solid #ddd6fe",
                padding: 16,
                borderRadius: 11,
                marginBottom: 18,
              }}
            >
              <div style={{ fontWeight: 700, color: "#5b21b6" }}>
                {schedule.target_name || schedule.target_id}
              </div>

              <p style={{ color: "#475569", marginTop: 8 }}>
                {schedule.message}
              </p>
            </div>


            {/* CAC CHI SO TONG QUAN */}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
                gap: 12,
                marginBottom: 20,
              }}
            >
              {[
                {
                  label: "Tổng giờ công việc",
                  value: `${formatNumber(schedule.total_task_hours)} giờ`,
                  color: "#334155",
                  icon: <CalendarClock size={19} />,
                },
                {
                  label: "Giờ đã phân bổ",
                  value: `${formatNumber(schedule.scheduled_hours)} giờ`,
                  color: "#16a34a",
                  icon: <CheckCircle2 size={19} />,
                },
                {
                  label: "Giờ chưa phân bổ",
                  value: `${formatNumber(schedule.unscheduled_hours)} giờ`,
                  color: "#d97706",
                  icon: <Hourglass size={19} />,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    padding: 16,
                    borderRadius: 11,
                    border: "1px solid #e2e8f0",
                    background: "#fff",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      color: "#64748b",
                      fontSize: 13,
                    }}
                  >
                    {item.icon}
                    {item.label}
                  </div>

                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: item.color,
                      marginTop: 9,
                    }}
                  >
                    {item.value}
                  </div>
                </div>
              ))}
            </div>


            {/* CANH BAO QUA HAN */}

            {schedule.overdue && (
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: 14,
                  borderRadius: 10,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  marginBottom: 18,
                }}
              >
                <AlertTriangle size={19} />

                <div>
                  <strong>Cảnh báo công việc quá hạn</strong>

                  <p style={{ margin: "5px 0 0" }}>
                    Có công việc đã vượt thời hạn hoàn thành.
                    Hãy xem xét điều chỉnh kế hoạch hoặc gia hạn.
                  </p>
                </div>
              </div>
            )}


            {/* LICH HOC THEO TUNG NGAY */}

            <h4 style={{ marginBottom: 14 }}>
              Lịch phân bổ theo ngày
            </h4>

            {groupedRecommendations.length > 0 ? (
              <div style={{ display: "grid", gap: 15 }}>

                {groupedRecommendations.map(([date, items]) => {
                  const dailyHours = items.reduce(
                    (sum, item) =>
                      sum + Number(item.allocated_hours || 0),
                    0
                  );

                  return (
                    <div
                      key={date}
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: 11,
                        overflow: "hidden",
                        background: "#fff",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                          padding: 14,
                          background: "#f8fafc",
                          borderBottom: "1px solid #e2e8f0",
                        }}
                      >
                        <strong style={{ color: "#312e81" }}>
                          <CalendarDays
                            size={16}
                            style={{
                              verticalAlign: "middle",
                              marginRight: 7,
                            }}
                          />
                          Ngày {formatDate(date)}
                        </strong>

                        <span
                          style={{
                            fontWeight: 600,
                            color: "#4f46e5",
                            fontSize: 14,
                          }}
                        >
                          {formatNumber(dailyHours)} / {formatNumber(schedule.available_hours_per_day)} giờ
                        </span>
                      </div>

                      <div style={{ overflowX: "auto" }}>
                        <table
                          style={{
                            width: "100%",
                            borderCollapse: "collapse",
                            minWidth: 520,
                          }}
                        >
                          <thead>
                            <tr style={{ background: "#fff" }}>
                              <th style={tableCellStyle}>Nhiệm vụ</th>
                              <th style={tableCellStyle}>Ưu tiên</th>
                              <th style={tableCellStyle}>Hạn hoàn thành</th>
                              <th style={tableCellStyle}>Thời lượng</th>
                            </tr>
                          </thead>

                          <tbody>
                            {items.map((item, index) => (
                              <tr
                                key={`${item.task_id}-${date}-${index}`}
                              >
                                <td style={tableCellStyle}>
                                  <div style={{ fontWeight: 600 }}>
                                    {item.task_name}
                                  </div>

                                  <small style={{ color: "#94a3b8" }}>
                                    {item.task_id}
                                  </small>
                                </td>

                                <td style={tableCellStyle}>
                                  <span
                                    style={{
                                      color: priorityColor(item.priority),
                                      fontWeight: 700,
                                    }}
                                  >
                                    {item.priority}
                                  </span>
                                </td>

                                <td style={tableCellStyle}>
                                  {formatDate(item.deadline) || "Chưa xác định"}
                                </td>

                                <td style={tableCellStyle}>
                                  <strong>
                                    {formatNumber(item.allocated_hours)} giờ
                                  </strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                style={{
                  padding: 18,
                  background: "#f8fafc",
                  borderRadius: 10,
                  color: "#64748b",
                }}
              >
                Không có nhiệm vụ cần phân bổ lịch học.
              </div>
            )}


            {/* THONG TIN KET QUA */}

            <div
              style={{
                marginTop: 20,
                padding: 15,
                background: "#f8fafc",
                borderRadius: 10,
                color: "#64748b",
                fontSize: 13,
                lineHeight: 1.7,
              }}
            >
              <strong>Thông tin lịch đề xuất</strong>

              <p>
                Mục tiêu: {schedule.target_id}
              </p>

              <p>
                Thời gian học mỗi ngày:{" "}
                {formatNumber(schedule.available_hours_per_day)} giờ
              </p>

              <p>
                Số ngày lập lịch: {schedule.days} ngày
              </p>

              <p>
                Lịch được phân bổ dựa trên mức độ ưu tiên
                và thời lượng ước lượng của công việc.
              </p>

              <p>
                Lịch này chỉ mang tính đề xuất, chưa tự động
                lưu vào bảng study_schedule hoặc thay đổi
                trạng thái công việc.
              </p>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}

export default AlertsScheduling;

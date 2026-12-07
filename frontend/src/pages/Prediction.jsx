import { useCallback, useEffect, useRef, useState } from "react";
import { getCachedTargets } from "./targetsCache";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

const API =
  (import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : "https://studyprogress.onrender.com") + "/api";

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });

function formatDate(value) {
  if (!value) return "";
  const parts = value.split("-");
  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : value;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function Prediction({ token }) {
  const [targetIds, setTargetIds] = useState([]);
  const [targetId, setTargetId] = useState("");
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const loadTargets = useCallback(async (force = false) => {
    if (!token) {
      setError("Không tìm thấy access token. Vui lòng đăng nhập lại.");
      setTargetIds([]);
      setTargetId("");
      setLoadingTargets(false);
      return;
    }

    setLoadingTargets(true);
    setError("");
    try {
      const data = await getCachedTargets(token, { force });
      const ids = [
        ...new Set(data.map((item) => item.target_id).filter(Boolean)),
      ].sort();
      setTargetIds(ids);
      setTargetId((previous) =>
        ids.includes(previous) ? previous : ids[0] || ""
      );
      if (!ids.length) {
        requestId.current += 1;
        setPrediction(null);
      }
    } catch (err) {
      setError(err.message || "Không thể tải mục tiêu.");
      setTargetIds([]);
      setTargetId("");
    } finally {
      setLoadingTargets(false);
    }
  }, [token]);

  useEffect(() => {
    loadTargets();
    return () => {
      requestId.current += 1;
    };
  }, [loadTargets]);

  const handlePredict = useCallback(async () => {
    if (!targetId || !token) return;

    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setPrediction(null);

    try {
      const response = await fetch(
        `${API}/predict/${encodeURIComponent(targetId)}`,
        {
          method: "GET",
          headers: authHeaders,
          cache: "no-store",
        }
      );
      const result = await response.json().catch(() => ({}));

      if (response.status === 401 || response.status === 403) {
        throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền truy cập.");
      }
      if (!response.ok) {
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : "Không thể dự báo mục tiêu này."
        );
      }
      if (currentRequest === requestId.current) {
        setPrediction(result);
      }
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(err.message || "Dự báo thất bại.");
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [targetId, token]);

  // Hien thi tien do thuc te va du bao tren cung truc thoi gian.
  const chartData = (prediction?.daily_predictions || []).map((item) => ({
    ...item,
    dateLabel: formatDate(item.date),
    actual: item.actual_progress_pct,
    forecast: item.predicted_progress,
  }));

  const cardStyle = {
    background: "#fff",
    padding: 22,
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    marginBottom: 20,
  };

  const controlStyle = {
    padding: 10,
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    minWidth: 170,
    background: "#fff",
  };

  return (
    <div style={{ padding: 24, width: "100%" }}>
      <h2>Dự báo tiến độ học tập bằng Machine Learning</h2>
      <p style={{ color: "#64748b", marginBottom: 24 }}>
        Dự báo tiến độ từng ngày trong toàn bộ thời gian thực hiện mục tiêu,
        từ ngày bắt đầu đến hạn hoàn thành, bằng mô hình Linear Regression.
      </p>

      <div style={{ ...cardStyle, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
        <div>
          <label htmlFor="prediction-target"><strong>Chọn mục tiêu</strong></label>
          <br />
          <select
            id="prediction-target"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            disabled={loadingTargets || targetIds.length === 0}
            style={controlStyle}
          >
            {targetIds.length === 0 && <option value="">Chưa có mục tiêu</option>}
            {targetIds.map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </div>

        <div style={{ minWidth: 230, color: "#64748b", fontSize: 14 }}>
          <strong style={{ color: "#334155" }}>Khoảng dự báo</strong>
          <div> Tự động theo ngày bắt đầu và hạn hoàn thành của mục tiêu</div>
        </div>

        <button
          type="button"
          onClick={handlePredict}
          disabled={loading || loadingTargets || !targetId}
          style={{
            background: "#7c3aed",
            color: "#fff",
            padding: "11px 18px",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          {loading ? "Đang dự báo..." : "Dự báo theo thời hạn mục tiêu"}
        </button>

        <button
          type="button"
          onClick={() => loadTargets(true)}
          disabled={loadingTargets}
          style={{
            background: "#e2e8f0",
            color: "#334155",
            padding: "11px 18px",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          Làm mới mục tiêu
        </button>
      </div>

      {error && <p style={{ color: "#dc2626" }}>{error}</p>}
      {loadingTargets && <p>Đang tải danh sách mục tiêu...</p>}
      {!loadingTargets && !error && targetIds.length === 0 && (
        <p>Chưa có mục tiêu để dự báo.</p>
      )}

      {prediction && (
        <>
          <div style={{ ...cardStyle, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
            <div>
              <div style={{ color: "#64748b" }}>Mục tiêu</div>
              <h3>{prediction.target_id}</h3>
            </div>
            <div>
              <div style={{ color: "#64748b" }}>Thời gian mục tiêu</div>
              <h3>{formatDate(prediction.start_date)} - {formatDate(prediction.end_date)}</h3>
            </div>
            <div>
              <div style={{ color: "#64748b" }}>Tiến độ tại ngày dữ liệu</div>
              <h3>{formatNumber(prediction.actual_progress_pct)}%</h3>
            </div>
            <div>
              <div style={{ color: "#64748b" }}>Trạng thái mục tiêu</div>
              <h3 style={{ color: prediction.is_terminal ? (prediction.is_completed ? "#16a34a" : "#dc2626") : "#7c3aed" }}>
                {prediction.target_status || "Đang thực hiện"}
              </h3>
            </div>
            <div>
              <div style={{ color: "#64748b" }}>
                {prediction.is_terminal ? "Tiến độ hiện tại" : "Dự báo ngày kế tiếp"}
              </div>
              <h3 style={{ color: prediction.is_terminal ? (prediction.is_completed ? "#16a34a" : "#dc2626") : "#7c3aed" }}>
                {prediction.is_completed
                  ? "100%"
                  : prediction.is_overdue
                    ? `${formatNumber(prediction.actual_progress_pct)}%`
                    : prediction.predicted_progress == null
                      ? "—"
                      : `${formatNumber(prediction.predicted_progress)}%`}
              </h3>
            </div>
          </div>

          {prediction.is_terminal && (
            <div style={{
              ...cardStyle,
              border: "1px solid #86efac",
              background: "#f0fdf4",
              color: "#166534",
            }}>
              <strong>
                {prediction.is_completed ? "🎉 Mục tiêu đã hoàn thành" : "⚠️ Mục tiêu đã quá hạn"}
              </strong>
              <p style={{ marginBottom: 0 }}>
                {prediction.is_completed
                  ? "Mục tiêu đạt 100%. Hệ thống chỉ hiển thị lịch sử tiến độ thực tế."
                  : `Mục tiêu đã quá hạn, tiến độ hiện tại là ${formatNumber(prediction.actual_progress_pct)}%. Hệ thống không chạy dự báo ML cho mục tiêu này.`}
              </p>
            </div>
          )}

          {!prediction.is_terminal && (
            <>
          <div style={cardStyle}>
            <h3>Biểu đồ tiến độ theo thời gian</h3>
            <p style={{ color: "#64748b", fontSize: 13 }}>
              Đường xanh: tiến độ thực tế. Đường tím: tiến độ dự báo.
              {prediction.is_terminal
                ? " Mục tiêu đã kết thúc trạng thái thực hiện nên không phát sinh dự báo tương lai."
                : " Ngày không có dữ liệu sẽ để trống."}
            </p>
            <div style={{ width: "100%", height: 380 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 20, left: 5, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="dateLabel" />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip
                    labelFormatter={(label) => `Ngày: ${label}`}
                    formatter={(value, name) => [
                      value == null ? "Không có dữ liệu" : `${formatNumber(value)}%`,
                      name,
                    ]}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Tiến độ thực tế"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    connectNulls={false}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="Tiến độ dự báo"
                    stroke="#7c3aed"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    connectNulls={false}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div style={cardStyle}>
            <h3>Bảng dự báo chi tiết từng ngày</h3>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
                <thead>
                  <tr>
                    {["Ngày", "Loại dữ liệu", "Tiến độ thực tế", "Tiến độ dự báo"].map((title) => (
                      <th key={title} style={{ textAlign: "left", padding: 12, borderBottom: "1px solid #e2e8f0" }}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chartData.map((item) => (
                    <tr key={item.date}>
                      <td style={{ padding: 12, borderBottom: "1px solid #f1f5f9" }}>{formatDate(item.date)}</td>
                      <td style={{ padding: 12, borderBottom: "1px solid #f1f5f9" }}>
                        {item.type === "actual" ? "Thực tế" : item.type === "forecast" ? "Dự báo" : "Chưa có dữ liệu"}
                      </td>
                      <td style={{ padding: 12, borderBottom: "1px solid #f1f5f9" }}>
                        {item.actual == null ? "—" : `${formatNumber(item.actual)}%`}
                      </td>
                      <td style={{ padding: 12, borderBottom: "1px solid #f1f5f9" }}>
                        {item.forecast == null ? "—" : `${formatNumber(item.forecast)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
            </>
          )}

          <p style={{ color: "#64748b", fontSize: 13 }}>
            {prediction.is_terminal
              ? `${prediction.target_status}. Biểu đồ chỉ thể hiện các bản ghi tiến độ thực tế có trong hệ thống.`
              : `Mô hình: ${prediction.model_name}. Mô hình dự đoán trực tiếp phần trăm tiến độ ngày tiếp theo; dự báo các ngày sau được tính nối tiếp từ kết quả dự báo trước đó.`}
          </p>
        </>
      )}
    </div>
  );
}

export default Prediction;

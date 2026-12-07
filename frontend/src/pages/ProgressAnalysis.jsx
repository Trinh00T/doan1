
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";

const API =
  (import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : "https://studyprogress.onrender.com") + "/api";

// Mỗi mục tiêu chỉ cần khoảng 60 ngày dữ liệu.
// Lấy 100 để có khoảng dự phòng.
const HISTORY_LIMIT = 100;

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });

function formatDate(value) {
  if (!value) return "";

  const parts = String(value).split("-");

  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : value;
}

async function readResponse(response, fallbackMessage) {
  const data = await response.json().catch(() => ({}));

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      "Phiên đăng nhập hết hạn hoặc không có quyền truy cập. Vui lòng đăng nhập lại."
    );
  }

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : `${fallbackMessage} (HTTP ${response.status}).`
    );
  }

  return data;
}

export default function ProgressAnalysis({ token }) {
  const [history, setHistory] = useState([]);
  const [targets, setTargets] = useState([]);
  const [targetId, setTargetId] = useState("");

  const [targetsLoading, setTargetsLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");

  // Lưu lịch sử đã tải theo từng mục tiêu.
  const [historyCache, setHistoryCache] = useState({});

  const headers = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    }),
    [token]
  );

  // Tải danh sách mục tiêu.
  const loadTargets = useCallback(
    async (signal) => {
      if (!token) {
        setTargets([]);
        setTargetId("");
        setTargetsLoading(false);
        setError("Không tìm thấy access token. Vui lòng đăng nhập lại.");
        return;
      }

      setTargetsLoading(true);
      setError("");

      try {
        const response = await fetch(`${API}/targets`, {
          headers,
          signal,
        });

        const data = await readResponse(
          response,
          "Không thể tải danh sách mục tiêu"
        );

        if (!Array.isArray(data)) {
          throw new Error("Danh sách mục tiêu không đúng định dạng.");
        }

        if (signal?.aborted) return;

        setTargets(data);

        const ids = data
          .map((item) => String(item.target_id || ""))
          .filter(Boolean);

        setTargetId((current) =>
          current && ids.includes(current) ? current : ids[0] || ""
        );
      } catch (err) {
        if (err.name === "AbortError") return;

        setError(err.message || "Có lỗi khi tải danh sách mục tiêu.");
        setTargets([]);
        setTargetId("");
      } finally {
        if (!signal?.aborted) {
          setTargetsLoading(false);
        }
      }
    },
    [headers, token]
  );

  useEffect(() => {
    const controller = new AbortController();

    loadTargets(controller.signal);

    return () => controller.abort();
  }, [loadTargets]);

  // Tải lịch sử của mục tiêu đang chọn.
  const loadHistory = useCallback(
    async (id, signal, force = false) => {
      if (!token || !id) {
        setHistory([]);
        setHistoryLoading(false);
        return;
      }

      // Nếu đã có dữ liệu trong bộ nhớ thì dùng lại.
      if (!force && historyCache[id]) {
        setHistory(historyCache[id]);
        setHistoryLoading(false);
        return;
      }

      setHistoryLoading(true);
      setError("");
      setHistory([]);

      try {
        const params = new URLSearchParams({
          target_id: id,
          limit: String(HISTORY_LIMIT),
          offset: "0",
        });

        const response = await fetch(
          `${API}/progress-history?${params}`,
          {
            headers,
            signal,
          }
        );

        const data = await readResponse(
          response,
          "Không thể tải lịch sử tiến độ"
        );

        if (!Array.isArray(data)) {
          throw new Error("Dữ liệu lịch sử tiến độ không đúng định dạng.");
        }

        if (signal?.aborted) return;

        // Chỉ giữ dữ liệu thuộc mục tiêu đang chọn.
        const filteredData = data.filter(
          (item) => String(item.target_id) === String(id)
        );

        setHistory(filteredData);

        setHistoryCache((previous) => ({
          ...previous,
          [id]: filteredData,
        }));
      } catch (err) {
        if (err.name === "AbortError") return;

        setError(err.message || "Có lỗi khi tải dữ liệu lịch sử.");
        setHistory([]);
      } finally {
        if (!signal?.aborted) {
          setHistoryLoading(false);
        }
      }
    },
    [headers, token, historyCache]
  );

  useEffect(() => {
    if (!targetId) {
      setHistory([]);
      setHistoryLoading(false);
      return undefined;
    }

    const controller = new AbortController();

    loadHistory(targetId, controller.signal);

    return () => controller.abort();
  }, [targetId, loadHistory]);

  const targetIds = useMemo(
    () =>
      [
        ...new Set(
          targets
            .map((item) => String(item.target_id || ""))
            .filter(Boolean)
        ),
      ].sort(),
    [targets]
  );

  const selectedTarget = useMemo(
    () =>
      targets.find(
        (item) => String(item.target_id) === String(targetId)
      ),
    [targets, targetId]
  );

  const chartData = useMemo(
    () =>
      history
        .filter(
          (item) => String(item.target_id) === String(targetId)
        )
        .sort((a, b) =>
          String(a.date || "").localeCompare(String(b.date || ""))
        )
        .map((item) => ({
          date: item.date,
          label: formatDate(item.date),
          planned: Number(item.planned_progress_pct || 0),
          actual: Number(item.actual_progress_pct || 0),
          gap: Number(item.progress_gap_pct || 0),
          hours: Number(item.study_hours || 0),
          completedTasks: Number(item.completed_tasks || 0),
          status: item.status || "",
        })),
    [history, targetId]
  );

  const latest = chartData[chartData.length - 1];

  const totalHours = useMemo(
    () => chartData.reduce((sum, item) => sum + item.hours, 0),
    [chartData]
  );

  const averageHours = chartData.length
    ? totalHours / chartData.length
    : 0;

  const loading = targetsLoading || historyLoading;

  // Làm mới dữ liệu của mục tiêu hiện tại.
  const handleRefresh = () => {
    if (!targetId) return;

    setHistoryCache((previous) => {
      const next = { ...previous };
      delete next[targetId];
      return next;
    });

    const controller = new AbortController();

    loadHistory(targetId, controller.signal, true);
  };

  return (
    <div style={{ padding: 24, width: "100%" }}>
      <h2 style={{ marginBottom: 8 }}>
        Phân tích tiến độ học tập theo thời gian
      </h2>

      <p style={{ color: "#64748b", marginBottom: 24 }}>
        Theo dõi sự thay đổi tiến độ và so sánh với kế hoạch học tập.
      </p>

      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 24,
        }}
      >
        <label htmlFor="analysis-target">
          <strong>Chọn mục tiêu:</strong>
        </label>

        <select
          id="analysis-target"
          value={targetId}
          onChange={(event) => setTargetId(event.target.value)}
          disabled={targetsLoading || targetIds.length === 0}
          style={{
            padding: 10,
            borderRadius: 8,
            border: "1px solid #cbd5e1",
            minWidth: 180,
          }}
        >
          {targetIds.length === 0 && (
            <option value="">Chưa có mục tiêu</option>
          )}

          {targetIds.map((id) => {
            const target = targets.find(
              (item) => String(item.target_id) === id
            );

            return (
              <option key={id} value={id}>
                {id}
                {target?.target_name
                  ? ` - ${target.target_name}`
                  : ""}
              </option>
            );
          })}
        </select>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || !targetId}
        >
          {loading ? "Đang tải..." : "Làm mới dữ liệu"}
        </button>
      </div>

      {targetsLoading && <p>Đang tải danh sách mục tiêu...</p>}

      {!targetsLoading && historyLoading && (
        <p>Đang tải lịch sử của mục tiêu {targetId}...</p>
      )}

      {error && <p style={{ color: "#dc2626" }}>{error}</p>}

      {!loading && !error && targetIds.length === 0 && (
        <p>Chưa có mục tiêu học tập.</p>
      )}

      {!loading && !error && selectedTarget && (
        <p style={{ color: "#64748b", marginBottom: 18 }}>
          Tiến độ hiện tại của mục tiêu:{" "}
          <strong>
            {formatNumber(selectedTarget.target_completion_pct)}%
          </strong>
          . Biểu đồ bên dưới thể hiện các bản ghi lịch sử.
        </p>
      )}

      {!loading && !error && targetId && chartData.length === 0 && (
        <p>Chưa có dữ liệu lịch sử cho mục tiêu này.</p>
      )}

      {!loading && !error && latest && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 16,
              marginBottom: 24,
            }}
          >
            {[
              ["Tiến độ thực tế", `${formatNumber(latest.actual)}%`],
              ["Tiến độ kế hoạch", `${formatNumber(latest.planned)}%`],
              ["Chênh lệch", `${formatNumber(latest.gap)} điểm %`],
              ["Tổng giờ học", `${formatNumber(totalHours)} giờ`],
              ["Trung bình mỗi ngày", `${formatNumber(averageHours)} giờ`],
            ].map(([label, value]) => (
              <div
                key={label}
                style={{
                  background: "#fff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  padding: 18,
                }}
              >
                <div
                  style={{
                    color: "#64748b",
                    fontSize: 14,
                    marginBottom: 8,
                  }}
                >
                  {label}
                </div>

                <strong style={{ fontSize: 22, color: "#312e81" }}>
                  {value}
                </strong>
              </div>
            ))}
          </div>

          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              padding: 20,
              marginBottom: 24,
            }}
          >
            <h3>Biểu đồ tiến độ học tập</h3>

            <div style={{ width: "100%", height: 340 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    minTickGap={30}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip />
                  <Legend />

                  <Line
                    type="monotone"
                    dataKey="planned"
                    name="Tiến độ kế hoạch (%)"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={false}
                  />

                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Tiến độ thực tế (%)"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              padding: 20,
              marginBottom: 24,
            }}
          >
            <h3>Thời gian học tập theo ngày</h3>

            <div style={{ width: "100%", height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    minTickGap={30}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="hours"
                    name="Số giờ học"
                    fill="#7c3aed"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              padding: 20,
            }}
          >
            <h3>Lịch sử tiến độ học tập</h3>

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 700,
                }}
              >
                <thead>
                  <tr>
                    {[
                      "Ngày",
                      "Kế hoạch (%)",
                      "Thực tế (%)",
                      "Chênh lệch",
                      "Giờ học",
                      "Trạng thái",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          padding: 12,
                          textAlign: "left",
                          background: "#f1f5f9",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {[...chartData].reverse().map((item, index) => (
                    <tr key={`${item.date}-${index}`}>
                      <td style={{ padding: 10 }}>{item.label}</td>
                      <td style={{ padding: 10 }}>
                        {formatNumber(item.planned)}
                      </td>
                      <td style={{ padding: 10 }}>
                        {formatNumber(item.actual)}
                      </td>
                      <td style={{ padding: 10 }}>
                        {formatNumber(item.gap)}
                      </td>
                      <td style={{ padding: 10 }}>
                        {formatNumber(item.hours)}
                      </td>
                      <td style={{ padding: 10 }}>{item.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

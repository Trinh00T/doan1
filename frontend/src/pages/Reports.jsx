
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  BarChart3,
  RefreshCw,
  AlertCircle,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

// =========================================================
// 1. CAU HINH API
// =========================================================

const API = (
  import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : "https://studyprogress.onrender.com"
) + "/api";

// =========================================================
// 2. CAC HAM HO TRO
// =========================================================

function formatNumber(value) {
  return Number(value || 0).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });
}

// =========================================================
// 3. COMPONENT REPORTS
// =========================================================

function Reports({ token }) {
  const [reports, setReports] = useState([]);


  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // =======================================================
  // 4. HEADER XAC THUC
  // =======================================================

  const getHeaders = useCallback(() => {
    return {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
  }, [token]);

  // =======================================================
  // 5. TAI DU LIEU BAO CAO
  // =======================================================

  const loadReports = useCallback(async (signal) => {
    if (!token) {
      setReports([]);
      setError(
        "Không tìm thấy access token. Vui lòng đăng nhập lại."
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const headers = getHeaders();

    try {
      // TAI DU LIEU DASHBOARD
      const response = await fetch(
        `${API}/dashboard`,
        {
          method: "GET",
          headers,
          cache: "no-store",
          signal,
        }
      );

      const data = await response.json().catch(() => null);

      if (response.status === 401 || response.status === 403) {
        throw new Error(
          "Phiên đăng nhập hết hạn hoặc không có quyền truy cập báo cáo. Vui lòng đăng nhập lại."
        );
      }

      if (!response.ok) {
        throw new Error(
          typeof data?.detail === "string"
            ? data.detail
            : `Không thể tải dữ liệu báo cáo (HTTP ${response.status}).`
        );
      }

      if (!Array.isArray(data)) {
        throw new Error(
          "Dữ liệu báo cáo không đúng định dạng."
        );
      }

      if (signal?.aborted) return;

      setReports(data);

    } catch (err) {
      if (err.name === "AbortError") return;

      setReports([]);
      setError(
        err.message || "Không thể tải dữ liệu báo cáo."
      );

    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token, getHeaders]);

  // =======================================================
  // 6. TU DONG TAI DU LIEU
  // =======================================================

  useEffect(() => {
    const controller = new AbortController();

    loadReports(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadReports]);

  // =======================================================
  // 7. TINH TOAN TONG QUAN TRANG THAI MUC TIEU
  // =======================================================

  const summary = useMemo(() => {
    const totalTargets = reports.reduce(
      (sum, item) => sum + Number(item.total_targets || 0),
      0
    );

    const completed = reports.reduce(
      (sum, item) => sum + Number(item.completed_targets || 0),
      0
    );

    const overdue = reports.reduce(
      (sum, item) => sum + Number(item.overdue_targets || 0),
      0
    );

    // Mục tiêu đang thực hiện = tổng mục tiêu - hoàn thành - trễ hạn.
    // Không cho kết quả âm nếu dữ liệu API có sai lệch.
    const inProgress = Math.max(
      0,
      totalTargets - completed - overdue
    );

    const avgProgress = totalTargets
      ? reports.reduce(
          (sum, item) =>
            sum +
            Number(item.avg_progress_pct || 0) *
              Number(item.total_targets || 0),
          0
        ) / totalTargets
      : 0;

    return {
      totalTargets,
      completed,
      inProgress,
      overdue,
      avgProgress,
    };
  }, [reports]);

  // Biểu đồ tổng hợp theo ba trạng thái mục tiêu.
  const chartData = useMemo(
    () => [
      { status: "Đã hoàn thành", total: summary.completed },
      { status: "Đang thực hiện", total: summary.inProgress },
      { status: "Trễ hạn", total: summary.overdue },
    ],
    [summary]
  );

  // =======================================================
  // 10. DINH DANG GIAO DIEN
  // =======================================================

  const cardStyle = {
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 20,
    marginBottom: 20,
  };

  const inputStyle = {
    padding: "11px 13px",
    border: "1px solid #cbd5e1",
    borderRadius: 9,
    fontSize: 14,
    background: "#fff",
    width: "100%",
    boxSizing: "border-box",
  };

  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    background: "#4f46e5",
    color: "#fff",
    border: "none",
    borderRadius: 9,
    padding: "11px 17px",
    fontWeight: 600,
    cursor: "pointer",
  };

  const numberFormat = formatNumber;

  // =======================================================
  // 12. GIAO DIEN CHINH
  // =======================================================

  return (
    <div style={{ paddingBottom: 30 }}>

      {/* TIEU DE */}
      <div className="page-heading">
        <div>
          <h1>Báo cáo và đánh giá</h1>

          <p>
            Tổng hợp kết quả học tập, theo dõi tiến độ
            và đánh giá tình trạng thực hiện mục tiêu.
          </p>
        </div>
      </div>

      {/* ================================================= */}
      {/* TONG QUAN KET QUA */}
      {/* ================================================= */}

      <div style={cardStyle}>
        <h3>
          <BarChart3
            size={21}
            style={{
              verticalAlign: "middle",
              marginRight: 9,
            }}
          />
          Tổng quan kết quả học tập
        </h3>

        {loading && (
          <p>Đang tải dữ liệu báo cáo...</p>
        )}

        {error && (
          <div
            style={{
              display: "flex",
              gap: 9,
              alignItems: "flex-start",
              color: "#dc2626",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              padding: 13,
              borderRadius: 9,
              marginTop: 14,
            }}
          >
            <AlertCircle size={19} />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(155px, 1fr))",
                gap: 14,
                marginTop: 18,
              }}
            >
              {[
                [
                  "Tổng mục tiêu",
                  summary.totalTargets,
                  "#4f46e5",
                ],
                [
                  "Đã hoàn thành",
                  summary.completed,
                  "#16a34a",
                ],
                [
                  "Đang thực hiện",
                  summary.inProgress,
                  "#2563eb",
                ],
                [
                  "Trễ hạn",
                  summary.overdue,
                  "#dc2626",
                ],
                [
                  "Tiến độ trung bình",
                  `${numberFormat(summary.avgProgress)}%`,
                  "#d97706",
                ],
              ].map(([label, value, color]) => (
                <div
                  key={label}
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 11,
                    padding: 16,
                  }}
                >
                  <div
                    style={{
                      color: "#64748b",
                      fontSize: 13,
                    }}
                  >
                    {label}
                  </div>

                  <div
                    style={{
                      fontSize: 25,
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

            <p
              style={{
                color: "#64748b",
                fontSize: 13,
                marginTop: 12,
              }}
            >
              Báo cáo được tổng hợp từ toàn bộ mục tiêu của tài khoản
              đang đăng nhập, phân loại theo trạng thái thực hiện.
            </p>
          </>
        )}

        <button
          type="button"
          onClick={() => loadReports()}
          disabled={loading}
          style={{
            ...buttonStyle,
            background: "#eef2ff",
            color: "#4338ca",
            marginTop: 17,
            opacity: loading ? 0.6 : 1,
          }}
        >
          <RefreshCw size={16} />
          {loading ? "Đang tải..." : "Làm mới báo cáo"}
        </button>
      </div>

      {/* ================================================= */}
      {/* BIEU DO TIEN DO */}
      {/* ================================================= */}

      {!loading && !error && (
        <>
          <div style={cardStyle}>
            <h3>Thống kê mục tiêu theo trạng thái</h3>

            <p
              style={{
                color: "#64748b",
                fontSize: 13,
              }}
            >
              Số lượng mục tiêu đã hoàn thành, đang thực hiện và trễ hạn.
            </p>

            <div
              style={{
                width: "100%",
                height: 320,
                marginTop: 15,
              }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="status" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="total"
                    name="Số mục tiêu"
                    fill="#6366f1"
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

        </>
      )}
    </div>
  );
}

export default Reports;

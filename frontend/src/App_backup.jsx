
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  LayoutDashboard,
  Target,
  ChartNoAxesCombined,
  BrainCircuit,
  TriangleAlert,
  FileBarChart,
  GraduationCap,
  Users,
  CheckCircle2,
  Clock3,
  LogOut,
  RefreshCw,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

import Targets from "./pages/Targets";
import ProgressAnalysis from "./pages/ProgressAnalysis";
import Prediction from "./pages/Prediction";
import AlertsScheduling from "./pages/AlertsScheduling";
import Reports from "./pages/Reports";

import "./App.css";


// =====================================================
// 1. CAU HINH API
// =====================================================

const API = import.meta.env.DEV
  ? "http://127.0.0.1:8000"
  : "https://studyprogress.onrender.com";


// =====================================================
// 2. MENU CHUC NANG
// =====================================================

const menu = [
  {
    name: "Dashboard tổng quan",
    icon: LayoutDashboard,
  },
  {
    name: "Mục tiêu và kế hoạch",
    icon: Target,
  },
  {
    name: "Phân tích tiến độ",
    icon: ChartNoAxesCombined,
  },
  {
    name: "Dự báo Machine Learning",
    icon: BrainCircuit,
  },
  {
    name: "Cảnh báo và điều chỉnh",
    icon: TriangleAlert,
  },
  {
    name: "Báo cáo và đánh giá",
    icon: FileBarChart,
  },
];


// =====================================================
// 3. HAM DINH DANG SO
// =====================================================

function formatNumber(value) {
  return Number(value || 0).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });
}


// =====================================================
// 4. COMPONENT DASHBOARD
// =====================================================

function Dashboard({ user, token, onLogout }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedMenu, setSelectedMenu] = useState(0);
  const [visitedMenus, setVisitedMenus] = useState([0]);

  function navigateTo(index) {
    setSelectedMenu(index);
    setVisitedMenus((previous) =>
      previous.includes(index) ? previous : [...previous, index]
    );
  }

  // ===================================================
  // 5. TAI DU LIEU DASHBOARD
  // ===================================================

  const loadDashboard = useCallback(async (signal) => {
    if (!token) {
      setStudents([]);
      setError("Không tìm thấy access token. Vui lòng đăng nhập lại.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/api/dashboard`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal,
      });

      const data = await response.json().catch(() => null);

      if (response.status === 401 || response.status === 403) {
        throw new Error(
          "Phiên đăng nhập đã hết hạn hoặc không có quyền truy cập. Vui lòng đăng nhập lại."
        );
      }

      if (!response.ok) {
        throw new Error(
          typeof data?.detail === "string"
            ? data.detail
            : `Không thể tải Dashboard (HTTP ${response.status}).`
        );
      }

      if (!Array.isArray(data)) {
        throw new Error("Dữ liệu Dashboard không đúng định dạng.");
      }

      if (!signal?.aborted) {
        setStudents(data);
      }
    } catch (err) {
      if (err.name === "AbortError") return;

      if (!signal?.aborted) {
        setStudents([]);
        setError(err.message || "Không thể tải dữ liệu Dashboard.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token]);


  // ===================================================
  // 6. TU DONG TAI DASHBOARD KHI MO COMPONENT
  // ===================================================

  useEffect(() => {
    const controller = new AbortController();

    loadDashboard(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadDashboard]);


  // ===================================================
  // 7. TINH TOAN THONG KE
  // ===================================================

  const totalStudents = students.length;

  const totalTargets = students.reduce(
    (sum, item) =>
      sum + Number(item.total_targets || 0),
    0
  );

  const completed = students.reduce(
    (sum, item) =>
      sum + Number(item.completed_targets || 0),
    0
  );

  const overdue = students.reduce(
    (sum, item) =>
      sum + Number(item.overdue_targets || 0),
    0
  );

  const avgProgress = totalTargets
    ? students.reduce(
        (sum, item) =>
          sum +
          Number(item.avg_progress_pct || 0) *
          Number(item.total_targets || 0),
        0
      ) / totalTargets
    : 0;

  const completionRate = totalTargets
    ? (completed / totalTargets) * 100
    : 0;


  // ===================================================
  // 8. DU LIEU BIEU DO
  // ===================================================

  const chartData = useMemo(() => {
    return students.map((item) => ({
      name: item.student_id || "Sinh viên",
      progress: Number(item.avg_progress_pct || 0),
    }));
  }, [students]);


  // ===================================================
  // 9. CAC THE THONG KE
  // ===================================================

  const cards = [
    {
      label: "Tài khoản được thống kê",
      value: totalStudents,
      icon: Users,
    },
    {
      label: "Tổng mục tiêu",
      value: totalTargets,
      icon: Target,
    },
    {
      label: "Mục tiêu hoàn thành",
      value: completed,
      icon: CheckCircle2,
    },
    {
      label: "Tiến độ trung bình",
      value: `${formatNumber(avgProgress)}%`,
      icon: Clock3,
    },
  ];


  // ===================================================
  // 10. RENDER GIAO DIEN
  // ===================================================

  return (
    <div className="app">

      {/* ============================================= */}
      {/* SIDEBAR */}
      {/* ============================================= */}

      <aside className="sidebar">

        <div className="brand">
          <GraduationCap size={30} />

          <div>
            <strong>StudyProgress</strong>
            <small>Learning Management</small>
          </div>
        </div>

        <p className="menu-label">MENU CHÍNH</p>

        <nav>
          {menu.map((item, index) => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                type="button"
                className={
                  selectedMenu === index
                    ? "menu-item active"
                    : "menu-item"
                }
                onClick={() => navigateTo(index)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

      </aside>


      {/* ============================================= */}
      {/* NOI DUNG CHINH */}
      {/* ============================================= */}

      <main className="main">

        {/* THANH TREN CUNG */}

        <header className="topbar">

          <div>
            <h2>Hệ thống quản lý tiến độ học tập</h2>

            <p>
              Phân tích và hỗ trợ điều chỉnh mục tiêu học tập
            </p>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: "#334155",
              }}
            >
              {user?.full_name || user?.email || "Sinh viên"}
            </span>

            <div className="avatar">
              SV
            </div>

            <button
              type="button"
              onClick={onLogout}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "9px 13px",
                border: "none",
                borderRadius: 8,
                background: "#fee2e2",
                color: "#b91c1c",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <LogOut size={16} />
              Đăng xuất
            </button>
          </div>

        </header>


        {/* ============================================= */}
        {/* CAC TRANG CHUC NANG */}
        {/* ============================================= */}

        {/* Các trang đã mở được giữ mounted để không tải lại dữ liệu khi chuyển tab. */}
        <div style={{ display: selectedMenu === 1 ? "block" : "none" }}>
          {visitedMenus.includes(1) && <Targets token={token} />}
        </div>

        <div style={{ display: selectedMenu === 2 ? "block" : "none" }}>
          {visitedMenus.includes(2) && <ProgressAnalysis token={token} />}
        </div>

        <div style={{ display: selectedMenu === 3 ? "block" : "none" }}>
          {visitedMenus.includes(3) && <Prediction token={token} />}
        </div>

        <div style={{ display: selectedMenu === 4 ? "block" : "none" }}>
          {visitedMenus.includes(4) && <AlertsScheduling token={token} />}
        </div>

        <div style={{ display: selectedMenu === 5 ? "block" : "none" }}>
          {visitedMenus.includes(5) && <Reports token={token} />}
        </div>

        <div style={{ display: selectedMenu === 0 ? "block" : "none" }}>

          {/* DASHBOARD TONG QUAN */}
          <>

            {/* TIEU DE */}

            <div className="page-heading">
              <div>
                <h1>Dashboard tổng quan</h1>

                <p>
                  Theo dõi kết quả và tiến độ học tập
                  của tài khoản sinh viên
                </p>
              </div>
            </div>


            {/* TRANG THAI TAI DU LIEU */}

            {loading && (
              <p>Đang tải dữ liệu từ FastAPI...</p>
            )}

            {error && (
              <div
                style={{
                  padding: 15,
                  marginBottom: 20,
                  borderRadius: 9,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#dc2626",
                }}
              >
                {error}
              </div>
            )}


            {/* NOI DUNG KHI TAI THANH CONG */}

            {!loading && !error && (
              <>

                {/* NUT LAM MOI */}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    marginBottom: 15,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => loadDashboard()}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      border: "none",
                      borderRadius: 8,
                      padding: "10px 15px",
                      background: "#eef2ff",
                      color: "#4338ca",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <RefreshCw size={16} />
                    Làm mới dữ liệu
                  </button>
                </div>


                {/* CAC THE THONG KE */}

                <div className="stats-grid">

                  {cards.map((card) => {
                    const Icon = card.icon;

                    return (
                      <div
                        className="stat-card"
                        key={card.label}
                      >
                        <div className="stat-icon">
                          <Icon size={23} />
                        </div>

                        <p>{card.label}</p>

                        <h2>{card.value}</h2>
                      </div>
                    );
                  })}

                </div>


                {/* BIEU DO VA TINH TRANG MUC TIEU */}

                <div className="overview-grid">

                  {/* BIEU DO TIEN DO */}

                  <section className="panel">

                    <h3>
                      Tiến độ học tập
                    </h3>

                    <p>
                      Tiến độ hoàn thành trung bình (%)
                    </p>

                    <div className="chart-container">

                      {chartData.length > 0 ? (
                        <ResponsiveContainer
                          width="100%"
                          height="100%"
                        >
                          <BarChart data={chartData}>

                            <CartesianGrid
                              strokeDasharray="3 3"
                            />

                            <XAxis
                              dataKey="name"
                              fontSize={12}
                            />

                            <YAxis
                              domain={[0, 100]}
                            />

                            <Tooltip
                              formatter={(value) => [
                                `${formatNumber(value)}%`,
                                "Tiến độ",
                              ]}
                            />

                            <Bar
                              dataKey="progress"
                              name="Tiến độ"
                              fill="#3979e8"
                              radius={[5, 5, 0, 0]}
                            />

                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <p>Chưa có dữ liệu biểu đồ.</p>
                      )}

                    </div>

                  </section>


                  {/* TINH TRANG MUC TIEU */}

                  <section className="panel">

                    <h3>Tình trạng mục tiêu</h3>

                    <p>
                      Tổng hợp dữ liệu tài khoản hiện tại
                    </p>

                    <div className="progress-summary">

                      <strong>
                        {completionRate.toFixed(2)}%
                      </strong>

                      <span>
                        Tỷ lệ mục tiêu hoàn thành
                      </span>

                    </div>

                    <div className="progress-track">
                      <div
                        style={{
                          width: `${Math.min(
                            Math.max(completionRate, 0),
                            100
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="summary-row">
                      <span>Đã hoàn thành</span>
                      <b>{completed}</b>
                    </div>

                    <div className="summary-row">
                      <span>Chưa hoàn thành</span>
                      <b>
                        {Math.max(totalTargets - completed, 0)}
                      </b>
                    </div>

                    <div className="summary-row">
                      <span>Mục tiêu quá hạn</span>
                      <b className="danger">{overdue}</b>
                    </div>

                  </section>

                </div>


                {/* BANG CHI TIET */}

                <section className="panel">

                  <h3>
                    Thông tin tiến độ học tập
                  </h3>

                  <p>
                    Dữ liệu lấy từ API Dashboard của tài khoản
                    đang đăng nhập.
                  </p>

                  <div className="table-wrapper">

                    <table>

                      <thead>
                        <tr>
                          <th>Mã sinh viên</th>
                          <th>Số mục tiêu</th>
                          <th>Tiến độ trung bình</th>
                          <th>Hoàn thành</th>
                          <th>Quá hạn</th>
                          <th>Trạng thái lịch học</th>
                        </tr>
                      </thead>

                      <tbody>

                        {students.map((item, index) => (
                          <tr
                            key={`${item.student_id}-${index}`}
                          >
                            <td>
                              <b>{item.student_id}</b>
                            </td>

                            <td>
                              {item.total_targets}
                            </td>

                            <td>
                              {formatNumber(item.avg_progress_pct)}%
                            </td>

                            <td>
                              {item.completed_targets}
                            </td>

                            <td>
                              {item.overdue_targets}
                            </td>

                            <td>
                              {item.schedule_status}
                            </td>
                          </tr>
                        ))}

                        {students.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              style={{
                                textAlign: "center",
                                padding: 20,
                              }}
                            >
                              Chưa có dữ liệu học tập.
                            </td>
                          </tr>
                        )}

                      </tbody>

                    </table>

                  </div>

                </section>

              </>
            )}

          </>
        </div>

      </main>

    </div>
  );
}

export default Dashboard;

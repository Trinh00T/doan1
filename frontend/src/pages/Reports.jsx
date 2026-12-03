
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  BarChart3,
  FileText,
  Download,
  RefreshCw,
  Search,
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

function formatScheduleStatus(status) {
  if (status === "De xuat gia han") {
    return "Đề xuất gia hạn";
  }

  if (status === "Du kien trong 7 ngay") {
    return "Dự kiến trong 7 ngày";
  }

  if (
    status === "Chua danh gia" ||
    status === "Chưa đánh giá"
  ) {
    return "Chưa đánh giá";
  }

  return status || "Chưa đánh giá";
}


// =========================================================
// 3. COMPONENT REPORTS
// =========================================================

function Reports({ token }) {
  const [reports, setReports] = useState([]);
  const [timeSummary, setTimeSummary] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [timeError, setTimeError] = useState("");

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
      setTimeSummary(null);
      setError(
        "Không tìm thấy access token. Vui lòng đăng nhập lại."
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    setTimeError("");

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


      // ===================================================
      // TAI THONG KE THOI GIAN
      // ===================================================

      try {
        const timeResponse = await fetch(
          `${API}/study-time-summary`,
          {
            method: "GET",
            headers,
            cache: "no-store",
            signal,
          }
        );

        const timeData = await timeResponse
          .json()
          .catch(() => null);

        if (
          timeResponse.status === 401 ||
          timeResponse.status === 403
        ) {
          throw new Error(
            "Không có quyền truy cập thống kê thời gian học."
          );
        }

        if (!timeResponse.ok) {
          throw new Error(
            typeof timeData?.detail === "string"
              ? timeData.detail
              : `Không thể tải thống kê thời gian (HTTP ${timeResponse.status}).`
          );
        }

        if (
          !timeData ||
          typeof timeData.total_planned_hours !== "number" ||
          typeof timeData.total_actual_hours !== "number"
        ) {
          throw new Error(
            "Dữ liệu thống kê thời gian không hợp lệ."
          );
        }

        if (signal?.aborted) return;

        setTimeSummary(timeData);
        setTimeError("");

      } catch (timeErr) {
        if (timeErr.name === "AbortError") return;

        setTimeSummary(null);
        setTimeError(
          timeErr.message ||
          "Không thể tải thống kê thời gian học."
        );
      }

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
  // 7. TIM KIEM VA LOC
  // =======================================================

  const filteredReports = useMemo(() => {
    return reports.filter((item) => {
      const studentId = String(
        item.student_id ?? ""
      ).toLowerCase();

      const matchesSearch = studentId.includes(
        search.trim().toLowerCase()
      );

      const matchesStatus =
        statusFilter === "all" ||
        item.schedule_status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [reports, search, statusFilter]);


  // =======================================================
  // 8. TINH TOAN TONG QUAN
  // =======================================================

  const summary = useMemo(() => {
    const totalStudents = filteredReports.length;

    const totalTargets = filteredReports.reduce(
      (sum, item) =>
        sum + Number(item.total_targets || 0),
      0
    );

    const completed = filteredReports.reduce(
      (sum, item) =>
        sum + Number(item.completed_targets || 0),
      0
    );

    const overdue = filteredReports.reduce(
      (sum, item) =>
        sum + Number(item.overdue_targets || 0),
      0
    );

    // TINH TIEN DO TRUNG BINH CO TRONG SO
    const avgProgress = totalTargets
      ? filteredReports.reduce(
          (sum, item) =>
            sum +
            Number(item.avg_progress_pct || 0) *
            Number(item.total_targets || 0),
          0
        ) / totalTargets
      : 0;

    return {
      totalStudents,
      totalTargets,
      completed,
      overdue,
      avgProgress,
    };
  }, [filteredReports]);


  // =======================================================
  // 9. DU LIEU BIEU DO
  // =======================================================

  const chartData = useMemo(() => {
    return filteredReports.slice(0, 15);
  }, [filteredReports]);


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
  // 11. XUAT BAO CAO EXCEL
  // =======================================================

  async function exportExcel() {
    if (filteredReports.length === 0) {
      alert("Không có dữ liệu để xuất báo cáo.");
      return;
    }

    try {
      const ExcelJS = (await import("exceljs")).default;

      const workbook = new ExcelJS.Workbook();

      workbook.creator = "StudyProgress";
      workbook.created = new Date();

      // SHEET BAO CAO
      const sheet = workbook.addWorksheet(
        "Bao cao hoc tap"
      );

      sheet.columns = [
        {
          header: "Mã sinh viên",
          key: "student_id",
          width: 18,
        },
        {
          header: "Tổng mục tiêu",
          key: "total_targets",
          width: 18,
        },
        {
          header: "Tiến độ trung bình (%)",
          key: "avg_progress_pct",
          width: 25,
        },
        {
          header: "Mục tiêu hoàn thành",
          key: "completed_targets",
          width: 24,
        },
        {
          header: "Mục tiêu quá hạn",
          key: "overdue_targets",
          width: 22,
        },
        {
          header: "Số ngày cần thêm",
          key: "days_needed",
          width: 20,
        },
        {
          header: "Giờ còn lại theo báo cáo",
          key: "remaining_hours",
          width: 25,
        },
        {
          header: "Đánh giá kế hoạch",
          key: "schedule_status",
          width: 27,
        },
      ];

      filteredReports.forEach((item) => {
        sheet.addRow({
          student_id: String(item.student_id ?? ""),
          total_targets: Number(item.total_targets ?? 0),
          avg_progress_pct: Number(
            item.avg_progress_pct ?? 0
          ),
          completed_targets: Number(
            item.completed_targets ?? 0
          ),
          overdue_targets: Number(
            item.overdue_targets ?? 0
          ),
          days_needed: Number(item.days_needed ?? 0),
          remaining_hours: Number(
            item.remaining_hours ?? 0
          ),
          schedule_status: formatScheduleStatus(
            item.schedule_status
          ),
        });
      });


      // SHEET THONG KE THOI GIAN
      const timeSheet = workbook.addWorksheet(
        "Thong ke thoi gian"
      );

      timeSheet.columns = [
        {
          header: "Chỉ số",
          key: "label",
          width: 38,
        },
        {
          header: "Giá trị",
          key: "value",
          width: 25,
        },
      ];

      timeSheet.addRow({
        label: "Tổng giờ kế hoạch",
        value: timeSummary?.total_planned_hours ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Tổng giờ học thực tế",
        value: timeSummary?.total_actual_hours ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Số bản ghi lịch học",
        value: timeSummary?.planned_records ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Số bản ghi học thực tế",
        value: timeSummary?.actual_records ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Mục tiêu có lịch học",
        value: timeSummary?.targets_with_plan ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Mục tiêu có ghi nhận thời gian thực tế",
        value: timeSummary?.targets_with_actual_time ?? "Chưa có dữ liệu",
      });

      timeSheet.addRow({
        label: "Phạm vi dữ liệu",
        value: "Tài khoản đang đăng nhập",
      });


      // DINH DANG EXCEL
      [sheet, timeSheet].forEach((currentSheet) => {
        const header = currentSheet.getRow(1);

        header.font = {
          bold: true,
          color: { argb: "FFFFFFFF" },
        };

        header.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF303F86" },
        };

        header.alignment = {
          vertical: "middle",
          horizontal: "center",
          wrapText: true,
        };

        header.height = 30;

        currentSheet.views = [
          { state: "frozen", ySplit: 1 },
        ];
      });

      sheet.autoFilter = {
        from: "A1",
        to: "H1",
      };

      for (let i = 2; i <= sheet.rowCount; i++) {
        sheet.getCell(`C${i}`).numFmt = "0.00";
        sheet.getCell(`G${i}`).numFmt = "0.00";
      }

      timeSheet.getColumn(2).numFmt = "0.00";


      // TAO FILE
      const buffer = await workbook.xlsx.writeBuffer();

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;
      link.download = "StudyProgress_BaoCao.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(url);

    } catch (err) {
      console.error("Export Excel error:", err);

      alert(
        "Không thể xuất Excel. Hãy kiểm tra đã cài thư viện exceljs chưa."
      );
    }
  }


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
                  "Sinh viên/tài khoản",
                  summary.totalStudents,
                  "#334155",
                ],
                [
                  "Tổng mục tiêu",
                  summary.totalTargets,
                  "#4f46e5",
                ],
                [
                  "Hoàn thành",
                  summary.completed,
                  "#16a34a",
                ],
                [
                  "Quá hạn",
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
              Báo cáo được tổng hợp từ dữ liệu của tài khoản
              đang đăng nhập và thay đổi theo bộ lọc.
            </p>
          </>
        )}

        {timeError && (
          <p
            style={{
              color: "#dc2626",
              fontSize: 13,
              marginTop: 12,
            }}
          >
            Thống kê thời gian: {timeError}
          </p>
        )}

        {timeSummary && (
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: 10,
              padding: 15,
              marginTop: 15,
            }}
          >
            <strong>Thống kê thời gian học</strong>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(170px, 1fr))",
                gap: 15,
                marginTop: 12,
              }}
            >
              <div>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  Tổng giờ kế hoạch
                </div>
                <strong style={{ fontSize: 20 }}>
                  {numberFormat(timeSummary.total_planned_hours)} giờ
                </strong>
              </div>

              <div>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  Tổng giờ học thực tế
                </div>
                <strong style={{ fontSize: 20, color: "#16a34a" }}>
                  {numberFormat(timeSummary.total_actual_hours)} giờ
                </strong>
              </div>

              <div>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  Số bản ghi học thực tế
                </div>
                <strong style={{ fontSize: 20 }}>
                  {timeSummary.actual_records}
                </strong>
              </div>
            </div>
          </div>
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
      {/* TIM KIEM VA LOC */}
      {/* ================================================= */}

      <div style={cardStyle}>
        <h3>
          <Search
            size={21}
            style={{
              verticalAlign: "middle",
              marginRight: 9,
            }}
          />
          Tìm kiếm và lọc báo cáo
        </h3>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 15,
            marginTop: 17,
          }}
        >
          <div>
            <label
              htmlFor="report-search"
              style={{ fontWeight: 600 }}
            >
              Mã sinh viên
            </label>

            <input
              id="report-search"
              type="text"
              placeholder="Ví dụ: SV001"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                ...inputStyle,
                marginTop: 7,
              }}
            />
          </div>

          <div>
            <label
              htmlFor="report-status"
              style={{ fontWeight: 600 }}
            >
              Đánh giá kế hoạch
            </label>

            <select
              id="report-status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value)
              }
              style={{
                ...inputStyle,
                marginTop: 7,
              }}
            >
              <option value="all">Tất cả</option>

              <option value="Du kien trong 7 ngay">
                Dự kiến trong 7 ngày
              </option>

              <option value="De xuat gia han">
                Đề xuất gia hạn
              </option>

              <option value="Chua danh gia">
                Chưa đánh giá
              </option>
            </select>
          </div>
        </div>
      </div>


      {/* ================================================= */}
      {/* BIEU DO TIEN DO */}
      {/* ================================================= */}

      {!loading && !error && (
        <>
          <div style={cardStyle}>
            <h3>
              Biểu đồ tiến độ trung bình theo sinh viên
            </h3>

            <p
              style={{
                color: "#64748b",
                fontSize: 13,
              }}
            >
              Hiển thị các tài khoản trong kết quả lọc.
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

                  <XAxis dataKey="student_id" />

                  <YAxis domain={[0, 100]} />

                  <Tooltip
                    formatter={(value) => [
                      `${numberFormat(value)}%`,
                      "Tiến độ trung bình",
                    ]}
                  />

                  <Bar
                    dataKey="avg_progress_pct"
                    name="Tiến độ trung bình (%)"
                    fill="#6366f1"
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>


          {/* ================================================= */}
          {/* BIEU DO HOAN THANH VA QUA HAN */}
          {/* ================================================= */}

          <div style={cardStyle}>
            <h3>
              So sánh số mục tiêu hoàn thành và quá hạn
            </h3>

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

                  <XAxis dataKey="student_id" />

                  <YAxis allowDecimals={false} />

                  <Tooltip />

                  <Legend />

                  <Bar
                    dataKey="completed_targets"
                    name="Hoàn thành"
                    fill="#16a34a"
                  />

                  <Bar
                    dataKey="overdue_targets"
                    name="Quá hạn"
                    fill="#ef4444"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>


          {/* ================================================= */}
          {/* BANG BAO CAO CHI TIET */}
          {/* ================================================= */}

          <div style={cardStyle}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <h3
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                <FileText size={21} />
                Bảng báo cáo chi tiết
              </h3>

              <button
                type="button"
                onClick={exportExcel}
                disabled={filteredReports.length === 0}
                style={{
                  ...buttonStyle,
                  opacity:
                    filteredReports.length === 0 ? 0.5 : 1,
                }}
              >
                <Download size={17} />
                Xuất báo cáo Excel (.xlsx)
              </button>
            </div>

            <div
              style={{
                overflowX: "auto",
                marginTop: 16,
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 850,
                }}
              >
                <thead>
                  <tr style={{ background: "#f1f5f9" }}>
                    {[
                      "Mã SV",
                      "Tổng mục tiêu",
                      "Tiến độ TB",
                      "Hoàn thành",
                      "Quá hạn",
                      "Ngày cần thêm",
                      "Giờ theo báo cáo cũ",
                      "Đánh giá",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          padding: 12,
                          textAlign: "left",
                          borderBottom: "1px solid #e2e8f0",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {filteredReports.map((item) => (
                    <tr key={item.student_id}>
                      <td>{item.student_id}</td>

                      <td>{item.total_targets}</td>

                      <td>
                        {numberFormat(item.avg_progress_pct)}%
                      </td>

                      <td>{item.completed_targets}</td>

                      <td>{item.overdue_targets}</td>

                      <td>{item.days_needed}</td>

                      <td>
                        {numberFormat(item.remaining_hours)}
                      </td>

                      <td>
                        {formatScheduleStatus(
                          item.schedule_status
                        )}
                      </td>
                    </tr>
                  ))}

                  {filteredReports.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        style={{
                          textAlign: "center",
                          padding: 25,
                          color: "#64748b",
                        }}
                      >
                        Không có dữ liệu phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <p
              style={{
                fontSize: 13,
                color: "#64748b",
                marginTop: 15,
                lineHeight: 1.6,
              }}
            >
              Nguồn dữ liệu: /api/dashboard và
              {" "}
              /api/study-time-summary. Báo cáo sử dụng dữ liệu
              của tài khoản đang đăng nhập. Các trường ngày cần
              thêm, giờ theo báo cáo cũ và đánh giá kế hoạch
              được giữ theo cấu trúc API hiện tại; không xem
              các giá trị này là dự báo mới.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default Reports;

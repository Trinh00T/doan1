
import { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  ListTodo,
  Search,
  Plus,
  X,
  Save,
  Pencil,
  Trash2,
} from "lucide-react";

const API = import.meta.env.DEV
  ? "http://127.0.0.1:8000"
  : "https://studyprogress.onrender.com";

const emptyForm = {
  task_name: "",
  task_description: "",
  deadline: "",
  priority: "Trung binh",
  status: "Chua bat dau",
};

const priorities = {
  Thap: "Thấp",
  "Trung binh": "Trung bình",
  Cao: "Cao",
};

const statuses = {
  "Chua bat dau": "Chưa bắt đầu",
  "Dang thuc hien": "Đang thực hiện",
  "Hoan thanh": "Hoàn thành",
};

function Tasks({ token, targetId, onProgressUpdated }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteTask, setDeleteTask] = useState(null);

  const [form, setForm] = useState(emptyForm);

  // =====================================================
  // 1. TẢI DANH SÁCH NHIỆM VỤ
  // =====================================================

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");

    try {
      if (!token) {
        throw new Error("Vui lòng đăng nhập lại.");
      }

      const url = targetId
        ? `${API}/api/tasks?target_id=${encodeURIComponent(targetId)}`
        : `${API}/api/tasks`;

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : "Không tải được danh sách nhiệm vụ."
        );
      }

      if (!Array.isArray(result)) {
        throw new Error("Dữ liệu nhiệm vụ không hợp lệ.");
      }

      setTasks(result);
    } catch (err) {
      setError(err.message || "Có lỗi xảy ra.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, targetId]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // =====================================================
  // 2. THÔNG BÁO TIẾN ĐỘ MỤC TIÊU CHO COMPONENT CHA
  // =====================================================

  async function notifyProgressUpdated(result) {
    if (typeof onProgressUpdated === "function") {
      await onProgressUpdated(
        result?.target_progress_pct,
        targetId
      );
    }
  }

  // Tích/bỏ tích để cập nhật trạng thái nhiệm vụ ngay trên bảng.
  async function toggleTaskCompleted(task, checked) {
    if (!token) {
      setError("Vui lòng đăng nhập lại.");
      return;
    }

    const nextStatus = checked ? "Hoan thanh" : "Dang thuc hien";
    setError("");
    setMessage("");

    // Khóa riêng thao tác trong lúc gửi yêu cầu để tránh bấm liên tục.
    const previousStatus = task.status;
    setTasks((previous) =>
      previous.map((item) =>
        item.task_id === task.task_id
          ? { ...item, status: nextStatus, _updatingStatus: true }
          : item
      )
    );

    try {
      const response = await fetch(
        `${API}/api/tasks/${encodeURIComponent(task.task_id)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            task_name: task.task_name || "",
            description: task.description ?? task.task_description ?? "",
            task_description: task.task_description ?? task.description ?? "",
            deadline: task.deadline ? String(task.deadline).slice(0, 10) : null,
            priority: task.priority || "Trung binh",
            status: nextStatus,
            estimated_hours: task.estimated_hours ?? 0,
          }),
        }
      );

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = result.detail;
        throw new Error(
          typeof detail === "string"
            ? detail
            : Array.isArray(detail)
              ? detail.map((item) => item.msg).join("; ")
              : "Không thể cập nhật trạng thái nhiệm vụ."
        );
      }

      setTasks((previous) =>
        previous.map((item) =>
          item.task_id === task.task_id
            ? { ...item, status: nextStatus, _updatingStatus: false }
            : item
        )
      );
      await notifyProgressUpdated(result);
      setMessage(
        checked
          ? "Đã đánh dấu nhiệm vụ hoàn thành. Tiến độ mục tiêu đã được cập nhật."
          : "Đã bỏ trạng thái hoàn thành của nhiệm vụ."
      );
    } catch (err) {
      // Hoàn tác checkbox nếu máy chủ từ chối cập nhật; không làm bảng biến mất.
      setTasks((previous) =>
        previous.map((item) =>
          item.task_id === task.task_id
            ? { ...item, status: previousStatus, _updatingStatus: false }
            : item
        )
      );
      setError(err.message || "Có lỗi xảy ra khi cập nhật nhiệm vụ.");
    }
  }

  // =====================================================
  // 3. STYLE
  // =====================================================

  const inputStyle = {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    boxSizing: "border-box",
    fontSize: 14,
  };

  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "9px 12px",
    borderRadius: 8,
    cursor: "pointer",
    fontWeight: 600,
    fontSize: 14,
  };

  const labelStyle = {
    display: "block",
    marginBottom: 6,
    fontWeight: 600,
    fontSize: 14,
  };

  // =====================================================
  // 4. THÊM NHIỆM VỤ
  // =====================================================

  function openCreate() {
    setEditingId(null);
    setForm({ ...emptyForm });
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  // =====================================================
  // 5. CHỈNH SỬA NHIỆM VỤ
  // =====================================================

  function openEdit(task) {
    setEditingId(task.task_id);

    setForm({
      task_name: task.task_name || "",
      task_description: task.task_description || "",
      deadline: task.deadline
        ? String(task.deadline).slice(0, 10)
        : "",
      priority: task.priority || "Trung binh",
      status: task.status || "Chua bat dau",
    });

    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function changeForm(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  // =====================================================
  // 6. LƯU NHIỆM VỤ
  // =====================================================

  async function saveTask(event) {
    event.preventDefault();

    setError("");
    setMessage("");

    if (!token) {
      setError("Vui lòng đăng nhập lại.");
      return;
    }

    if (!editingId && !targetId) {
      setError("Chưa chọn mục tiêu học tập.");
      return;
    }

    if (form.task_name.trim().length < 3) {
      setError("Tên nhiệm vụ phải có ít nhất 3 ký tự.");
      return;
    }

    if (editingId && !form.deadline) {
      setError("Vui lòng chọn hạn hoàn thành.");
      return;
    }

    setSaving(true);

    try {
      const isEditing = Boolean(editingId);

      const payload = {
        task_name: form.task_name.trim(),
        description: form.task_description.trim(),
        task_description: form.task_description.trim(),
        priority: form.priority,

        ...(isEditing
          ? {
              deadline: form.deadline,
              status: form.status,
            }
          : {
              target_id: String(targetId),
            }),
      };

      const response = await fetch(
        isEditing
          ? `${API}/api/tasks/${encodeURIComponent(editingId)}`
          : `${API}/api/tasks`,
        {
          method: isEditing ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail = result.detail;

        throw new Error(
          typeof detail === "string"
            ? detail
            : Array.isArray(detail)
              ? detail.map((item) => item.msg).join("; ")
              : "Không thể lưu nhiệm vụ."
        );
      }

      setFormOpen(false);
      setEditingId(null);
      setForm({ ...emptyForm });
      setSearch("");

      // Tải lại nhiệm vụ
      await loadTasks();

      // Đồng bộ tiến độ mục tiêu
      await notifyProgressUpdated(result);

      setMessage(
        isEditing
          ? "Cập nhật nhiệm vụ thành công!"
          : "Thêm nhiệm vụ học tập thành công!"
      );
    } catch (err) {
      setError(err.message || "Có lỗi xảy ra.");
    } finally {
      setSaving(false);
    }
  }

  // =====================================================
  // 7. XÓA NHIỆM VỤ
  // =====================================================

  async function confirmDelete() {
    if (!deleteTask || deleting) return;

    setError("");
    setMessage("");
    setDeleting(true);

    try {
      if (!token) {
        throw new Error("Vui lòng đăng nhập lại.");
      }

      const response = await fetch(
        `${API}/api/tasks/${encodeURIComponent(deleteTask.task_id)}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : "Không thể xóa nhiệm vụ."
        );
      }

      setDeleteTask(null);

      // Tải lại danh sách nhiệm vụ
      await loadTasks();

      // Đồng bộ lại tiến độ mục tiêu
      await notifyProgressUpdated(result);

      setMessage("Xóa nhiệm vụ thành công!");
    } catch (err) {
      setError(err.message || "Có lỗi xảy ra.");
    } finally {
      setDeleting(false);
    }
  }

  // =====================================================
  // 8. TÌM KIẾM NHIỆM VỤ
  // =====================================================

  const filteredTasks = tasks.filter((task) => {
    const matchTarget =
      !targetId || String(task.target_id) === String(targetId);

    const matchSearch = JSON.stringify(task)
      .toLowerCase()
      .includes(search.toLowerCase());

    return matchTarget && matchSearch;
  });

  // Mã ngắn M01, M02... giữ nguyên theo danh sách gốc khi tìm kiếm.
  const taskShortIds = new Map(
    tasks.map((task, index) => [
      task.task_id,
      `M${String(index + 1).padStart(2, "0")}`,
    ])
  );

  // =====================================================
  // 9. GIAO DIỆN
  // =====================================================

  return (
    <section
      className="panel"
      style={{
        marginTop: 20,
        padding: 16,
        border: "1px solid #e2e8f0",
        borderRadius: 14,
        background: "white",
        minWidth: 0,
      }}
    >
      <style>{`
        .tasks-stable-table th,
        .tasks-stable-table td {
          box-sizing: border-box;
          padding: 12px 10px;
          text-align: left;
          vertical-align: middle;
          border-bottom: 1px solid #e5e7eb;
          overflow-wrap: anywhere;
          line-height: 1.4;
        }
        .tasks-stable-table th {
          background: #f3f5ff;
          color: #64748b;
          font-weight: 700;
          position: sticky;
          top: 0;
          z-index: 1;
        }
        .tasks-stable-table tbody tr { height: 64px; }
        .tasks-stable-table tbody tr:hover { background: #fafaff; }
        .tasks-stable-table button { white-space: nowrap; }
      `}</style>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h3
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: "0 0 8px",
            }}
          >
            <ListTodo size={20} />
            Quản lý nhiệm vụ học tập
          </h3>

          <p style={{ margin: 0 }}>
            {targetId
              ? `Nhiệm vụ thuộc mục tiêu ${targetId}`
              : "Danh sách nhiệm vụ học tập"}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => loadTasks(true)}
            disabled={loading}
            style={{
              ...buttonStyle,
              background: "white",
              border: "1px solid #cbd5e1",
            }}
          >
            <RefreshCw size={16} />
            Làm mới
          </button>

          <button
            type="button"
            onClick={openCreate}
            disabled={!targetId}
            style={{
              ...buttonStyle,
              background: "#6336ff",
              color: "white",
              border: "none",
            }}
          >
            <Plus size={16} />
            Thêm nhiệm vụ
          </button>
        </div>
      </div>

      {message && (
        <p
          role="status"
          style={{
            padding: 10,
            background: "#dcfce7",
            color: "#166534",
            borderRadius: 8,
          }}
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          style={{
            padding: 10,
            background: "#fee2e2",
            color: "#b91c1c",
            borderRadius: 8,
          }}
        >
          {error}
        </p>
      )}

      {/* FORM THÊM / CHỈNH SỬA */}

      {formOpen && (
        <form
          onSubmit={saveTask}
          style={{
            marginTop: 18,
            padding: 16,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h4 style={{ margin: 0 }}>
              {editingId
                ? "Chỉnh sửa nhiệm vụ"
                : "Thêm nhiệm vụ học tập"}
            </h4>

            <button
              type="button"
              aria-label="Đóng biểu mẫu"
              onClick={() => !saving && setFormOpen(false)}
              disabled={saving}
              style={{
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Mã mục tiêu</label>
            <input
              value={targetId || ""}
              disabled
              style={{
                ...inputStyle,
                background: "#e2e8f0",
              }}
            />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="task-name" style={labelStyle}>
              Tên nhiệm vụ *
            </label>

            <input
              id="task-name"
              name="task_name"
              value={form.task_name}
              onChange={changeForm}
              minLength={3}
              required
              placeholder="Ví dụ: Hoàn thành chương 1 báo cáo"
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="task-description" style={labelStyle}>
              Mô tả nhiệm vụ
            </label>

            <textarea
              id="task-description"
              name="task_description"
              value={form.task_description}
              onChange={changeForm}
              rows={3}
              placeholder="Nhập nội dung cần thực hiện..."
              style={{
                ...inputStyle,
                resize: "vertical",
              }}
            />
          </div>

          {editingId ? (
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="task-deadline" style={labelStyle}>
                Hạn hoàn thành *
              </label>

              <input
                id="task-deadline"
                type="date"
                name="deadline"
                value={form.deadline}
                onChange={changeForm}
                required
                style={inputStyle}
              />
            </div>
          ) : (
            <p
              style={{
                margin: "0 0 14px",
                color: "#64748b",
                fontSize: 13,
              }}
            >
              Hạn hoàn thành sẽ tự động lấy theo hạn của mục tiêu.
              Thời gian ước lượng sẽ do hệ thống tính sau khi lưu.
            </p>
          )}

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="task-priority" style={labelStyle}>
              Mức ưu tiên
            </label>

            <select
              id="task-priority"
              name="priority"
              value={form.priority}
              onChange={changeForm}
              style={inputStyle}
            >
              {Object.entries(priorities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {editingId && (
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="task-status" style={labelStyle}>
                Trạng thái
              </label>

              <select
                id="task-status"
                name="status"
                value={form.status}
                onChange={changeForm}
                style={inputStyle}
              >
                {Object.entries(statuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              disabled={saving}
              onClick={() => setFormOpen(false)}
              style={{
                ...buttonStyle,
                border: "1px solid #cbd5e1",
                background: "white",
              }}
            >
              Hủy
            </button>

            <button
              type="submit"
              disabled={saving}
              style={{
                ...buttonStyle,
                border: "none",
                background: "#6336ff",
                color: "white",
              }}
            >
              <Save size={16} />
              {saving
                ? "Đang lưu..."
                : editingId
                  ? "Lưu thay đổi"
                  : "Lưu nhiệm vụ"}
            </button>
          </div>
        </form>
      )}

      {/* TÌM KIẾM */}

      <div
        style={{
          margin: "16px 0",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Search size={16} style={{ flexShrink: 0 }} />

        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm kiếm nhiệm vụ..."
          style={{
            ...inputStyle,
            maxWidth: 350,
          }}
        />
      </div>

      {/* DANH SÁCH */}

      {loading && tasks.length === 0 && (
        <p style={{ minHeight: 28, color: "#64748b" }}>Đang tải nhiệm vụ...</p>
      )}
      {loading && tasks.length > 0 && (
        <p style={{ margin: "4px 0 8px", color: "#64748b", fontSize: 12 }}>
          Đang cập nhật dữ liệu...
        </p>
      )}

      {!error && (
        <div
          className="table-wrapper"
          style={{
            overflowX: "auto",
            maxWidth: "100%",
          }}
        >
          <table
            className="tasks-stable-table"
            style={{
              width: "100%",
              minWidth: 900,
              tableLayout: "fixed",
              borderCollapse: "separate",
              borderSpacing: 0,
            }}
          >
            <colgroup>
              <col style={{ width: 76 }} />
              <col style={{ width: 100 }} />
              <col style={{ width: 220 }} />
              <col style={{ width: 120 }} />
              <col style={{ width: 130 }} />
              <col style={{ width: 95 }} />
              <col style={{ width: 125 }} />
              <col style={{ width: 150 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ width: 48, textAlign: "center" }}>Hoàn thành</th>
                <th>Mã nhiệm vụ</th>
                <th>Tên nhiệm vụ</th>
                <th>Thời gian ước lượng</th>
                <th>Hạn hoàn thành</th>
                <th>Ưu tiên</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>

            <tbody>
              {filteredTasks.map((task) => (
                <tr key={task.task_id}>
                  <td style={{ textAlign: "center" }}>
                    <input
                      type="checkbox"
                      checked={task.status === "Hoan thanh"}
                      disabled={Boolean(task._updatingStatus)}
                      onChange={(event) =>
                        toggleTaskCompleted(task, event.target.checked)
                      }
                      aria-label={`Đánh dấu hoàn thành: ${task.task_name || task.task_id}`}
                      title="Tích để hoàn thành, bỏ tích để chưa hoàn thành"
                      style={{
                        width: 19,
                        height: 19,
                        accentColor: "#a100f2",
                        cursor: task._updatingStatus ? "wait" : "pointer",
                      }}
                    />
                  </td>
                  <td title={task.task_id}>
                    <strong>{taskShortIds.get(task.task_id) || "M—"}</strong>
                  </td>
                  <td>{task.task_name || "—"}</td>

                  <td>
                    {task.estimated_hours != null
                      ? `${Number(task.estimated_hours).toLocaleString("vi-VN")} giờ`
                      : "—"}
                  </td>

                  <td>{task.deadline || "—"}</td>

                  <td>
                    {priorities[task.priority] || task.priority || "—"}
                  </td>

                  <td>
                    {statuses[task.status] || task.status || "—"}
                  </td>

                  <td>
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => openEdit(task)}
                        style={{
                          ...buttonStyle,
                          padding: "7px 9px",
                          background: "#f5f3ff",
                          color: "#6d28d9",
                          border: "1px solid #c4b5fd",
                        }}
                      >
                        <Pencil size={14} />
                        Sửa
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTask(task)}
                        style={{
                          ...buttonStyle,
                          padding: "7px 9px",
                          background: "#fef2f2",
                          color: "#b91c1c",
                          border: "1px solid #fecaca",
                        }}
                      >
                        <Trash2 size={14} />
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && filteredTasks.length === 0 && (
            <p
              style={{
                padding: 15,
                textAlign: "center",
              }}
            >
              Chưa có nhiệm vụ phù hợp.
            </p>
          )}
        </div>
      )}

      {/* XÁC NHẬN XÓA */}

      {deleteTask && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,.55)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: 16,
            zIndex: 9999,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-task"
            style={{
              background: "white",
              borderRadius: 14,
              padding: 24,
              width: "100%",
              maxWidth: 430,
              boxShadow: "0 16px 50px rgba(0,0,0,.2)",
            }}
          >
            <h3 id="confirm-delete-task" style={{ marginTop: 0 }}>
              Xác nhận xóa nhiệm vụ
            </h3>

            <p>
              Bạn có chắc muốn xóa nhiệm vụ{" "}
              <strong>{deleteTask.task_name}</strong>{" "}
              ({taskShortIds.get(deleteTask.task_id) || "mã nhiệm vụ"}) không?
            </p>

            <p style={{ color: "#64748b", fontSize: 14 }}>
              Thao tác này sẽ xóa nhiệm vụ khỏi dữ liệu đã lưu.
            </p>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 20,
              }}
            >
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTask(null)}
                style={{
                  ...buttonStyle,
                  background: "white",
                  border: "1px solid #cbd5e1",
                }}
              >
                Hủy
              </button>

              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                style={{
                  ...buttonStyle,
                  background: "#dc2626",
                  color: "white",
                  border: "none",
                }}
              >
                <Trash2 size={16} />
                {deleting ? "Đang xóa..." : "Xác nhận xóa"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default Tasks;

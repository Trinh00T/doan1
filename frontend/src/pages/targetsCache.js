// Cache danh sach muc tieu dung chung giua cac trang.
// Cache theo token de khong dung nham du lieu giua cac tai khoan.
const targetCache = new Map();
const pendingRequests = new Map();

const API_BASE = import.meta.env.DEV
  ? "http://127.0.0.1:8000"
  : "https://studyprogress.onrender.com";

export async function getCachedTargets(token, { force = false } = {}) {
  if (!token) throw new Error("Không tìm thấy access token. Vui lòng đăng nhập lại.");

  if (!force && targetCache.has(token)) {
    return targetCache.get(token);
  }

  if (!force && pendingRequests.has(token)) {
    return pendingRequests.get(token);
  }

  const request = (async () => {
    const response = await fetch(`${API_BASE}/api/targets`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });

    const result = await response.json().catch(() => ({}));

    if (response.status === 401 || response.status === 403) {
      throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền truy cập.");
    }

    if (!response.ok) {
      const detail = result.detail;
      throw new Error(
        Array.isArray(detail)
          ? detail.map((item) => item.msg).join("; ")
          : typeof detail === "string"
            ? detail
            : `Không thể tải danh sách mục tiêu (HTTP ${response.status}).`
      );
    }

    const data = Array.isArray(result) ? result : result.targets;
    if (!Array.isArray(data)) {
      throw new Error("Danh sách mục tiêu không đúng định dạng.");
    }

    targetCache.set(token, data);
    return data;
  })();

  pendingRequests.set(token, request);

  try {
    return await request;
  } finally {
    if (pendingRequests.get(token) === request) {
      pendingRequests.delete(token);
    }
  }
}

export function invalidateTargets(token) {
  if (token) targetCache.delete(token);
}

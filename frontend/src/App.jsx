
import { useState } from "react";

import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./Dashboard";

// =====================================================
// 1. LẤY THÔNG TIN ĐÃ LƯU
// =====================================================

function getSavedUser() {
  try {
    const savedUser = localStorage.getItem("user");
    return savedUser ? JSON.parse(savedUser) : null;
  } catch {
    return null;
  }
}

function getSavedToken() {
  return localStorage.getItem("access_token") || "";
}

// =====================================================
// 2. COMPONENT APP
// =====================================================

function App() {
  const [page, setPage] = useState(() =>
    getSavedToken() ? "dashboard" : "login"
  );

  const [user, setUser] = useState(getSavedUser);
  const [token, setToken] = useState(getSavedToken);
  const [authError, setAuthError] = useState("");

  // ===================================================
  // 3. ĐĂNG NHẬP THÀNH CÔNG
  // ===================================================

  function handleLogin(data) {
    const accessToken = data?.access_token || data?.token;

    if (!accessToken) {
      setAuthError(
        "Đăng nhập không thành công: Backend không trả về access token."
      );
      return;
    }

    const userData = data.user || null;

    // Lưu token và thông tin người dùng
    localStorage.setItem("access_token", accessToken);

    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    } else {
      localStorage.removeItem("user");
    }

    setToken(accessToken);
    setUser(userData);
    setAuthError("");
    setPage("dashboard");
  }

  // ===================================================
  // 4. ĐĂNG XUẤT
  // ===================================================

  function handleLogout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user");

    setUser(null);
    setToken("");
    setAuthError("");
    setPage("login");
  }

  // ===================================================
  // 5. CHUYỂN SANG TRANG ĐĂNG KÝ
  // ===================================================

  function handleGoRegister() {
    setAuthError("");
    setPage("register");
  }

  // ===================================================
  // 6. QUAY LẠI TRANG ĐĂNG NHẬP
  // ===================================================

  function handleGoLogin() {
    setAuthError("");
    setPage("login");
  }

  // ===================================================
  // 7. TRANG ĐĂNG KÝ
  // ===================================================

  if (page === "register") {
    return <Register onGoLogin={handleGoLogin} />;
  }

  // ===================================================
  // 8. TRANG ĐĂNG NHẬP
  // ===================================================

  if (page === "login" || !token) {
    return (
      <>
        {authError && (
          <div
            style={{
              padding: "12px 16px",
              margin: "12px auto",
              maxWidth: 500,
              color: "#b91c1c",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 8,
              fontSize: 14,
            }}
          >
            {authError}
          </div>
        )}

        <Login
          onLogin={handleLogin}
          onGoRegister={handleGoRegister}
        />
      </>
    );
  }

  // ===================================================
  // 9. DASHBOARD
  // ===================================================

  return (
    <Dashboard
      user={user}
      token={token}
      onLogout={handleLogout}
    />
  );
}

export default App;

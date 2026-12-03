
import { useState } from "react";

import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./Dashboard";


// =====================================================
// 1. COMPONENT APP
// =====================================================

function App() {
  const [page, setPage] = useState("login");
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [authError, setAuthError] = useState("");


  // ===================================================
  // 2. DANG NHAP THANH CONG
  // ===================================================

  function handleLogin(data) {
    if (!data || !data.access_token) {
      setAuthError(
        "Đăng nhập không thành công: Backend không trả về access token."
      );
      return;
    }

    setUser(data.user || null);
    setToken(data.access_token);
    setAuthError("");
    setPage("dashboard");
  }


  // ===================================================
  // 3. DANG XUAT
  // ===================================================

  function handleLogout() {
    setUser(null);
    setToken(null);
    setAuthError("");
    setPage("login");
  }


  // ===================================================
  // 4. CHUYEN SANG TRANG DANG KY
  // ===================================================

  function handleGoRegister() {
    setAuthError("");
    setPage("register");
  }


  // ===================================================
  // 5. QUAY LAI TRANG DANG NHAP
  // ===================================================

  function handleGoLogin() {
    setAuthError("");
    setPage("login");
  }


  // ===================================================
  // 6. TRANG DANG KY
  // ===================================================

  if (page === "register") {
    return (
      <Register
        onGoLogin={handleGoLogin}
      />
    );
  }


  // ===================================================
  // 7. TRANG DANG NHAP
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
  // 8. DASHBOARD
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

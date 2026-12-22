import React, { useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import useAuth from '../auth/AuthContext';
import AuthLayout from '../components/AuthLayout';
import { validateEmail, parseApiError } from '../utils/validators';

/**
 * Trang Đăng nhập (LoginPage) — giao diện đồng bộ trang chủ (AuthLayout).
 * Cho phép khách hàng hoặc quản trị viên đăng nhập vào hệ thống.
 */
const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Thông báo chuyển tiếp từ trang khác (ví dụ: đăng ký thành công)
  const successMessage = location.state?.message || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errors = { email: validateEmail(email), password: password ? '' : 'Vui lòng nhập mật khẩu.' };
    setFieldErrors(errors);
    if (errors.email || errors.password) return;

    try {
      setLoading(true);
      const loggedIn = await login(email.trim(), password);
      // Đăng nhập thành công -> trang trước đó; Staff/Admin mặc định vào dashboard
      const role = loggedIn?.Role ?? loggedIn?.role;
      const isManager = role === 'Staff' || role === 'Admin';
      const from = location.state?.from;
      navigate(from ? `${from.pathname}${from.search || ''}` : (isManager ? '/admin' : '/'), { replace: true });
    } catch (err) {
      const { status, code, message } = parseApiError(err);
      if (code === 'EMAIL_NOT_VERIFIED') {
        navigate('/verify-email', { state: { email: email.trim(), message, from: location.state?.from } });
        return;
      }
      if (status === 401) setFieldErrors({ password: 'Email hoặc mật khẩu không đúng. Vui lòng thử lại.' });
      else if (!err.response) setError('Không kết nối được máy chủ. Vui lòng thử lại sau.');
      else setError(message || 'Đăng nhập không thành công. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Đăng nhập"
      subtitle="Chào mừng bạn quay lại Car Rental AI"
      footer={<>Chưa có tài khoản? <Link to="/register" state={location.state}>Đăng ký ngay</Link></>}
    >
      {successMessage && !error && <div className="alert alert-success" role="status">{successMessage}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor="email">Email <span className="req">*</span></label>
          <input
            id="email" type="email" autoComplete="email" required disabled={loading}
            className={`form-input ${fieldErrors.email ? 'invalid' : ''}`} placeholder="name@example.com"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setFieldErrors((f) => ({ ...f, email: '' })); }}
            onBlur={() => setFieldErrors((f) => ({ ...f, email: validateEmail(email) }))}
            aria-invalid={Boolean(fieldErrors.email)}
          />
          {fieldErrors.email && <span className="field-error" role="alert">{fieldErrors.email}</span>}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="password">Mật khẩu <span className="req">*</span></label>
          <input
            id="password" type="password" autoComplete="current-password" required disabled={loading}
            className={`form-input ${fieldErrors.password ? 'invalid' : ''}`} placeholder="••••••••"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setFieldErrors((f) => ({ ...f, password: '' })); }}
            aria-invalid={Boolean(fieldErrors.password)}
          />
          {fieldErrors.password && <span className="field-error" role="alert">{fieldErrors.password}</span>}
        </div>

        <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
          {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default LoginPage;

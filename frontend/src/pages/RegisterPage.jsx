import React, { useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import useAuth from '../auth/AuthContext';
import AuthLayout from '../components/AuthLayout';
import {
  validateFullName, validateEmail, validatePhone, validatePassword, validateConfirmPassword, parseApiError,
} from '../utils/validators';

const FIELDS = [
  { id: 'fullName', label: 'Họ và tên', type: 'text', auto: 'name', placeholder: 'Nguyễn Văn A' },
  { id: 'email', label: 'Email', type: 'email', auto: 'email', placeholder: 'name@example.com' },
  { id: 'phone', label: 'Số điện thoại', type: 'tel', auto: 'tel', placeholder: '0912345678' },
  { id: 'password', label: 'Mật khẩu', type: 'password', auto: 'new-password', placeholder: 'Ít nhất 8 ký tự', half: true },
  { id: 'confirmPassword', label: 'Xác nhận mật khẩu', type: 'password', auto: 'new-password', placeholder: 'Nhập lại mật khẩu', half: true },
];

/**
 * Trang Đăng ký (RegisterPage) — giao diện đồng bộ trang chủ (AuthLayout).
 * Tạo tài khoản khách hàng mới.
 */
const RegisterPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { register } = useAuth();

  const [values, setValues] = useState({ fullName: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const validate = (id, v = values) => ({
    fullName: () => validateFullName(v.fullName),
    email: () => validateEmail(v.email),
    phone: () => validatePhone(v.phone),
    password: () => validatePassword(v.password),
    confirmPassword: () => validateConfirmPassword(v.password, v.confirmPassword),
  })[id]();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errors = Object.fromEntries(FIELDS.map((f) => [f.id, validate(f.id)]));
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    try {
      setLoading(true);
      await register(values.fullName.trim(), values.email.trim(), values.phone.trim(), values.password);
      navigate('/verify-email', { state: { email: values.email.trim(), sent: true, from: location.state?.from } });
    } catch (err) {
      const { code, message } = parseApiError(err);
      if (code === 'OTP_EMAIL_UNAVAILABLE') {
        navigate('/verify-email', { state: { email: values.email.trim(), error: message, from: location.state?.from } });
        return;
      }
      if (code === 'EMAIL_EXISTS') setFieldErrors({ email: 'Email này đã được đăng ký. Hãy dùng email khác hoặc đăng nhập.' });
      else if (code === 'PHONE_EXISTS') setFieldErrors({ phone: 'Số điện thoại này đã được đăng ký.' });
      else if (!err.response) setError('Không kết nối được máy chủ. Vui lòng thử lại sau.');
      else setError(message || 'Đăng ký không thành công. Vui lòng thử lại với thông tin khác.');
    } finally {
      setLoading(false);
    }
  };

  const input = (f) => (
    <div className="form-group" key={f.id}>
      <label className="form-label" htmlFor={f.id}>{f.label} <span className="req">*</span></label>
      <input
        id={f.id} type={f.type} autoComplete={f.auto} placeholder={f.placeholder} required disabled={loading}
        className={`form-input ${fieldErrors[f.id] ? 'invalid' : ''}`}
        value={values[f.id]}
        onChange={(e) => { setValues((v) => ({ ...v, [f.id]: e.target.value })); setFieldErrors((x) => ({ ...x, [f.id]: '' })); }}
        onBlur={() => setFieldErrors((x) => ({ ...x, [f.id]: validate(f.id) }))}
        aria-invalid={Boolean(fieldErrors[f.id])}
      />
      {fieldErrors[f.id] && <span className="field-error" role="alert">{fieldErrors[f.id]}</span>}
    </div>
  );

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Đăng ký miễn phí để đặt xe, lưu xe yêu thích và thanh toán online"
      footer={<>Đã có tài khoản? <Link to="/login" state={location.state}>Đăng nhập</Link></>}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} noValidate>
        {FIELDS.filter((f) => !f.half).map(input)}
        <div className="auth-grid-2">{FIELDS.filter((f) => f.half).map(input)}</div>
        <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
          {loading ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default RegisterPage;

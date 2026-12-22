import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import useAuth from '../auth/AuthContext';
import axiosClient from '../api/axiosClient';
import { parseApiError, validateEmail } from '../utils/validators';

export default function VerifyEmailPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { verifyEmail } = useAuth();
  const [email, setEmail] = useState(state?.email || '');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState(state?.message || '');
  const [error, setError] = useState(state?.error || '');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(state?.sent ? 60 : 0);

  useEffect(() => {
    if (!seconds) return;
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  async function submit(resend) {
    const invalid = validateEmail(email) || (!resend && !/^[0-9]{6}$/.test(code) && 'Vui lòng nhập đủ 6 chữ số.');
    setError(invalid || '');
    setMessage('');
    if (invalid) return;
    setBusy(true);
    try {
      if (resend) {
        await axiosClient.post('/auth/resend-otp', { email: email.trim() });
        setCode('');
        setSeconds(60);
        setMessage('Nếu tài khoản đang chờ xác minh, bạn sẽ nhận được mã mới.');
      } else {
        await verifyEmail(email.trim(), code);
        const from = state?.from;
        navigate(from ? `${from.pathname}${from.search || ''}` : '/', { replace: true });
      }
    } catch (err) {
      setError(parseApiError(err).message || 'Không thể hoàn tất. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Xác minh email" subtitle="Nhập mã 6 chữ số trong email đăng ký. Mã có hiệu lực 5 phút."
      footer={<Link to="/login" state={{ from: state?.from }}>Quay lại đăng nhập</Link>}>
      {message && <p role="status" className="alert alert-success">{message}</p>}
      {error && <p role="alert" className="alert alert-error">{error}</p>}
      <form onSubmit={event => { event.preventDefault(); submit(false); }}>
        <div className="form-group">
          <label htmlFor="otp-email" className="form-label">Email đăng ký</label>
          <input id="otp-email" type="email" autoComplete="email" className="form-input" required
            value={email} disabled={busy} onChange={event => setEmail(event.target.value)} />
        </div>
        <div className="form-group">
          <label htmlFor="otp-code" className="form-label">Mã xác minh</label>
          <input id="otp-code" inputMode="numeric" autoComplete="one-time-code" className="form-input"
            maxLength={6} required value={code} disabled={busy} onChange={event => setCode(event.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>{busy ? 'Đang xử lý…' : 'Xác minh và đăng nhập'}</button>
        <button type="button" className="btn" disabled={busy || seconds > 0} onClick={() => submit(true)}>
          {seconds > 0 ? `Gửi lại sau ${seconds}s` : 'Gửi lại mã'}
        </button>
      </form>
    </AuthLayout>
  );
}

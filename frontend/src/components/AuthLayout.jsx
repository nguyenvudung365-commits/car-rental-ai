import React from 'react';
import { Link } from 'react-router-dom';
import { FiTrendingDown, FiShield, FiMessageCircle, FiStar } from 'react-icons/fi';
import '../pages/auth.css';

const POINTS = [
  { icon: FiTrendingDown, text: 'Giá thông minh: AI gợi ý giá theo mùa và nhu cầu' },
  { icon: FiShield, text: 'Minh bạch: báo giá từng ngày, chính sách hủy rõ ràng' },
  { icon: FiStar, text: 'Đánh giá thật từ khách đã thuê xe' },
  { icon: FiMessageCircle, text: 'Trợ lý ảo tư vấn chọn xe 24/7' },
];

/** Khung chung cho trang Đăng nhập/Đăng ký: dải giới thiệu màu thương hiệu bên trái, form bên phải. */
const AuthLayout = ({ title, subtitle, children, footer }) => (
  <div className="auth-page">
    <div className="auth-shell">
      <aside className="auth-brand">
        <Link to="/" className="auth-logo"><img src="/mark.svg" width="32" alt="" /> Car Rental AI</Link>
        <h2>Thuê xe tự lái dễ dàng, giá rõ ràng</h2>
        <ul>
          {POINTS.map((p) => (
            <li key={p.text}><span><p.icon aria-hidden="true" /></span>{p.text}</li>
          ))}
        </ul>
      </aside>
      <section className="auth-card">
        <h1>{title}</h1>
        {subtitle && <p className="auth-sub">{subtitle}</p>}
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </section>
    </div>
  </div>
);

export default AuthLayout;

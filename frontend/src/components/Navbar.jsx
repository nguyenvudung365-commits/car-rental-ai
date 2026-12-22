import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  FiMenu, FiX, FiGrid, FiCalendar, FiTool, FiClipboard, FiCornerUpLeft, FiUsers,
  FiFileText, FiSlash, FiBarChart2, FiTag, FiUserCheck, FiActivity, FiLogOut,
} from 'react-icons/fi';
import { LuCarFront } from 'react-icons/lu';
import useAuth from '../auth/AuthContext';
import { roleLabel } from '../utils/roleLabels';
import { imageUrl } from '../utils/imageUrl';
import { NAV_ITEMS } from '../utils/permissions';
const managementIcons = {
  '/admin': FiGrid, '/admin/calendar': FiCalendar, '/admin/maintenance': FiTool,
  '/admin/bookings': FiClipboard, '/admin/returns': FiCornerUpLeft, '/admin/cars': LuCarFront,
  '/admin/customers': FiUsers, '/admin/documents': FiFileText, '/admin/blacklist': FiSlash,
  '/admin/reports': FiBarChart2, '/admin/pricing': FiTag, '/admin/users': FiUserCheck,
  '/admin/audit-logs': FiActivity,
};

/**
 * Navbar - Thanh điều hướng chính của ứng dụng
 * Hiển thị logo, menu theo vai trò (Khách hàng / Quản trị viên) và trạng thái đăng nhập
 */
const Navbar = ({ menuOpen, setMenuOpen }) => {
  const auth = useAuth?.() || {};
  const { user, token, logout } = auth;
  const navigate = useNavigate();
  const location = useLocation();

  // Xác thực và phân quyền người dùng
  const role = user?.role || auth.role;
  const fullName = user?.fullName || auth.fullName || user?.name || user?.email || 'Tài khoản';
  const isAuthenticated = Boolean(auth.isAuthenticated ?? (user || token));
  const isStaff = role === 'Staff';
  const isManager = role === 'Admin' || isStaff;

  // Xử lý đăng xuất người dùng
  const handleLogout = async () => {
    try {
      if (typeof logout === 'function') {
        await logout();
      }
    } catch (err) {
      console.error('Lỗi khi đăng xuất:', err);
    } finally {
      setMenuOpen(false);
      navigate('/login');
    }
  };

  const closeMenu = () => setMenuOpen(false);

  const isActive = (path) => location.pathname === path;

  return (
    <nav className="navbar" aria-label="Điều hướng chính" onKeyDown={e => {
      if (menuOpen && e.key === 'Escape') {
        closeMenu();
        e.currentTarget.querySelector('.navbar-hamburger').focus();
      }
    }}>
      <div className="navbar-container">
        {/* Logo */}
        <Link to="/" className="navbar-logo" onClick={closeMenu}>
          <img src="/mark.svg" width="36" height="36" alt="" />
          <span className="logo-text">Car Rental <b>AI</b></span>
        </Link>

        {/* Nút Hamburger trên màn hình di động */}
        <button
          type="button"
          className="navbar-hamburger"
          aria-expanded={menuOpen}
          aria-controls="navigation"
          aria-label={menuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <FiX size={24} /> : <FiMenu size={24} />}
        </button>

        {/* Menu điều hướng chính trên Desktop */}
        <div id="navigation" className={`navbar-menu ${menuOpen ? 'is-active' : ''}`}>
          <div className="navbar-links">
            <Link
              to="/"
              className={`navbar-link ${isActive('/') ? 'active' : ''}`}
              onClick={closeMenu}
            >
              Trang chủ
            </Link>
            <Link
              to="/cars"
              className={`navbar-link ${isActive('/cars') ? 'active' : ''}`}
              onClick={() => {
                closeMenu();
                if (isActive('/cars')) window.scrollTo({ top: 0, behavior: 'instant' });
              }}
            >
              Danh sách xe
            </Link>

            {/* Lịch sử thuê: mọi tài khoản đã đăng nhập */}
            {isAuthenticated && (
              <Link
                to="/my-bookings"
                className={`navbar-link ${isActive('/my-bookings') ? 'active' : ''}`}
                onClick={closeMenu}
              >
                Lịch sử thuê
              </Link>
            )}
            {isAuthenticated && (
              <Link
                to="/favorites"
                className={`navbar-link ${isActive('/favorites') ? 'active' : ''}`}
                onClick={closeMenu}
              >
                Yêu thích
              </Link>
            )}

            {/* Menu quản lý: Admin và Staff */}
            {isAuthenticated && isManager && (
              <>
                <Link className="navbar-link management-entry" to="/admin" onClick={closeMenu}>Quản lý</Link>
                <div className="operations-menu">
                  <strong>Điều hành</strong>
                  {NAV_ITEMS.filter(i => i.roles.includes(role)).map(i => {
                    const Icon = managementIcons[i.to] || FiGrid;
                    const active = isActive(i.to) || (i.to !== '/admin' && location.pathname.startsWith(`${i.to}/`));
                    return (
                      <Link key={i.to} to={i.to} aria-current={active ? 'page' : undefined} onClick={closeMenu}>
                        <Icon aria-hidden="true" />{i.label}
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Khu vực trạng thái tài khoản phía bên phải */}
          <div className="navbar-auth">
            {isAuthenticated ? (
              <div className="auth-user-info">
                <Link className="user-name" to="/profile" onClick={closeMenu}>
                  {user?.avatarKey
                    ? <img className="initial" alt="" src={imageUrl({ FilePath: user.avatarKey })} />
                    : <span className="initial" aria-hidden="true">{fullName.trim().split(/\s+/).at(-1)[0]}</span>}
                  <span className="account-name" title={fullName}>{fullName}</span>
                  {isManager && <span className="admin-badge">{roleLabel(role)}</span>}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn btn-logout"
                >
                  <FiLogOut aria-hidden="true" /> Đăng xuất
                </button>
              </div>
            ) : (
              <div className="auth-actions">
                <Link
                  to="/login"
                  className="btn btn-login"
                  onClick={closeMenu}
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="btn btn-register"
                  onClick={closeMenu}
                >
                  Đăng ký
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;

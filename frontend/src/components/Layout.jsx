import React, { useLayoutEffect, useState } from 'react';
import useAuth from '../auth/AuthContext';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import ChatWidget from './ChatWidget';

/**
 * Layout chung cho toàn bộ ứng dụng Car Rental AI.
 * Bao gồm: Thanh điều hướng (Navbar), nội dung chính (Outlet),
 * chân trang (Footer), và Trợ lý AI (ChatWidget).
 */
const Layout = () => {
  const { pathname } = useLocation();
  const { token } = useAuth();
  const [openPanel, setOpenPanel] = useState(null);
  useLayoutEffect(() => {
    setOpenPanel(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  const section = pathname.split('/')[1] || 'home';
  return (
    <div className="layout" data-section={section}>
      <a className="skip-content" href="#content">Đến nội dung chính</a>
      <Navbar menuOpen={openPanel === 'menu'} setMenuOpen={open => setOpenPanel(open ? 'menu' : null)} />
      <main className="main-content" id="content">
        <React.Suspense fallback={<p className="page-container" role="status">Đang tải trang…</p>}>
          <Outlet />
        </React.Suspense>
      </main>
      <footer className="footer">© {new Date().getFullYear()} Car Rental AI</footer>
      <ChatWidget key={token || 'guest'} isOpen={openPanel === 'chat'} setIsOpen={open => setOpenPanel(open ? 'chat' : null)} />
    </div>
  );
};

export default Layout;

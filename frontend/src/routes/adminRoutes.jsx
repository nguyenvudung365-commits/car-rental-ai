import React, { lazy } from 'react';

const AdminBookingsPage = lazy(() => import('../pages/admin/AdminBookingsPage'));
const AdminReturnPage = lazy(() => import('../pages/admin/AdminReturnPage'));
const AdminCarsPage = lazy(() => import('../pages/admin/AdminCarsPage'));
const AdminReportsPage = lazy(() => import('../pages/admin/AdminReportsPage'));
const AdminUsersPage = lazy(() => import('../pages/admin/AdminUsersPage'));
const AdminAuditLogsPage = lazy(() => import('../pages/admin/AdminAuditLogsPage'));
const AdminBlacklistPage = lazy(() => import('../pages/admin/AdminBlacklistPage'));
const AdminDocumentsPage = lazy(() => import('../pages/admin/AdminDocumentsPage'));
const AdminCustomersPage = lazy(() => import('../pages/admin/AdminCustomersPage'));
const AdminCustomerDetailPage = lazy(() => import('../pages/admin/AdminCustomerDetailPage'));
const AdminHandoverPage = lazy(() => import('../pages/admin/AdminHandoverPage'));
const AdminPricingPage = lazy(() => import('../pages/admin/AdminPricingPage'));
const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage'));
const AdminCalendarPage = lazy(() => import('../pages/admin/AdminCalendarPage'));
const AdminMaintenancePage = lazy(() => import('../pages/admin/AdminMaintenancePage'));

export const adminRoutes = [
  { path: '/admin', element: <AdminDashboardPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/calendar', element: <AdminCalendarPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/maintenance', element: <AdminMaintenancePage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/bookings', element: <AdminBookingsPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/bookings/:id/handover', element: <AdminHandoverPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/returns', element: <AdminReturnPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/cars', element: <AdminCarsPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/customers', element: <AdminCustomersPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/customers/:id', element: <AdminCustomerDetailPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/documents', element: <AdminDocumentsPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/blacklist', element: <AdminBlacklistPage />, roles: ['Staff', 'Admin'] },
  { path: '/admin/reports', element: <AdminReportsPage />, roles: ['Admin'] },
  { path: '/admin/pricing', element: <AdminPricingPage />, roles: ['Admin'] },
  { path: '/admin/users', element: <AdminUsersPage />, roles: ['Admin'] },
  { path: '/admin/audit-logs', element: <AdminAuditLogsPage />, roles: ['Admin'] },
];

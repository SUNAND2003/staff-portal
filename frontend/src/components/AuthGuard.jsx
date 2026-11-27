import { Navigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';

export default function AuthGuard({ children, role, adminRedirect }) {
  const { isAuthenticated, user } = useAuthStore();

  // Not logged in → go to login
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  // Role-restricted routes
  if (role === 'superadmin') {
    if (user.role !== 'superadmin') {
      return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
    }
  }

  if (role === 'admin') {
    if (!['admin', 'manager', 'superadmin'].includes(user.role)) {
      // Employee tried to access admin route → send to their dashboard
      return <Navigate to="/dashboard" replace />;
    }
  }

  // Admin or Super Admin trying to access employee route (e.g. /dashboard) → redirect
  if (adminRedirect) {
    if (user.role === 'superadmin') {
      return <Navigate to="/superadmin" replace />;
    }
    if (user.role === 'admin') {
      return <Navigate to={adminRedirect} replace />;
    }
  }

  return children;
}
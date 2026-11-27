import { useAuthStore } from '../store/store';

const useAuth = () => {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);
  const updateUser = useAuthStore((s) => s.updateUser);
  const clearError = useAuthStore((s) => s.clearError);

  const isSuperAdmin = user?.role === 'superadmin';
  const isAdmin = user?.role === 'admin' || isSuperAdmin;
  const isManager = user?.role === 'manager' || isAdmin;

  return {
    user,
    token,
    isAuthenticated,
    isLoading,
    error,
    isSuperAdmin,
    isManager,
    isAdmin,
    login,
    logout,
    updateUser,
    clearError,
  };
};

export default useAuth;
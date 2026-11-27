import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";

import Login               from "../pages/Login";
import Dashboard          from "../pages/Dashboard";
import Reports            from "../pages/Reports";
import Tasks              from "../pages/Tasks";
import LeaveManagement    from "../pages/LeaveManagement";
import WorkTracker        from "../pages/WorkTracker";
import EmployeeAttendance from "../pages/EmployeeAttendance";
import Profile            from "../pages/Profile";
import AdminPanel         from "../pages/AdminPanel";
import AdminAttendance    from "../pages/AdminAttendance";
import AdminLeave         from "../pages/AdminLeave";
import AdminWorkTrack     from "../pages/AdminWorkTrack";
import AdminStaff         from "../pages/AdminStaff";
import AdminTasks         from "../pages/AdminTasks";
import AdminConfig        from "../pages/AdminConfig";
import AuthGuard          from "../components/AuthGuard";

// Dynamic optional imports — safely resolves when test folder is present locally
const testModules = import.meta.glob("../test/pages/*.jsx");

const SuperAdminDashboard = testModules["../test/pages/SuperAdminDashboard.jsx"]
  ? lazy(testModules["../test/pages/SuperAdminDashboard.jsx"])
  : null;
const SuperAdminPunchEditor = testModules["../test/pages/SuperAdminPunchEditor.jsx"]
  ? lazy(testModules["../test/pages/SuperAdminPunchEditor.jsx"])
  : null;
const SuperAdminStaff = testModules["../test/pages/SuperAdminStaff.jsx"]
  ? lazy(testModules["../test/pages/SuperAdminStaff.jsx"])
  : null;

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login />} />

      {/* Employee routes (Admins automatically redirected to admin equivalent) */}
      <Route path="/dashboard"   element={<AuthGuard adminRedirect="/admin"><Dashboard /></AuthGuard>} />
      <Route path="/attendance"  element={<AuthGuard adminRedirect="/admin/attendance"><EmployeeAttendance /></AuthGuard>} />
      <Route path="/tasks"       element={<AuthGuard adminRedirect="/admin/tasks"><Tasks /></AuthGuard>} />
      <Route path="/leave"       element={<AuthGuard adminRedirect="/admin/leave"><LeaveManagement /></AuthGuard>} />
      <Route path="/worktracker" element={<AuthGuard adminRedirect="/admin/worktrack"><WorkTracker /></AuthGuard>} />
      <Route path="/reports"     element={<AuthGuard adminRedirect="/admin"><Reports /></AuthGuard>} />
      <Route path="/profile"     element={<AuthGuard><Profile /></AuthGuard>} />

      {/* Admin + Manager only */}
      <Route path="/admin"            element={<AuthGuard role="admin"><AdminPanel /></AuthGuard>}/>
      <Route path="/admin/attendance" element={<AuthGuard role="admin"><AdminAttendance /></AuthGuard>}/>
      <Route path="/admin/leave"      element={<AuthGuard role="admin"><AdminLeave /></AuthGuard>}/>
      <Route path="/admin/worktrack"  element={<AuthGuard role="admin"><AdminWorkTrack /></AuthGuard>}/>
      <Route path="/admin/staff"      element={<AuthGuard role="admin"><AdminStaff /></AuthGuard>}/>
      <Route path="/admin/tasks"      element={<AuthGuard role="admin"><AdminTasks /></AuthGuard>} />
      <Route path="/admin/config"     element={<AuthGuard role="admin"><AdminConfig /></AuthGuard>} />

      {/* Super Admin Secret Executive routes (loaded when test folder is present) */}
      {SuperAdminDashboard && (
        <Route
          path="/superadmin"
          element={
            <AuthGuard role="superadmin">
              <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>}>
                <SuperAdminDashboard />
              </Suspense>
            </AuthGuard>
          }
        />
      )}
      {SuperAdminStaff && (
        <Route
          path="/superadmin/staff"
          element={
            <AuthGuard role="superadmin">
              <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>}>
                <SuperAdminStaff />
              </Suspense>
            </AuthGuard>
          }
        />
      )}
      {SuperAdminPunchEditor && (
        <Route
          path="/superadmin/punches"
          element={
            <AuthGuard role="superadmin">
              <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>}>
                <SuperAdminPunchEditor />
              </Suspense>
            </AuthGuard>
          }
        />
      )}

      {/* Fallback */}
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
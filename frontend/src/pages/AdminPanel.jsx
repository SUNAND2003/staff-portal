import { useState, useEffect, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import AdminSidebar from "../layouts/AdminSidebar";
import useAuthStore from "../store/authStore";
import { punchAPI } from "../services/api";
import { getAvatarUrl, isSundayDate } from "../utils/helpers";
import {
  getAttendanceReport, getLeaveRequests,
  approveLeaveRequest, rejectLeaveRequest,
  getWorkTasks, mapAttendanceRecord, mapLeave, getCompletedHours,
} from "../utils/adminData";
import {
  LogOut, TrendingUp, Menu, CheckCircle2,
  CalendarDays, Briefcase, RefreshCw, XCircle, Clock,
} from "lucide-react";

const STATUS_STYLE = {
  Present:    { bg: "bg-emerald-100", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  Absent:     { bg: "bg-red-100",     text: "text-red-700",     border: "border-red-200",     dot: "bg-red-500"     },
  Late:       { bg: "bg-amber-100",   text: "text-amber-700",   border: "border-amber-200",   dot: "bg-amber-500"   },
  "On Break": { bg: "bg-yellow-100",  text: "text-yellow-700",  border: "border-yellow-200",  dot: "bg-yellow-500"  },
  "On Leave": { bg: "bg-blue-100",    text: "text-blue-700",    border: "border-blue-200",    dot: "bg-blue-500"    },
};

export default function AdminPanel() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  // Validate admin role on component mount and refresh
  useEffect(() => {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  const [mobileOpen,        setMobileOpen]        = useState(false);
  const [attendance,        setAttendance]        = useState([]);
  const [leaves,            setLeaves]            = useState([]);
  const [workTasks,         setWorkTasks]         = useState([]);
  const [lastSync,          setLastSync]          = useState(null);
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState(() => Date.now());
  const [now,               setNow]               = useState(() => new Date());
  const [filterStatus,      setFilterStatus]      = useState("All");
  const [loading,           setLoading]           = useState(true);
  const [livePunch,         setLivePunch]         = useState([]);

  // Live real-time clock and ticker (ticks every second)
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshLivePunches = useCallback(async () => {
    try {
      const data = await punchAPI.getLivePunches(50, 0);
      setLivePunch(data.punches || []);
    } catch (error) {
      console.error("Error fetching live punches:", error);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [att, lvs, tasks] = await Promise.all([
        getAttendanceReport(),
        getLeaveRequests(),
        getWorkTasks(),
        refreshLivePunches(),
      ]);
      setAttendance((att || []).map(mapAttendanceRecord));
      setLeaves((lvs || []).map(mapLeave));
      setWorkTasks(tasks || []);
      setLastSync(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }));
      setLastSyncTimestamp(Date.now());
    } catch (e) {
      console.error("Admin refresh error:", e);
    } finally {
      setLoading(false);
    }
  }, [refreshLivePunches]);

  useEffect(() => { refresh(); }, [refresh]);

  // Auto-refresh every 30 seconds for live feel
  useEffect(() => {
    const id = setInterval(refresh, 30000);
    return () => clearInterval(id);
  }, [refresh]);

  // Poll for live punches every 5 seconds
  useEffect(() => {
    const id = setInterval(refreshLivePunches, 5000);
    return () => clearInterval(id);
  }, [refreshLivePunches]);

  // Listen for local punch or status update events (from same browser)
  useEffect(() => {
    const handlePunch = () => {
      refreshLivePunches();
    };
    const handleUpdate = () => {
      refresh();
    };
    window.addEventListener("punch", handlePunch);
    window.addEventListener("attendanceUpdate", handleUpdate);
    return () => {
      window.removeEventListener("punch", handlePunch);
      window.removeEventListener("attendanceUpdate", handleUpdate);
    };
  }, [refreshLivePunches, refresh]);

  const presentCount  = attendance.filter((r) => r.status === "Present" || r.status === "Late" || r.status === "On Break").length;
  const absentCount   = attendance.filter((r) => r.status === "Absent").length;
  const lateCount     = attendance.filter((r) => r.isLate).length;
  const onLeaveCount  = leaves.filter((l) => l.status === "Approved").length;
  const pendingLeaves = leaves.filter((l) => l.status === "Pending").length;
  const runningTasks  = workTasks.filter((t) => t.status === "in_progress").length;
  const doneTasks     = workTasks.filter((t) => t.status === "completed").length;

  const STATS = [
    { label: "Present Today",  value: String(presentCount),  icon: <CheckCircle2 size={22} />, color: "bg-emerald-100 text-emerald-700", trend: `of ${attendance.length} employees` },
    { label: "Absent Today",   value: String(absentCount),   icon: <XCircle size={22} />,      color: "bg-red-100 text-red-700",         trend: `${lateCount} arrived late`         },
    { label: "Approved Leave", value: String(onLeaveCount),  icon: <CalendarDays size={22} />, color: "bg-blue-100 text-blue-700",       trend: `${pendingLeaves} pending approval` },
    { label: "Running Tasks",  value: String(runningTasks),  icon: <Briefcase size={22} />,    color: "bg-purple-100 text-purple-700",   trend: `${doneTasks} completed`            },
  ];

  const filtered = filterStatus === "All"
    ? attendance
    : filterStatus === "Late"
      ? attendance.filter((r) => r.status === "Late" || r.isLate)
      : attendance.filter((r) => r.status === filterStatus);

  const handleLeaveAction = async (id, action) => {
    try {
      if (action === "Approved") await approveLeaveRequest(id);
      else await rejectLeaveRequest(id);
      await refresh();
    } catch (e) {
      console.error("Leave action error:", e);
    }
  };

  const handleLogout = async () => { await logout(); navigate("/login", { replace: true }); };

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      <AdminSidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* HEADER */}
        <div className="relative overflow-hidden bg-black px-3.5 sm:px-6 py-3 sm:py-5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
              <button
                className="text-white md:hidden p-2 rounded-xl bg-white/10 active:scale-95 transition-all shrink-0"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
              >
                <Menu size={20} />
              </button>
              <div className="md:hidden min-w-0">
                <h1 className="text-sm sm:text-base font-black text-white leading-none tracking-wider truncate">HEXA ADMIN</h1>
                <span className="font-mono text-[10px] sm:text-[11px] text-emerald-400 font-bold block mt-0.5">
                  {now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              <div className="hidden items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white/70 backdrop-blur-md sm:flex">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
                </span>
                <Clock size={13} className="text-emerald-400" />
                <span className="font-mono font-bold text-white tracking-wide">
                  {now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })}
                </span>
                {lastSync && (
                  <>
                    <span className="text-white/30">•</span>
                    <span className="text-white/60">
                      Synced {Math.max(0, Math.floor((now.getTime() - lastSyncTimestamp) / 1000)) < 5 ? "just now" : `${Math.max(0, Math.floor((now.getTime() - lastSyncTimestamp) / 1000))}s ago`}
                    </span>
                  </>
                )}
              </div>

              <button
                onClick={refresh}
                className="rounded-xl bg-white/10 p-2 text-white transition-all hover:bg-white/20 active:scale-95"
                title="Refresh"
              >
                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              </button>

              <Link to="/profile" title="View Profile" className="flex items-center gap-2.5">
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-bold text-white">{user?.name}</p>
                  <p className="text-xs text-white/60">Administrator</p>
                </div>
                {getAvatarUrl(user?.avatarUrl) ? (
                  <img
                    src={getAvatarUrl(user.avatarUrl)}
                    alt={user?.name || "Admin"}
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                    className="h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover border border-white/20 shadow-lg shrink-0"
                  />
                ) : (
                  <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-white text-xs sm:text-sm font-bold text-[#111827] shadow-lg shrink-0">
                    {user?.name?.[0] || "A"}
                  </div>
                )}
              </Link>

              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl border border-white/10 bg-white/10 px-2.5 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm font-semibold text-white backdrop-blur-md transition-all hover:bg-white/20 active:scale-95"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* CONTENT */}
        <div className="mx-auto w-full max-w-7xl p-3.5 sm:p-6 md:p-7 space-y-6 sm:space-y-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">Good Morning, {user?.name} 👋</h2>
            <p className="mt-1 text-xs sm:text-sm text-gray-500">Here's what's happening today.</p>
          </div>

          {/* STATS */}
          <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
            {STATS.map((s) => (
              <div
                key={s.label}
                className="rounded-2xl sm:rounded-[30px] border border-gray-200 bg-white/95 p-3.5 sm:p-6 shadow-sm backdrop-blur-md transition-all hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium text-gray-500 truncate">{s.label}</p>
                    <h3 className="mt-1 sm:mt-3 text-2xl sm:text-4xl font-black text-gray-900">{s.value}</h3>
                    <p className="mt-1 sm:mt-3 flex items-center gap-1 text-[10px] sm:text-xs font-medium text-gray-400 truncate">
                      <TrendingUp size={11} className="shrink-0" />
                      <span className="truncate">{s.trend}</span>
                    </p>
                  </div>
                  <div className={`flex h-10 w-10 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl ${s.color}`}>
                    {s.icon}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* LIVE PUNCH DATA */}
          {livePunch.length > 0 && (
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-blue-200 bg-gradient-to-br from-blue-50 to-white shadow-sm backdrop-blur-md">
              <div className="border-b border-blue-100 px-4 py-3.5 sm:px-6 sm:py-5">
                <div className="flex items-center gap-2">
                  <Clock size={18} className="text-blue-600 sm:w-5 sm:h-5" />
                  <h3 className="text-lg sm:text-2xl font-black text-gray-900">Live Punch Activity</h3>
                </div>
                <p className="mt-0.5 text-xs sm:text-sm text-gray-500">Real-time attendance updates</p>
              </div>
              <div className="max-h-64 divide-y divide-blue-100 overflow-y-auto">
                {livePunch.map((entry) => {
                  const timestamp = new Date(entry.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                  const isCheckIn = entry.action === "Punch In";
                  const isCheckOut = entry.action === "Punch Out";
                  const isBreakStart = entry.action === "Break Start";
                  const isBreakEnd = entry.action === "Break End";
                  
                  let bgColor = "bg-blue-50";
                  let iconColor = "text-blue-600";
                  if (isCheckIn) { bgColor = "bg-emerald-50"; iconColor = "text-emerald-600"; }
                  else if (isCheckOut) { bgColor = "bg-red-50"; iconColor = "text-red-600"; }
                  else if (isBreakStart || isBreakEnd) { bgColor = "bg-amber-50"; iconColor = "text-amber-600"; }
                  
                  return (
                    <div key={entry._id} className={`flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 gap-3 ${bgColor} transition-all hover:bg-opacity-75`}>
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full ${iconColor} bg-white shadow-sm`}>
                          {isCheckIn && <CheckCircle2 size={16} />}
                          {isCheckOut && <XCircle size={16} />}
                          {(isBreakStart || isBreakEnd) && <Clock size={16} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">{entry.employeeName}</p>
                          <p className="text-[11px] sm:text-xs text-gray-600 truncate">{entry.action} · {entry.employeeId}</p>
                        </div>
                      </div>
                      <span className="text-[11px] sm:text-xs font-mono font-semibold text-gray-500 shrink-0">{timestamp}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ATTENDANCE REPORT */}
          <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm backdrop-blur-md">
            <div className="flex flex-col gap-3.5 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-lg sm:text-2xl font-black text-gray-900">Attendance Report</h3>
                <p className="mt-0.5 text-xs sm:text-sm text-gray-500">Daily employee attendance overview</p>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                {["All", "Present", "Late", "Absent", "On Leave"].map((status) => (
                  <button
                    key={status}
                    onClick={() => setFilterStatus(status)}
                    className={`shrink-0 rounded-full px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs font-bold transition-all ${
                      filterStatus === status
                        ? "bg-gradient-to-r from-[#111827] to-[#374151] text-white shadow-md"
                        : "border border-gray-200 bg-white text-gray-600 hover:bg-slate-50"
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {/* MOBILE ATTENDANCE CARDS */}
            <div className="divide-y divide-gray-100 block md:hidden">
              {loading ? (
                <div className="py-16 text-center text-sm text-gray-400">Loading...</div>
              ) : filtered.length === 0 ? (
                <div className="py-16 text-center text-sm text-gray-400">No attendance records found.</div>
              ) : (
                filtered.map((r, i) => {
                  const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                  const st = isSundayLeave ? STATUS_STYLE["Absent"] : (STATUS_STYLE[r.status] || STATUS_STYLE["Absent"]);
                  const info = getCompletedHours(r, now);
                  return (
                    <div key={r.id || i} className="p-3.5 sm:p-4 space-y-2.5 sm:space-y-3 bg-white">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {getAvatarUrl(r.avatar || r.avatarUrl) ? (
                            <img
                              src={getAvatarUrl(r.avatar || r.avatarUrl)}
                              alt={r.name}
                              className="h-9 w-9 rounded-full object-cover border border-gray-200 shrink-0 shadow-sm"
                              onError={(e) => { e.currentTarget.style.display = "none"; }}
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shadow-sm">
                              {r.name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?"}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 truncate">{r.name}</p>
                            <p className="text-[11px] text-gray-500 truncate">{r.department || "Staff"}</p>
                          </div>
                        </div>
                        <span className="rounded-xl bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700 shrink-0 border border-indigo-200">
                          {r.id || "—"}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">Check In</span>
                          <span className="font-semibold text-gray-800 font-mono text-xs">{r.checkIn}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">Check Out</span>
                          <span className="font-semibold text-gray-800 font-mono text-xs">{r.checkOut}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">Hours</span>
                          <span className="font-bold text-indigo-600 flex items-center justify-center gap-1 text-xs">
                            {info.display}
                            {info.isActive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-gray-400 font-medium">Status</span>
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${st.bg} ${st.text} ${st.border}`}>
                            <span className={`h-2 w-2 rounded-full ${st.dot}`} />{isSundayLeave ? "Sunday Leave" : r.status}
                          </span>
                          {r.isLate && r.status !== "Late" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">
                              Late
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* DESKTOP ATTENDANCE TABLE */}
            <div className="overflow-x-auto hidden md:block">
              <table className="min-w-[720px] w-full">
                <thead>
                  <tr className="border-b border-gray-100 bg-slate-50">
                    {["Employee", "Employee ID", "Punch In", "Punch Out", "Hours", "Status"].map((h) => (
                      <th key={h} className="px-5 py-4 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr><td colSpan={6} className="py-16 text-center text-sm text-gray-400">Loading...</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={6} className="py-16 text-center text-sm text-gray-400">No attendance records found.</td></tr>
                  ) : filtered.map((r, i) => {
                    const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                    const st = isSundayLeave ? STATUS_STYLE["Absent"] : (STATUS_STYLE[r.status] || STATUS_STYLE["Absent"]);
                    const info = getCompletedHours(r, now);
                    return (
                      <tr key={r.id || i} className="transition-all hover:bg-slate-50">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            {getAvatarUrl(r.avatar || r.avatarUrl) ? (
                              <img
                                src={getAvatarUrl(r.avatar || r.avatarUrl)}
                                alt={r.name}
                                className="h-10 w-10 rounded-full object-cover border border-gray-200 shrink-0 shadow-sm"
                                onError={(e) => { e.currentTarget.style.display = "none"; }}
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shadow-sm">
                                {r.name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?"}
                              </div>
                            )}
                            <span className="text-sm font-bold text-gray-900">{r.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4"><span className="rounded-xl bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700">{r.id || "—"}</span></td>
                        <td className="px-5 py-4 text-sm font-semibold text-gray-700">{r.checkIn}</td>
                        <td className="px-5 py-4 text-sm font-semibold text-gray-700">{r.checkOut}</td>
                        <td className="px-5 py-4">
                          <div className="relative group inline-block">
                            <span
                              title={`${info.fullText} | In: ${r.checkIn} | Out: ${r.checkOut !== "—" ? r.checkOut : (info.isActive ? "Working" : "—")}`}
                              className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-gray-700 border border-gray-200 cursor-pointer inline-flex items-center gap-1.5 transition-all group-hover:bg-indigo-50 group-hover:text-indigo-700 group-hover:border-indigo-200 shadow-sm"
                            >
                              {info.display}
                              {info.isActive && (
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                              )}
                            </span>
                            <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 hidden group-hover:flex flex-col w-48 p-2.5 rounded-xl bg-slate-900 text-white shadow-xl border border-slate-700 text-xs">
                              <div className="flex items-center justify-between pb-1 mb-1 border-b border-slate-800 text-[10px] text-slate-400 uppercase font-bold">
                                <span>Hours Completed</span>
                                <span className="text-indigo-400">{info.statusLabel}</span>
                              </div>
                              <div className="font-bold text-white text-xs mb-1">{info.fullText}</div>
                              <div className="text-[10px] text-slate-300 font-mono space-y-0.5">
                                <div>In: {r.checkIn}</div>
                                <div>Out: {r.checkOut !== "—" ? r.checkOut : (info.isActive ? "Working" : "—")}</div>
                              </div>
                              <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-1.5">
                            <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${st.bg} ${st.text} ${st.border}`}>
                              <span className={`h-2 w-2 rounded-full ${st.dot}`} />{isSundayLeave ? "Sunday Leave" : r.status}
                            </span>
                            {r.isLate && r.status !== "Late" && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">
                                Late
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* PENDING LEAVES */}
          {leaves.filter(l => l.status === "Pending").length > 0 && (
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
              <div className="border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5">
                <h3 className="text-lg sm:text-2xl font-black text-gray-900">Pending Leave Requests</h3>
                <p className="mt-0.5 text-xs sm:text-sm text-gray-500">{leaves.filter(l => l.status === "Pending").length} awaiting your approval</p>
              </div>
              <div className="divide-y divide-gray-100">
                {leaves.filter(l => l.status === "Pending").map((l) => (
                  <div key={l.id} className="flex flex-col gap-3 px-4 py-3.5 sm:px-6 sm:py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-gray-900 truncate">{l.name} <span className="font-normal text-gray-400">({l.employeeId})</span></p>
                      <p className="text-xs text-gray-500">{l.type} · {l.startDate} – {l.endDate} · {l.days} day(s)</p>
                      {l.reason && (
                        <p className="mt-1 text-xs text-gray-400 italic">"{l.reason}"</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <button
                        onClick={() => handleLeaveAction(l.id, "Approved")}
                        className="flex-1 sm:flex-initial rounded-xl bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-200 active:scale-95 transition-all text-center"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleLeaveAction(l.id, "Rejected")}
                        className="flex-1 sm:flex-initial rounded-xl bg-red-100 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-200 active:scale-95 transition-all text-center"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

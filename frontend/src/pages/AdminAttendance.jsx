import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import AdminSidebar from "../layouts/AdminSidebar";
import useAuthStore from "../store/authStore";
import { getAvatarUrl, downloadCsv, isSundayDate, buildDailyPunchReportRows } from "../utils/helpers";
import { mapAttendanceRecord, getCompletedHours, isLateCheckIn } from "../utils/adminData";
import { Radio, Search, RefreshCw, Menu, Download, Calendar, User, X, Clock, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { attendanceAPI, punchAPI, employeeAPI } from "../services/api";
const ACTION_STYLE = {
  "Punch In":    { pill: "bg-emerald-100 text-emerald-700 border border-emerald-200", dot: "bg-emerald-500", label: "Punch In"    },
  "Break Start": { pill: "bg-amber-100 text-amber-700 border border-amber-200",       dot: "bg-amber-400",   label: "Break Start" },
  "Break End":   { pill: "bg-blue-100 text-blue-700 border border-blue-200",          dot: "bg-blue-400",    label: "Break End"   },
  "Punch Out":   { pill: "bg-red-100 text-red-700 border border-red-200",             dot: "bg-red-500",     label: "Punch Out"   },
};

const STATUS_STYLE = {
  Present:    "bg-emerald-100 text-emerald-700 border border-emerald-200",
  Late:       "bg-amber-100 text-amber-700 border border-amber-200",
  "On Break": "bg-yellow-100 text-yellow-700 border border-yellow-200",
  "On Leave": "bg-blue-100 text-blue-700 border border-blue-200",
  Absent:     "bg-slate-100 text-gray-500 border border-gray-200",
};

const fmtTime = (iso) => iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "--";
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "--";

const todayStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export default function AdminAttendance() {
  const navigate = useNavigate();
  const { user } = useAuthStore();

  // Validate admin role
  useEffect(() => {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);
  const [mobileOpen,        setMobileOpen]        = useState(false);
  const [now,               setNow]               = useState(() => new Date());
  const [search,            setSearch]            = useState("");

  // Live real-time clock ticker
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const [attendance,        setAttendance]        = useState([]);
  const [liveFeed,          setLiveFeed]          = useState([]);
  const [loading,           setLoading]           = useState(true);
  const [refreshing,        setRefreshing]        = useState(false);
  const [exporting,         setExporting]         = useState(false);
  const [exportingPunch,    setExportingPunch]    = useState(false);
  const [exportMode,        setExportMode]        = useState("range"); // "range" | "month" | "all"
  const [exportMonth,       setExportMonth]       = useState(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
  });
  const [newCount,          setNewCount]          = useState(0);
  const [flashIds,          setFlashIds]          = useState(new Set());
  const [punchExportDate,      setPunchExportDate]      = useState(todayStr());
  const [punchExportEndDate,   setPunchExportEndDate]   = useState(todayStr());
  const [allEmployees,         setAllEmployees]         = useState([]);
  const [selectedEmployee,     setSelectedEmployee]     = useState(null);   // { id, name } | null = all
  const [empSearch,            setEmpSearch]            = useState("");
  const [empDropOpen,          setEmpDropOpen]          = useState(false);
  const [calEmployeeId,        setCalEmployeeId]        = useState("");
  const [calMonth,             setCalMonth]             = useState(() => {
    const ist = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return ist.slice(0, 7);
  });
  const [calRecords,           setCalRecords]           = useState([]);
  const [calPunches,           setCalPunches]           = useState([]);
  const [calSelectedDay,       setCalSelectedDay]       = useState(null);
  const empDropRef = useRef(null);
  const feedRef    = useRef(null);
  const prevIds    = useRef(new Set());

  // Close employee dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (empDropRef.current && !empDropRef.current.contains(e.target)) setEmpDropOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

 const reload = useCallback(async (isSilent = false) => {
  if (!isSilent) setLoading(true);
  setRefreshing(true);
  try {
    // Attendance table — check-in/check-out summary per employee
    const records = await attendanceAPI.getAllAttendance();
    const mapped  = (records || []).map(mapAttendanceRecord);
    setAttendance(mapped);

    // Live feed — every punch event from MongoDB (works across all browsers)
    const liveData = await punchAPI.getLivePunches(100, 0);
    const feed = (liveData?.punches || []).map((p) => ({
      _id:          p._id,
      employeeId:   p.employeeId,
      employeeName: p.employeeName,
      action:       p.action,   // "Punch In" | "Break Start" | "Break End" | "Punch Out"
      timestamp:    p.timestamp,
      status:       p.status,
    }));

    // Detect new punch events since last poll
    const currentIds = new Set(feed.map((f) => f._id));
    const newIds     = [...currentIds].filter((id) => !prevIds.current.has(id));

    if (newIds.length > 0 && prevIds.current.size > 0) {
      setNewCount((n) => n + newIds.length);
      setFlashIds(new Set(newIds));
      setTimeout(() => setFlashIds(new Set()), 3000);
      if (feedRef.current) feedRef.current.scrollTop = 0;
    }

    prevIds.current = currentIds;
    setLiveFeed(feed);
  } catch (e) {
    console.error("AdminAttendance reload error:", e);
  } finally {
    if (!isSilent) setLoading(false);
    setRefreshing(false);
  }
}, []);

useEffect(() => { reload(); }, [reload]);

// Load full employee list once for the dropdown (independent of today's attendance)
useEffect(() => {
  employeeAPI.getAll({ status: "active", limit: 1000 })
    .then((data) => {
      const list = (data?.employees || data || [])
        .filter((e) => e.role === "employee")
        .map((e) => ({ id: e.employeeId || e._id, name: e.name }))
        .filter((e) => e.id && e.name)
        .sort((a, b) => a.name.localeCompare(b.name));
      setAllEmployees(list);
      if (list.length > 0) {
        setCalEmployeeId((prev) => prev || list[0].id);
      }
    })
    .catch(() => {});
}, []);

const loadCalendarAttendance = useCallback(async () => {
  if (!calEmployeeId || !calMonth) {
    setCalRecords([]);
    setCalPunches([]);
    return;
  }
  try {
    const [yStr, mStr] = calMonth.split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const lastDay = new Date(year, month, 0).getDate();
    const from = `${yStr}-${mStr}-01`;
    const to = `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`;

    const [attRes, punchRes] = await Promise.all([
      attendanceAPI.getAllAttendance({ from, to, employeeId: calEmployeeId }).catch(() => []),
      punchAPI.getAllPunches({ startDate: from, endDate: to, employeeId: calEmployeeId, limit: 1000 }).catch(() => ({ punches: [] })),
    ]);

    const rawList = Array.isArray(attRes) ? attRes : attRes?.records || attRes?.attendance || [];
    const empRecords = rawList
      .filter((r) => {
        const empObj = r.employee && typeof r.employee === "object" ? r.employee : {};
        const rEmpId = r.employeeId || empObj.employeeId || "";
        const rObjId = empObj._id || (typeof r.employee === "string" ? r.employee : "");
        return rEmpId === calEmployeeId || String(rObjId) === String(calEmployeeId);
      })
      .map(mapAttendanceRecord);

    const punchList = (Array.isArray(punchRes?.punches) ? punchRes.punches : []).filter((p) => {
      const pEmpId = p.employeeId || "";
      const pObjId = typeof p.employee === "object" ? p.employee?._id : p.employee;
      return pEmpId === calEmployeeId || String(pObjId) === String(calEmployeeId);
    });

    setCalRecords(empRecords);
    setCalPunches(punchList);
  } catch (err) {
    console.error("Failed to load employee calendar:", err);
    setCalRecords([]);
    setCalPunches([]);
  }
}, [calEmployeeId, calMonth]);

useEffect(() => {
  loadCalendarAttendance();
}, [loadCalendarAttendance]);

// Poll every 20 seconds — live updates across browsers
useEffect(() => {
  const id = setInterval(() => reload(true), 20000);
  return () => clearInterval(id);
}, [reload]);

// Sync immediately when punch or status updates occur in the same browser
useEffect(() => {
  const handleSync = () => {
    reload(true);
    loadCalendarAttendance();
  };
  window.addEventListener("punch", handleSync);
  window.addEventListener("attendanceUpdate", handleSync);
  return () => {
    window.removeEventListener("punch", handleSync);
    window.removeEventListener("attendanceUpdate", handleSync);
  };
}, [reload, loadCalendarAttendance]);

  const handleStatusChange = async (recordId, newStatus) => {
    if (!recordId) return;
    setAttendance((prev) =>
      prev.map((item) =>
        item._raw?._id === recordId ? { ...item, status: newStatus } : item
      )
    );
    try {
      await attendanceAPI.updateAttendance(recordId, { status: newStatus });
      toast.success("Attendance status updated");
      window.dispatchEvent(new CustomEvent("attendanceUpdate"));
      reload();
    } catch (err) {
      console.error("Status update error:", err);
      toast.error("Failed to update status");
      reload();
    }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const exportDate = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
      const headers = ["Date", "Employee ID", "Name", "Department", "Check In", "Check Out", "Hours", "Status"];
      const rows = filtered.map((r) => {
        const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
        return [
          r.date || (typeof r.rawDate === "string" ? r.rawDate.slice(0, 10) : exportDate),
          r.id,
          r.name,
          r.department,
          r.checkIn,
          r.checkOut,
          r.hours,
          isSundayLeave ? "Sunday Leave" : r.status,
        ];
      });
      await downloadCsv(
        [["Export Date", exportDate], [], headers, ...rows],
        `attendance-${todayStr()}.xlsx`
      );
    } catch (err) {
      console.error("Error exporting:", err);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPunchLog = async () => {
    setExportingPunch(true);
    try {
      let queryParams;
      let headerLabel;
      let filename;
      const empTag  = selectedEmployee ? `${selectedEmployee.name} (${selectedEmployee.id})` : "All Employees";
      const empFile = selectedEmployee ? `-${selectedEmployee.id}` : "";

      if (exportMode === "all") {
        queryParams = { date: "all", limit: 100000 };
        headerLabel = `All-Time Punch Report - ${empTag}`;
        filename    = `all-time-punch-log${empFile}.csv`;
      } else if (exportMode === "month") {
        const [y, m] = exportMonth.split("-");
        const lastDay = new Date(parseInt(y), parseInt(m), 0).getDate();
        const startDate = `${y}-${m}-01`;
        const endDate   = `${y}-${m}-${String(lastDay).padStart(2, "0")}`;
        queryParams = { startDate, endDate, limit: 100000 };
        const monthLabel = new Date(parseInt(y), parseInt(m) - 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
        headerLabel = `Monthly Punch Report (${monthLabel}) - ${empTag}`;
        filename    = `punch-log-${exportMonth}${empFile}.csv`;
      } else {
        // custom date range — always send startDate/endDate
        const start = punchExportDate;
        const end   = punchExportEndDate || punchExportDate;
        queryParams = { startDate: start, endDate: end, limit: 100000 };
        if (start === end) {
          headerLabel = `Daily Punch Report (${start}) - ${empTag}`;
          filename    = `punch-log-${start}${empFile}.csv`;
        } else {
          headerLabel = `Punch Report (${start} to ${end}) - ${empTag}`;
          filename    = `punch-log-${start}-to-${end}${empFile}.csv`;
        }
      }

      if (selectedEmployee) queryParams.employeeId = selectedEmployee.id;

      const data = await punchAPI.getAllPunches(queryParams);
      const punches = Array.isArray(data?.punches) ? data.punches : [];

      if (punches.length === 0) {
        alert("No punch records found for the selected filter. Try a different date range or employee.");
        return;
      }

      const headers = ["Date", "Employee ID", "Employee Name", "Punch In", "Punch Out", "Break", "Work Hours", "Status"];
      const dailyRows = buildDailyPunchReportRows(punches, { includeEmployee: true });

      await downloadCsv(
        [
          ["HEXA STAFF PORTAL - PUNCH REPORT"],
          ["Report", headerLabel],
          ["Employee", empTag],
          ["Exported At", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
          ["Total Days", dailyRows.length],
          [],
          headers,
          ...dailyRows,
        ],
        filename.replace(/\.csv$/i, ".xlsx")
      );
    } catch (err) {
      console.error("[PunchExport] error:", err);
      alert(`Export failed: ${err.message || "Unknown error — check browser console."}`);
    } finally {
      setExportingPunch(false);
    }
  };

  const filtered = attendance.filter((r) => {
    const q = search.toLowerCase();
    return (
      r.name?.toLowerCase().includes(q) ||
      r.id?.toLowerCase().includes(q) ||
      r.department?.toLowerCase().includes(q)
    );
  });

  // Employee dropdown: prefer full list from API, fall back to today's attendance
  const employeeList = allEmployees.length > 0
    ? allEmployees
    : Array.from(
        new Map(attendance.map((r) => [r.id, { id: r.id, name: r.name }])).values()
      ).sort((a, b) => a.name.localeCompare(b.name));

  const filteredEmpList = employeeList.filter((e) =>
    e.name.toLowerCase().includes(empSearch.toLowerCase()) ||
    e.id.toLowerCase().includes(empSearch.toLowerCase())
  );

  const todayIst = useMemo(
    () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    []
  );

  const shiftCalMonth = (delta) => {
    const [yStr, mStr] = calMonth.split("-");
    const d = new Date(Date.UTC(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + delta, 1));
    setCalSelectedDay(null);
    setCalMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  const employeeCalendar = useMemo(() => {
    const [yStr, mStr] = calMonth.split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

    const recordMap = new Map();
    for (const rec of calRecords) {
      const key = typeof (rec.date || rec.rawDate) === "string"
        ? (rec.date || rec.rawDate).slice(0, 10)
        : "";
      if (key) recordMap.set(key, rec);
    }

    const punchByDate = new Map();
    for (const p of calPunches) {
      const key =
        p.date ||
        (p.timestamp ? new Date(p.timestamp).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");
      if (!key) continue;
      if (!punchByDate.has(key)) punchByDate.set(key, []);
      punchByDate.get(key).push(p);
    }
    for (const [key, list] of punchByDate.entries()) {
      list.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      if (!recordMap.has(key)) {
        const firstIn = list.find((e) => e.action === "Punch In");
        const lastOut = [...list].reverse().find((e) => e.action === "Punch Out");
        if (firstIn || lastOut) {
          const late = firstIn ? isLateCheckIn(firstIn.timestamp) : false;
          let hoursDisplay = "—";
          if (firstIn && lastOut) {
            const sec = Math.max(0, Math.floor((new Date(lastOut.timestamp) - new Date(firstIn.timestamp)) / 1000));
            hoursDisplay = `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
          }
          recordMap.set(key, {
            date: key,
            status: firstIn ? (late ? "Late" : "Present") : "Present",
            checkIn: firstIn ? fmtTime(firstIn.timestamp) : "—",
            checkOut: lastOut ? fmtTime(lastOut.timestamp) : "—",
            hours: hoursDisplay,
            _raw: { checkIn: firstIn?.timestamp || null, checkOut: lastOut?.timestamp || null },
          });
        }
      } else {
        const rec = recordMap.get(key);
        const firstIn = list.find((e) => e.action === "Punch In");
        const lastOut = [...list].reverse().find((e) => e.action === "Punch Out");
        if (rec.checkIn === "—" && firstIn) rec.checkIn = fmtTime(firstIn.timestamp);
        if (rec.checkOut === "—" && lastOut) rec.checkOut = fmtTime(lastOut.timestamp);
      }
    }

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }

    let presentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let sundayCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const weekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      const isSunday = weekday === 0;
      const isToday = dateStr === todayIst;
      const isFuture = dateStr > todayIst;
      const record = recordMap.get(dateStr) || null;
      const dayPunches = punchByDate.get(dateStr) || [];
      const raw = record?._raw || {};
      const status = record?.status || null;
      const hasPunch = Boolean(raw.checkIn || raw.checkOut || dayPunches.length > 0);
      const isNoPunchPast =
        !isFuture &&
        !isToday &&
        (!record || (!hasPunch && !(raw.statusOverridden && status === "Absent")));

      if (isSunday) sundayCount++;
      else if (status === "Present") presentCount++;
      else if (status === "Late") lateCount++;
      else if (status === "On Leave" || isNoPunchPast) leaveCount++;

      cells.push({
        empty: false,
        key: dateStr,
        day: d,
        dateStr,
        isSunday,
        isToday,
        isFuture,
        isNoPunchPast,
        record,
        dayPunches,
      });
    }

    return {
      monthLabel,
      cells,
      summary: { presentCount, lateCount, leaveCount, sundayCount },
    };
  }, [calMonth, calRecords, calPunches, todayIst]);

  const calDailyRows = useMemo(
    () => buildDailyPunchReportRows(calPunches, { includeEmployee: false }),
    [calPunches]
  );

  const activeCalEmployee = employeeList.find((e) => e.id === calEmployeeId) || null;

  return (
    <>
      <style>{`
        @keyframes slideIn { from { opacity:0; transform:translateY(-12px); } to { opacity:1; transform:translateY(0); } }
        @keyframes flashBg { 0%,100%{ background:transparent } 20%{ background:rgba(71,74,207,.12) } }
        @keyframes flashRow{ 0%,100%{ background:transparent } 20%{ background:rgba(16,185,129,.08) } }
        .row-new { animation: slideIn .3s ease; }
        .row-flash { animation: flashBg 3s ease forwards; }
        .feed-box { max-height:460px; overflow-y:auto; }
        .feed-box::-webkit-scrollbar { width:4px; }
        .feed-box::-webkit-scrollbar-thumb { background:#3f3f46; border-radius:999px; }
      `}</style>

      <div className="flex min-h-screen bg-white">
        <AdminSidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* HEADER */}
          <div className="relative overflow-hidden bg-black border-b border-zinc-800 px-3.5 sm:px-6 py-3.5 sm:py-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
                <button
                  className="text-white md:hidden p-2 rounded-xl bg-white/10 active:scale-95 transition-all shrink-0"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Open menu"
                >
                  <Menu size={20} />
                </button>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl font-black text-white truncate">Attendance</h1>
                  <p className="text-[11px] sm:text-xs text-white/50 truncate">Live employee punch records</p>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <div className="hidden items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white/70 backdrop-blur-md sm:flex">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
                  </span>
                  <Clock size={13} className="text-emerald-400" />
                  <span className="font-mono font-bold text-white tracking-wide">
                    {now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })}
                  </span>
                </div>
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-bold text-white">{user?.name}</p>
                  <p className="text-xs text-white/50">Administrator</p>
                </div>
                <Link to="/profile" title="View Profile" className="shrink-0">
                  {getAvatarUrl(user?.avatarUrl) ? (
                    <img
                      src={getAvatarUrl(user.avatarUrl)}
                      alt={user?.name || "Admin"}
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                      className="h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover border border-white/20 shadow-lg"
                    />
                  ) : null}
                  {!getAvatarUrl(user?.avatarUrl) && (
                    <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-white text-xs sm:text-sm font-bold text-[#111827] shadow-lg">
                      {user?.name?.[0] || "A"}
                    </div>
                  )}
                </Link>
                <button onClick={() => reload(false)} className="rounded-xl border border-white/10 bg-white/10 p-2 sm:p-3 text-white transition-all hover:bg-white/20 active:scale-95">
                  <RefreshCw size={16} className={refreshing || loading ? "animate-spin" : ""} />
                </button>
              </div>
            </div>
          </div>

          {/* CONTENT */}
          <div className="mx-auto w-full max-w-7xl space-y-5 sm:space-y-6 p-3.5 sm:p-5 md:p-7">

            {/* ATTENDANCE TABLE */}
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
              <div className="flex flex-col gap-3.5 sm:gap-4 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-lg sm:text-2xl font-black text-gray-900">Attendance Report</h2>
                  <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-gray-500">Updated live — auto-refreshes every 20 seconds</p>
                </div>
                <div className="flex flex-col gap-2.5 sm:gap-3 w-full lg:w-auto sm:flex-row sm:items-center">
                  <div className="relative w-full lg:w-72">
                    <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search employee..."
                      className="w-full rounded-2xl border border-gray-200 bg-slate-100 py-2.5 sm:py-3 pl-11 pr-4 text-sm text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white placeholder-gray-400" />
                  </div>
                  <button
                    onClick={handleExportCSV}
                    disabled={exporting || filtered.length === 0}
                    className="flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#111827] to-[#374151] px-5 sm:px-6 py-2.5 sm:py-3 text-sm font-bold text-white shadow-lg transition-all hover:scale-[1.02] hover:shadow-2xl disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Download size={16} />
                    {exporting ? "Exporting..." : "Export CSV"}
                  </button>
                </div>
              </div>

              {attendance.length === 0 ? (
                <div className="py-20 text-center">
                  <p className="text-sm text-gray-400">No attendance data yet. Employees need to punch in from their dashboard.</p>
                </div>
              ) : (
                <>
                  {/* MOBILE CARDS (Visible on mobile screens) */}
                  <div className="divide-y divide-gray-100 block md:hidden">
                    {filtered.map((r, i) => (
                      <div key={r.id ?? i} className="p-4 space-y-3 bg-white">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            {getAvatarUrl(r.avatar || r.avatarUrl) ? (
                              <img
                                src={getAvatarUrl(r.avatar || r.avatarUrl)}
                                alt={r.name}
                                className="h-10 w-10 rounded-full object-cover border border-gray-200 shrink-0"
                                onError={(e) => { e.currentTarget.style.display = "none"; }}
                              />
                            ) : (
                              <div className="h-10 w-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
                                {r.name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "E"}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">{r.name}</p>
                              <p className="text-xs text-gray-500 truncate">{r.department || "Staff"}</p>
                            </div>
                          </div>
                          <span className="rounded-xl bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700 border border-indigo-200">
                            {r.id}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                          <div>
                            <span className="text-[10px] text-gray-400 font-bold block uppercase">In</span>
                            <span className="font-semibold text-gray-800 font-mono">{r.checkIn}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 font-bold block uppercase">Out</span>
                            <span className="font-semibold text-gray-800 font-mono">{r.checkOut}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 font-bold block uppercase">Hours</span>
                            {(() => {
                              const info = getCompletedHours(r, now);
                              return (
                                <span className="font-bold text-indigo-600 flex items-center justify-center gap-1">
                                  {info.display}
                                  {info.isActive && (
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                  )}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs text-gray-400 font-medium">Status</span>
                          {(() => {
                            const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                            const statusCls = isSundayLeave
                              ? "bg-red-100 text-red-700 border border-red-200"
                              : (STATUS_STYLE[r.status] || STATUS_STYLE.Absent);
                            return r._raw?._id ? (
                              <select
                                value={r.status}
                                onChange={(e) => handleStatusChange(r._raw._id, e.target.value)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-bold outline-none cursor-pointer ${statusCls}`}
                              >
                                <option value="Present" className="bg-white text-gray-800">Present</option>
                                <option value="Late" className="bg-white text-gray-800">Late</option>
                                <option value="On Break" className="bg-white text-gray-800">On Break</option>
                                <option value="On Leave" className="bg-white text-gray-800">{isSundayLeave ? "Sunday Leave" : "On Leave"}</option>
                                <option value="Absent" className="bg-white text-gray-800">Absent</option>
                              </select>
                            ) : (
                              <span className={`rounded-xl px-3 py-1 text-xs font-bold ${statusCls}`}>{isSundayLeave ? "Sunday Leave" : r.status}</span>
                            );
                          })()}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* DESKTOP TABLE (Hidden on mobile) */}
                  <div className="overflow-x-auto hidden md:block">
                    <table className="min-w-[820px] w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-slate-50">
                          {["Employee ID", "Name", "Department", "Check In", "Check Out", "Hours", "Status"].map((h) => (
                            <th key={h} className="px-5 py-4 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((r, i) => (
                          <tr key={r.id ?? i} className="border-b border-gray-50 transition-all hover:bg-slate-50">
                            <td className="px-5 py-4"><span className="rounded-xl bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700 border border-indigo-200">{r.id}</span></td>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                {getAvatarUrl(r.avatar || r.avatarUrl) ? (
                                  <img
                                    src={getAvatarUrl(r.avatar || r.avatarUrl)}
                                    alt={r.name}
                                    className="h-9 w-9 rounded-full object-cover border border-gray-200 shrink-0"
                                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shadow-sm">
                                    {r.name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "E"}
                                  </div>
                                )}
                                <span className="font-semibold text-gray-800">{r.name}</span>
                              </div>
                            </td>
                            <td className="px-5 py-4 text-gray-500">{r.department}</td>
                            <td className="px-5 py-4 font-semibold text-gray-700">{r.checkIn}</td>
                            <td className="px-5 py-4 font-semibold text-gray-700">{r.checkOut}</td>
                            <td className="px-5 py-4">
                              {(() => {
                                const info = getCompletedHours(r, now);
                                return (
                                  <div className="relative group inline-block">
                                    <span
                                      title={`${info.fullText} | In: ${r.checkIn} | Out: ${r.checkOut !== "—" ? r.checkOut : (info.isActive ? "Working" : "—")}`}
                                      className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-gray-700 border border-gray-200 cursor-pointer inline-flex items-center gap-1.5 transition-all group-hover:bg-indigo-50 group-hover:text-indigo-700 group-hover:border-indigo-200 shadow-sm"
                                    >
                                      {info.display}
                                      {info.isActive && (
                                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                      )}
                                    </span>

                                    {/* Tooltip Card on Hover */}
                                    <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 z-50 hidden group-hover:flex flex-col w-52 p-3 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 text-xs">
                                      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-800">
                                        <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Hours Completed</span>
                                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${info.isActive ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-slate-800 text-slate-300"}`}>
                                          {info.statusLabel}
                                        </span>
                                      </div>
                                      <div className="text-sm font-extrabold text-white mb-2 flex items-center gap-1.5">
                                        <Clock size={13} className="text-indigo-400 shrink-0" />
                                        <span>{info.fullText}</span>
                                      </div>
                                      <div className="space-y-1 text-[11px] text-slate-300 font-mono">
                                        <div className="flex justify-between">
                                          <span className="text-slate-400 font-sans">Check In:</span>
                                          <span className="font-semibold text-white">{r.checkIn || "—"}</span>
                                        </div>
                                        <div className="flex justify-between">
                                          <span className="text-slate-400 font-sans">Check Out:</span>
                                          <span className="font-semibold text-white">{r.checkOut !== "—" ? r.checkOut : (info.isActive ? "Working (Live)" : "—")}</span>
                                        </div>
                                        {info.breakText && (
                                          <div className="flex justify-between">
                                            <span className="text-slate-400 font-sans">Break:</span>
                                            <span className="font-semibold text-amber-300">{info.breakText}</span>
                                          </div>
                                        )}
                                      </div>
                                      {/* Arrow */}
                                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                                    </div>
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="px-5 py-4">
                              {(() => {
                                const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                                const statusCls = isSundayLeave
                                  ? "bg-red-100 text-red-700 border border-red-200"
                                  : (STATUS_STYLE[r.status] || STATUS_STYLE.Absent);
                                return r._raw?._id ? (
                                  <select
                                    value={r.status}
                                    onChange={(e) => handleStatusChange(r._raw._id, e.target.value)}
                                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold outline-none cursor-pointer transition-all ${statusCls}`}
                                  >
                                    <option value="Present" className="bg-white text-gray-800">Present</option>
                                    <option value="Late" className="bg-white text-gray-800">Late</option>
                                    <option value="On Break" className="bg-white text-gray-800">On Break</option>
                                    <option value="On Leave" className="bg-white text-gray-800">{isSundayLeave ? "Sunday Leave" : "On Leave"}</option>
                                    <option value="Absent" className="bg-white text-gray-800">Absent</option>
                                  </select>
                                ) : (
                                  <span className={`rounded-xl px-3 py-1 text-xs font-bold ${statusCls}`}>{isSundayLeave ? "Sunday Leave" : r.status}</span>
                                );
                              })()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* LIVE FEED */}
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-4 sm:px-6 sm:py-5">
                <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                  <div className="relative shrink-0">
                    <Radio size={20} className="text-indigo-700" />
                    <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 animate-pulse" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-2xl font-black text-gray-900">Live Punch Log</h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-gray-500">Real-time employee punch activity</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {newCount > 0 && (
                    <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">+{newCount} new</span>
                  )}
                  <span className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-100 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold text-emerald-700">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Live
                  </span>
                </div>
              </div>

              <div ref={feedRef} className="feed-box divide-y divide-gray-100">
                {liveFeed.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <Radio size={42} className="mb-4 text-gray-300" />
                    <p className="font-semibold text-gray-500">No activity yet</p>
                    <p className="mt-1 text-xs text-gray-400">Employees punch in from the dashboard</p>
                  </div>
                ) : liveFeed.map((item, i) => {
                 const meta = ACTION_STYLE[item.action] || ACTION_STYLE["Punch In"];
                  const isNew  = flashIds.has(item._id);
                  return (
                    <div key={item._id ?? i} className={`flex items-center gap-3 sm:gap-4 px-4 sm:px-6 py-3.5 sm:py-4 transition-all hover:bg-slate-50 ${isNew ? "row-new row-flash" : ""}`}>
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot} ${isNew ? "animate-pulse" : ""}`} />
                      <span className={`rounded-full px-2.5 py-1 text-[11px] sm:text-xs font-bold shrink-0 ${meta.pill}`}>{meta.label}</span>
                      
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-bold text-gray-900 truncate">{item.employeeName || "Employee"}</span>
                        <span className="text-[10px] sm:text-xs text-indigo-600 font-semibold">{item.employeeId || "—"}</span>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-xs sm:text-sm font-bold text-gray-900 font-mono">{fmtTime(item.timestamp)}</p>
                        <p className="text-[10px] text-gray-400">{fmtDate(item.timestamp)}</p>
                      </div>
                      <span className="hidden rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-gray-500 border border-gray-200 lg:inline shrink-0">{item.status}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* PUNCH LOG EXPORT */}
            <div className="relative rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
              <div className="border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 rounded-t-2xl sm:rounded-t-[32px]">
                <h2 className="text-lg sm:text-2xl font-black text-gray-900">Export Punch Log</h2>
                <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-gray-500">Download all employee punch events as CSV</p>
              </div>
              <div className="flex flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 sm:flex-row sm:items-end sm:flex-wrap">
                <div className="flex flex-col gap-1.5 w-full sm:w-auto shrink-0">
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Export Range</label>
                  <div className="grid grid-cols-3 sm:inline-flex h-11 items-center gap-1 rounded-2xl border border-gray-200 bg-slate-100 p-1">
                    {[
                      { key: "range", label: "Date Range" },
                      { key: "month", label: "Month" },
                      { key: "all",   label: "All-Time" },
                    ].map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => { setExportMode(key); setSelectedEmployee(null); setEmpSearch(""); }}
                        className={`h-9 rounded-xl px-2.5 sm:px-3.5 text-xs font-bold transition-all flex items-center justify-center cursor-pointer whitespace-nowrap ${
                          exportMode === key
                            ? "bg-gray-900 text-white shadow-sm font-black"
                            : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {exportMode === "month" && (
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Select Month</label>
                    <div className="relative">
                      <input
                        type="month"
                        value={exportMonth}
                        onChange={(e) => setExportMonth(e.target.value)}
                        className="h-11 w-full sm:w-48 rounded-2xl border border-gray-200 bg-slate-50 py-2.5 pl-4 pr-10 text-sm font-semibold text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white cursor-pointer"
                      />
                      <Calendar size={15} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    </div>
                  </div>
                )}

                {exportMode === "range" && (
                  <>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Start Date</label>
                      <div className="relative">
                        <input
                          type="date"
                          value={punchExportDate}
                          max={punchExportEndDate}
                          onChange={(e) => setPunchExportDate(e.target.value)}
                          className="h-11 w-full sm:w-40 rounded-2xl border border-gray-200 bg-slate-50 py-2.5 pl-4 pr-10 text-sm font-semibold text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white cursor-pointer"
                        />
                        <Calendar size={15} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0">
                      <label className="text-xs font-bold uppercase tracking-widest text-gray-400">End Date</label>
                      <div className="relative">
                        <input
                          type="date"
                          value={punchExportEndDate}
                          min={punchExportDate}
                          onChange={(e) => setPunchExportEndDate(e.target.value)}
                          className="h-11 w-full sm:w-40 rounded-2xl border border-gray-200 bg-slate-50 py-2.5 pl-4 pr-10 text-sm font-semibold text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white cursor-pointer"
                        />
                        <Calendar size={15} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      </div>
                    </div>
                  </>
                )}
                
                {/* EMPLOYEE FILTER — autocomplete */}
                <div className="flex flex-col gap-1.5 w-full sm:flex-1 sm:min-w-[220px] relative" ref={empDropRef}>
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-400 flex items-center justify-between">
                    <span>Employee Filter</span>
                    {selectedEmployee && (
                      <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
                        ID: {selectedEmployee.id}
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <User size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                    <input
                      type="text"
                      value={selectedEmployee ? selectedEmployee.name : empSearch}
                      onChange={(e) => {
                        setSelectedEmployee(null);
                        setEmpSearch(e.target.value);
                        setEmpDropOpen(true);
                      }}
                      onFocus={() => setEmpDropOpen(true)}
                      onClick={() => setEmpDropOpen(true)}
                      placeholder="All Employees (Entire Team)"
                      className="h-11 w-full rounded-2xl border border-gray-200 bg-slate-50 py-2.5 pl-10 pr-16 text-sm font-semibold text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white placeholder-gray-400 cursor-pointer"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 z-10">
                      {(selectedEmployee || empSearch) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEmployee(null);
                            setEmpSearch("");
                            setEmpDropOpen(false);
                          }}
                          className="rounded-full p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-all cursor-pointer"
                          title="Clear employee filter"
                        >
                          <X size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEmpDropOpen((prev) => !prev)}
                        className="text-gray-400 hover:text-gray-700 p-0.5 cursor-pointer"
                        title="Toggle employee list"
                      >
                        <ChevronDown size={15} className={`transition-transform duration-200 ${empDropOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>

                    {/* Suggestion list — Drop-Up (opens upwards so it is always fully visible) */}
                    {empDropOpen && (
                      <div className="absolute left-0 bottom-full mb-2 w-full sm:min-w-[280px] rounded-2xl border border-gray-200 bg-white shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150">
                        <div className="p-2.5 border-b border-gray-100 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          <span>Select Staff Member</span>
                          <span className="text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200 text-[10px]">{filteredEmpList.length} employees</span>
                        </div>
                        <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                          {/* "All Employees" option always first */}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => { setSelectedEmployee(null); setEmpSearch(""); setEmpDropOpen(false); }}
                            className={`flex w-full items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${!selectedEmployee && !empSearch ? "font-bold text-white bg-gray-900 shadow-sm" : "text-gray-700 hover:bg-slate-100"}`}
                          >
                            <span className="flex items-center gap-2">
                              <User size={13} className={!selectedEmployee && !empSearch ? "text-white" : "text-gray-400"} />
                              All Employees (Entire Team)
                            </span>
                            {!selectedEmployee && !empSearch && (
                              <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-bold">Selected</span>
                            )}
                          </button>

                          {filteredEmpList.length === 0 ? (
                            <div className="py-6 text-center text-xs text-gray-400">
                              <p className="font-semibold text-gray-500">No employees found</p>
                              <p className="text-[11px] mt-0.5">Try searching with another name or ID</p>
                            </div>
                          ) : filteredEmpList.map((e) => {
                            const isSelected = selectedEmployee?.id === e.id;
                            return (
                              <button
                                key={e.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { setSelectedEmployee(e); setEmpSearch(""); setEmpDropOpen(false); }}
                                className={`flex w-full items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${isSelected ? "font-bold text-indigo-900 bg-indigo-50 border border-indigo-200" : "text-gray-700 hover:bg-slate-50"}`}
                              >
                                <span className="flex items-center gap-2.5 truncate">
                                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-mono font-bold text-gray-600 border border-gray-200 shrink-0">{e.id}</span>
                                  <span className="truncate">{e.name}</span>
                                </span>
                                {isSelected && (
                                  <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded-full">Active</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExportPunchLog}
                  disabled={exportingPunch}
                  className="h-11 w-full sm:w-auto flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#111827] to-[#374151] px-7 text-sm font-bold text-white shadow-lg transition-all hover:scale-[1.02] hover:shadow-2xl active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Download size={16} />
                  {exportingPunch
                    ? "Downloading..."
                    : exportMode === "all"
                      ? `Download All-Time${selectedEmployee ? ` · ${selectedEmployee.name}` : ""}`
                      : exportMode === "month"
                        ? `Download ${exportMonth}${selectedEmployee ? ` · ${selectedEmployee.name}` : ""}`
                        : `Download CSV${selectedEmployee ? ` · ${selectedEmployee.name}` : ""}`}
                </button>
                <p className="text-xs text-gray-400 sm:ml-auto sm:text-right shrink-0">
                  Includes: Punch In, Punch Out,<br className="hidden sm:block" /> Break Start &amp; Break End events
                </p>
              </div>
            </div>

            {/* EMPLOYEE ATTENDANCE CALENDAR SECTION */}
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-gray-900 shrink-0">
                    <Calendar size={18} />
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-2xl font-black text-gray-900">Employee Attendance Calendar</h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-gray-500">
                      {activeCalEmployee
                        ? `${activeCalEmployee.name} (ID: ${activeCalEmployee.id}) · ${employeeCalendar.monthLabel}`
                        : "Select an employee to view their monthly attendance calendar"}
                    </p>
                  </div>
                </div>

                {/* Employee Selector + Month Switcher */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                  <div className="relative min-w-[220px]">
                    <User size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <select
                      value={calEmployeeId}
                      onChange={(e) => {
                        setCalEmployeeId(e.target.value);
                        setCalSelectedDay(null);
                      }}
                      className="h-11 w-full appearance-none rounded-2xl border border-gray-200 bg-slate-50 pl-9 pr-9 text-xs sm:text-sm font-bold text-gray-800 outline-none transition-all focus:border-[#111827] focus:bg-white cursor-pointer"
                    >
                      {employeeList.length === 0 ? (
                        <option value="">No employees found</option>
                      ) : (
                        employeeList.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name} ({e.id})
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  </div>

                  <div className="flex items-center justify-between sm:justify-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => shiftCalMonth(-1)}
                      className="rounded-xl border border-gray-200 bg-slate-50 p-2.5 text-gray-700 hover:bg-gray-100 active:scale-95 transition-all"
                      aria-label="Previous month"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <input
                      type="month"
                      value={calMonth}
                      onChange={(e) => {
                        setCalSelectedDay(null);
                        setCalMonth(e.target.value);
                      }}
                      className="h-10 rounded-xl border border-gray-200 bg-slate-50 px-3 text-xs sm:text-sm font-bold text-gray-800 outline-none focus:border-[#111827] focus:bg-white cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => shiftCalMonth(1)}
                      className="rounded-xl border border-gray-200 bg-slate-50 p-2.5 text-gray-700 hover:bg-gray-100 active:scale-95 transition-all"
                      aria-label="Next month"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Legend & Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-slate-50/70 px-4 py-3 sm:px-6">
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-[11px] sm:text-xs font-semibold text-gray-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-md bg-emerald-500 border border-emerald-600" />
                    Present
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-md bg-red-500 border border-red-600" />
                    Sunday
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-md bg-amber-400 border border-amber-500" />
                    Late
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-md bg-blue-400 border border-blue-500" />
                    Leave
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-md bg-slate-200 border border-slate-300" />
                    Absent
                  </span>
                </div>

                {calEmployeeId && (
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-700 border border-emerald-200">
                      Present: {employeeCalendar.summary.presentCount}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-700 border border-amber-200">
                      Late: {employeeCalendar.summary.lateCount}
                    </span>
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-blue-700 border border-blue-200">
                      Leave: {employeeCalendar.summary.leaveCount}
                    </span>
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-red-700 border border-red-200">
                      Sundays: {employeeCalendar.summary.sundayCount}
                    </span>
                  </div>
                )}
              </div>

              {/* Calendar Grid (Downside) */}
              <div className="p-3.5 sm:p-6">
                {!calEmployeeId ? (
                  <div className="py-12 text-center text-sm text-gray-400">
                    Select an employee above to view their monthly attendance calendar.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 mb-2">
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, idx) => (
                        <div
                          key={day}
                          className={`text-center text-[10px] sm:text-xs font-bold uppercase tracking-wider py-1 ${
                            idx === 0 ? "text-red-600" : "text-gray-400"
                          }`}
                        >
                          {day}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                      {employeeCalendar.cells.map((cell) => {
                        if (cell.empty) {
                          return <div key={cell.key} className="h-12 sm:h-16 rounded-xl sm:rounded-2xl bg-slate-50/40" />;
                        }

                        const status = cell.record?.status || null;
                        let cellCls = "border-gray-100 bg-slate-50/70 text-gray-500 hover:bg-slate-100";
                        let label = "";

                        if (cell.isSunday) {
                          cellCls = "border-red-200 bg-red-100 text-red-700 hover:bg-red-200/70";
                          label = "Sunday";
                        } else if (status === "Present") {
                          cellCls = "border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70";
                          label = "Present";
                        } else if (status === "Late") {
                          cellCls = "border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-200/70";
                          label = "Late";
                        } else if (status === "On Break") {
                          cellCls = "border-yellow-200 bg-yellow-100 text-yellow-800 hover:bg-yellow-200/70";
                          label = "Break";
                        } else if (status === "On Leave" || cell.isNoPunchPast) {
                          cellCls = "border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-200/70";
                          label = "Leave";
                        } else if (status === "Absent") {
                          cellCls = "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/70";
                          label = "Absent";
                        } else if (cell.isFuture) {
                          cellCls = "border-gray-100 bg-white text-gray-300";
                        }

                        const isSelected = calSelectedDay?.dateStr === cell.dateStr;

                        return (
                          <button
                            key={cell.key}
                            type="button"
                            onClick={() => setCalSelectedDay(isSelected ? null : cell)}
                            title={`${cell.dateStr}${label ? ` · ${label}` : ""}${cell.record?.checkIn && cell.record.checkIn !== "—" ? ` · In: ${cell.record.checkIn}` : ""}${cell.record?.checkOut && cell.record.checkOut !== "—" ? ` · Out: ${cell.record.checkOut}` : ""}`}
                            className={`relative flex h-14 sm:h-20 flex-col items-center justify-center rounded-xl sm:rounded-2xl border p-1 transition-all cursor-pointer ${cellCls} ${
                              cell.isToday ? "ring-2 ring-gray-900 ring-offset-1" : ""
                            } ${isSelected ? "scale-[1.03] shadow-md ring-2 ring-indigo-500" : ""}`}
                          >
                            <span className="text-xs sm:text-sm font-black leading-none">{cell.day}</span>
                            {label && (
                              <span className="mt-1 hidden sm:inline-block text-[10px] font-bold leading-none truncate max-w-full px-1">
                                {label}
                              </span>
                            )}
                            {cell.record?.checkIn && cell.record.checkIn !== "—" && (
                              <span className="mt-0.5 hidden sm:inline-block text-[9px] font-mono font-semibold opacity-80 leading-none truncate max-w-full px-0.5">
                                {cell.record.checkIn}
                              </span>
                            )}
                            {label && (
                              <span
                                className={`mt-1 h-1.5 w-1.5 rounded-full sm:hidden ${
                                  cell.isSunday
                                    ? "bg-red-500"
                                    : label === "Present"
                                      ? "bg-emerald-600"
                                      : label === "Late"
                                        ? "bg-amber-500"
                                        : label === "Leave"
                                          ? "bg-blue-500"
                                          : "bg-slate-400"
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {calSelectedDay && (
                      <div className="mt-4 space-y-2.5 rounded-2xl border border-gray-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-bold text-gray-900">
                            <span>{fmtDate(calSelectedDay.dateStr)}</span>
                            {calSelectedDay.isSunday ? (
                              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 border border-red-200">
                                Sunday Leave
                              </span>
                            ) : calSelectedDay.record ? (
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold border ${STATUS_STYLE[calSelectedDay.record.status] || STATUS_STYLE.Absent}`}>
                                {calSelectedDay.record.status}
                              </span>
                            ) : calSelectedDay.isFuture ? (
                              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                                Upcoming
                              </span>
                            ) : calSelectedDay.isToday ? (
                              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                                No Punch Yet
                              </span>
                            ) : (
                              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700 border border-blue-200">
                                On Leave (No Punch In / Out)
                              </span>
                            )}
                          </div>
                          {calSelectedDay.record && (
                            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-gray-600">
                              <span>In: <strong className="font-mono text-gray-900">{calSelectedDay.record.checkIn}</strong></span>
                              <span>Out: <strong className="font-mono text-gray-900">{calSelectedDay.record.checkOut}</strong></span>
                              <span>Hours: <strong className="text-indigo-600">{calSelectedDay.record.hours || "--"}</strong></span>
                            </div>
                          )}
                        </div>
                        {calSelectedDay.dayPunches?.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-2">
                            {calSelectedDay.dayPunches.map((p, idx) => {
                              const meta = ACTION_STYLE[p.action] || ACTION_STYLE["Punch In"];
                              return (
                                <span
                                  key={p._id || idx}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${meta.pill}`}
                                >
                                  <span>{p.action}:</span>
                                  <span className="font-mono">{fmtTime(p.timestamp)}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Selected Employee Monthly Punches Summary (Downside) */}
                    <div className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-slate-50 px-4 py-3">
                        <h3 className="text-xs sm:text-sm font-black text-gray-900">
                          {activeCalEmployee ? `${activeCalEmployee.name}'s Punches` : "Employee Punches"} · {employeeCalendar.monthLabel}
                        </h3>
                        <span className="text-[11px] font-bold text-gray-500">
                          {calDailyRows.length} punched {calDailyRows.length === 1 ? "day" : "days"}
                        </span>
                      </div>
                      {calDailyRows.length === 0 ? (
                        <div className="py-8 text-center text-xs text-gray-400">
                          No punches recorded for this employee in {employeeCalendar.monthLabel}.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-gray-100 bg-slate-50/60">
                                {["Date", "Punch In", "Punch Out", "Break", "Work Hours", "Status"].map((h) => (
                                  <th key={h} className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-400">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {calDailyRows.map((row, idx) => (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="px-4 py-2.5 font-semibold text-gray-900 whitespace-nowrap">{row[0]}</td>
                                  <td className="px-4 py-2.5 font-mono text-gray-700 whitespace-nowrap">{row[1]}</td>
                                  <td className="px-4 py-2.5 font-mono text-gray-700 whitespace-nowrap">{row[2]}</td>
                                  <td className="px-4 py-2.5 font-mono text-gray-500 whitespace-nowrap">{row[3]}</td>
                                  <td className="px-4 py-2.5 font-bold text-indigo-600 whitespace-nowrap">{row[4]}</td>
                                  <td className="px-4 py-2.5 whitespace-nowrap">
                                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      row[5].includes("Sunday")   ? "bg-red-100 text-red-700"         :
                                      row[5].includes("Late")     ? "bg-amber-100 text-amber-700"     :
                                      row[5].includes("Break")    ? "bg-yellow-100 text-yellow-700"   :
                                      row[5].includes("Leave")    ? "bg-blue-100 text-blue-700"       :
                                      row[5].includes("Absent")   ? "bg-slate-100 text-slate-600"     :
                                      "bg-emerald-100 text-emerald-700"
                                    }`}>
                                      {row[5]}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
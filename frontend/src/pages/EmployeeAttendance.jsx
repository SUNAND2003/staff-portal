import { useState, useEffect, useMemo } from "react";
import DashboardLayout from "../layouts/DashboardLayout";
import useAuthStore from "../store/authStore";
import { attendanceAPI, punchAPI } from "../services/api";
import { isLateCheckIn } from "../utils/adminData";
import { downloadCsv, isSundayDate } from "../utils/helpers";
import { Search, Download, Calendar, Clock, ChevronLeft, ChevronRight } from "lucide-react";

const fmtTime = (iso) => iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "--";
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "--";

const STATUS_STYLE = {
  Present:    "bg-emerald-100 text-emerald-700",
  Late:       "bg-amber-100 text-amber-700",
  "On Break": "bg-yellow-100 text-yellow-700",
  "On Leave": "bg-blue-100 text-blue-700",
  Absent:     "bg-slate-100 text-gray-500",
};

const ACTION_STYLE = {
  "Punch In":    "bg-emerald-100 text-emerald-700 border border-emerald-200",
  "Break Start": "bg-amber-100 text-amber-700 border border-amber-200",
  "Break End":   "bg-blue-100 text-blue-700 border border-blue-200",
  "Punch Out":   "bg-red-100 text-red-700 border border-red-200",
};

const localTodayStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export default function EmployeeAttendance() {
  const { user } = useAuthStore();
  const [attendance, setAttendance] = useState([]);
  const [punchHistory, setPunchHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [punchLoading, setPunchLoading] = useState(false);
  const [filterMonth, setFilterMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportingPunch, setExportingPunch] = useState(false);
  const [exportingAllPunch, setExportingAllPunch] = useState(false);
  const [activeTab, setActiveTab] = useState("summary"); // "summary" | "punch"
  const [selectedDay, setSelectedDay] = useState(null);

  const todayIst = useMemo(
    () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    []
  );

  const calendarData = useMemo(() => {
    const [yStr, mStr] = filterMonth.split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

    const recordMap = new Map();
    for (const rec of attendance) {
      const key = typeof rec.date === "string" ? rec.date.slice(0, 10) : "";
      if (key) recordMap.set(key, rec);
    }

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const weekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      const isSunday = weekday === 0;
      const record = recordMap.get(dateStr) || null;
      const isFuture = dateStr > todayIst;
      cells.push({
        empty: false,
        key: dateStr,
        day: d,
        dateStr,
        isSunday,
        isToday: dateStr === todayIst,
        isFuture,
        record,
      });
    }
    return { year, month, monthLabel, cells };
  }, [filterMonth, attendance, todayIst]);

  const shiftMonth = (delta) => {
    const [yStr, mStr] = filterMonth.split("-");
    const d = new Date(Date.UTC(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + delta, 1));
    const next = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    setSelectedDay(null);
    setFilterMonth(next);
  };

  useEffect(() => { loadAttendance(); }, [filterMonth]);
 // Replace the punch useEffect:
useEffect(() => {
  if (activeTab === "punch") loadPunchHistory();
}, [activeTab, filterMonth]); // this is already correct, but ensure loadPunchHistory is stable

useEffect(() => {
  const handleSync = () => {
    loadAttendance();
    if (activeTab === "punch") loadPunchHistory();
  };
  window.addEventListener("punch", handleSync);
  window.addEventListener("attendanceUpdate", handleSync);
  return () => {
    window.removeEventListener("punch", handleSync);
    window.removeEventListener("attendanceUpdate", handleSync);
  };
}, [filterMonth, activeTab]);

  const loadAttendance = async () => {
    try {
      setLoading(true);
      const [year, month] = filterMonth.split("-");
      const data = await attendanceAPI.getMyAttendance({ year, month });
      const records = data?.records || data?.attendance || (Array.isArray(data) ? data : []);
      
      const mapped = records.map(r => {
        let displayStatus = "Absent";
        let late = false;
        if (r.status === "on_leave") {
          displayStatus = "On Leave";
        } else if (r.status === "absent") {
          const recDate = typeof r.date === "string" ? r.date.slice(0, 10) : "";
          const noPunchPast = !r.checkIn && !r.checkOut && !r.statusOverridden && recDate && recDate < todayIst;
          displayStatus = noPunchPast ? "On Leave" : "Absent";
        } else if (r.status === "on_break") {
          late = (typeof r.lateCutoffMinutes === "number" || r.statusOverridden)
            ? Boolean(r.isLate)
            : (r.checkIn ? isLateCheckIn(r.checkIn) : Boolean(r.isLate));
          displayStatus = "On Break";
        } else if (r.status === "working" || r.status === "checked_out") {
          late = (typeof r.lateCutoffMinutes === "number" || r.statusOverridden)
            ? Boolean(r.isLate)
            : (r.checkIn ? isLateCheckIn(r.checkIn) : Boolean(r.isLate));
          displayStatus = late ? "Late" : "Present";
        }
        return {
          ...r,
          isLate: late,
          status: displayStatus
        };
      });

      setAttendance(mapped);
    } catch (err) {
      console.error("Error loading attendance:", err);
      setAttendance([]);
    } finally {
      setLoading(false);
    }
  };

const loadPunchHistory = async () => {
  try {
    setPunchLoading(true);
    const [year, month] = filterMonth.split("-");
    const data = await punchAPI.getMyPunches({ year, month });
    // handle multiple possible response shapes
    const punches = data?.punches || data?.data || (Array.isArray(data) ? data : []);
    setPunchHistory(punches);
  } catch (err) {
    console.error("Error loading punch history:", err);
    setPunchHistory([]);
  } finally {
    setPunchLoading(false);
  }
};
  // Stats
  const stats = {
    total:   attendance.length,
    present: attendance.filter((r) => r.status === "Present").length,
    absent:  attendance.filter((r) => r.status === "Absent").length,
    late:    attendance.filter((r) => r.status === "Late").length,
    onLeave: attendance.filter((r) => r.status === "On Leave").length,
  };

  const filtered = attendance.filter((r) => {
    const q = search.toLowerCase();
    return fmtDate(r.date).toLowerCase().includes(q) || r.status.toLowerCase().includes(q);
  });

  // Export attendance summary CSV
  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const headers = ["Date", "Punch In", "Punch Out", "Hours Worked", "Status", "Notes"];
      const rows = filtered.map((r) => [
        fmtDate(r.date),
        fmtTime(r.checkIn),
        fmtTime(r.checkOut),
        r.totalHours ? `${r.totalHours}h` : "--",
        r.status === "On Leave" && isSundayDate(r.date) ? "Sunday Leave" : r.status,
        r.notes || "",
      ]);
      downloadCsv(
        [
          ["Employee", user?.name || ""],
          ["Employee ID", user?.employeeId || ""],
          ["Month", filterMonth],
          ["Exported", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
          [],
          headers,
          ...rows,
        ],
        `attendance-summary-${filterMonth}.csv`
      );
    } catch (err) {
      console.error("Export error:", err);
    } finally {
      setExporting(false);
    }
  };

  // Export full punch history CSV for current month
  const handleExportPunchHistory = async () => {
    setExportingPunch(true);
    try {
      const [year, month] = filterMonth.split("-");
      const data = await punchAPI.getMyPunches({ year, month });
      const punches = data?.punches || [];

      // Pair each Punch In with its next Punch Out per session
      const sortedP = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      const getPunchOut = (p, list) => {
        const idx = list.indexOf(p);
        for (let i = idx + 1; i < list.length; i++) {
          if (list[i].action === "Punch Out") return fmtTime(list[i].timestamp);
        }
        return "--";
      };

      const headers = ["Date", "Punch In Time", "Punch Out Time", "Action", "Status"];
      downloadCsv(
        [
          ["Employee", user?.name || "", "Employee ID", user?.employeeId || ""],
          ["Month", filterMonth],
          ["Exported", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
          [],
          headers,
          ...sortedP.map((p) => [
            fmtDate(p.timestamp),
            p.action === "Punch Out" ? "--" : fmtTime(p.timestamp),
            p.action === "Punch In" ? getPunchOut(p, sortedP) : (p.action === "Punch Out" ? fmtTime(p.timestamp) : "--"),
            p.action,
            p.status || "--",
          ]),
        ],
        `punch-history-${filterMonth}.csv`
      );
    } catch (err) {
      console.error("Punch export error:", err);
    } finally {
      setExportingPunch(false);
    }
  };

  // Export all-time punch history CSV
  const handleExportAllPunches = async () => {
    setExportingAllPunch(true);
    try {
      const data = await punchAPI.getMyPunches(); // No filter = all-time
      const punches = data?.punches || [];

      // Pair each Punch In with its next Punch Out per session
      const sortedAll = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      const getPunchOutAll = (p, list) => {
        const idx = list.indexOf(p);
        for (let i = idx + 1; i < list.length; i++) {
          if (list[i].action === "Punch Out") return fmtTime(list[i].timestamp);
        }
        return "--";
      };

      const headers = ["Date", "Punch In Time", "Punch Out Time", "Action", "Status"];
      downloadCsv(
        [
          ["Employee", user?.name || "", "Employee ID", user?.employeeId || ""],
          ["Export Date", new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })],
          ["Exported", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
          ["Total Records", punches.length],
          [],
          headers,
          ...sortedAll.map((p) => [
            fmtDate(p.timestamp),
            p.action === "Punch Out" ? "--" : fmtTime(p.timestamp),
            p.action === "Punch In" ? getPunchOutAll(p, sortedAll) : (p.action === "Punch Out" ? fmtTime(p.timestamp) : "--"),
            p.action,
            p.status || "--",
          ]),
        ],
        `all-time-punch-history.csv`
      );
    } catch (err) {
      console.error("All punch export error:", err);
    } finally {
      setExportingAllPunch(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="w-full max-w-6xl mx-auto space-y-6">

        {/* HEADER */}
        <div className="rounded-2xl sm:rounded-[34px] bg-gradient-to-r from-[#111827] via-[#1f2937] to-[#374151] p-5 sm:p-7 md:p-8 text-white shadow-2xl">
          <div className="flex flex-col gap-4 sm:gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black md:text-4xl">My Attendance</h1>
              <p className="mt-1 sm:mt-2 text-xs sm:text-sm text-white/80">View your monthly punch in/out records</p>
            </div>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 sm:gap-3">
              <div className="relative w-full sm:w-auto">
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="w-full sm:w-auto appearance-none rounded-xl sm:rounded-2xl border border-white/10 bg-white/10 py-2.5 sm:py-3 pl-4 pr-10 text-xs sm:text-sm font-semibold text-white backdrop-blur-md outline-none [&::-webkit-calendar-picker-indicator]:filter [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-70"
                />
                <Calendar size={14} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white/70" />
              </div>
              {/* Download Attendance Summary */}
              <button
                onClick={handleExportCSV}
                disabled={exporting || filtered.length === 0}
                className="flex items-center justify-center gap-2 rounded-xl sm:rounded-2xl bg-white px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-gray-900 shadow-lg transition-all hover:scale-[1.02] hover:shadow-2xl disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Download size={14} />
                <span>{exporting ? "Exporting..." : "Attendance CSV"}</span>
              </button>
              {/* Download Full Punch History */}
              <button
                onClick={handleExportPunchHistory}
                disabled={exportingPunch || attendance.length === 0}
                className="flex items-center justify-center gap-2 rounded-xl sm:rounded-2xl border border-white/20 bg-white/10 px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white backdrop-blur-md transition-all hover:bg-white/20 hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Clock size={14} />
                <span>{exportingPunch ? "Exporting..." : "Punch History CSV"}</span>
              </button>
              {/* Download All-Time Punch History */}
              <button
                onClick={handleExportAllPunches}
                disabled={exportingAllPunch}
                className="flex items-center justify-center gap-2 rounded-xl sm:rounded-2xl border border-white/20 bg-white/10 px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white backdrop-blur-md transition-all hover:bg-white/20 hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Download size={14} />
                <span>{exportingAllPunch ? "Exporting..." : "All-Time CSV"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* STATS */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
          <StatCard label="Total Days"  value={stats.total}   />
          <StatCard label="Present"     value={stats.present} />
          <StatCard label="Absent"      value={stats.absent}  />
          <StatCard label="Late"        value={stats.late}    />
          <StatCard label="On Leave"    value={stats.onLeave} />
        </section>

        {/* TABS */}
        <div className="flex gap-1 rounded-xl sm:rounded-2xl border border-gray-200 bg-white p-1.5 shadow-sm w-full sm:w-fit">
          <button
            onClick={() => setActiveTab("summary")}
            className={`flex-1 sm:flex-initial rounded-lg sm:rounded-xl px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold transition-all ${
              activeTab === "summary"
                ? "bg-gray-900 text-white shadow"
                : "text-gray-500 hover:text-gray-900"
            }`}
          >
            Attendance Summary
          </button>
          <button
            onClick={() => setActiveTab("punch")}
            className={`flex-1 sm:flex-initial rounded-lg sm:rounded-xl px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold transition-all ${
              activeTab === "punch"
                ? "bg-gray-900 text-white shadow"
                : "text-gray-500 hover:text-gray-900"
            }`}
          >
            Punch History
          </button>
        </div>

        {activeTab === "summary" && (
          <>
            {/* ATTENDANCE CALENDAR SECTION */}
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-gray-900 shrink-0">
                    <Calendar size={18} />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-gray-900">Attendance Calendar</h3>
                    <p className="text-xs sm:text-sm text-gray-400">{calendarData.monthLabel}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Legend */}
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

                  {/* Month Switcher */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      className="rounded-xl border border-gray-200 bg-slate-50 p-2 text-gray-700 hover:bg-gray-100 active:scale-95 transition-all"
                      aria-label="Previous month"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="min-w-[110px] text-center text-xs sm:text-sm font-bold text-gray-800">
                      {calendarData.monthLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      className="rounded-xl border border-gray-200 bg-slate-50 p-2 text-gray-700 hover:bg-gray-100 active:scale-95 transition-all"
                      aria-label="Next month"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 sm:p-6">
                {/* Weekday Header */}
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

                {/* Calendar Days Grid */}
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                  {calendarData.cells.map((cell) => {
                    if (cell.empty) {
                      return <div key={cell.key} className="h-12 sm:h-16 rounded-xl sm:rounded-2xl bg-slate-50/40" />;
                    }

                    const status = cell.record?.status || null;
                    const isNoPunchPastDay =
                      !cell.isFuture &&
                      !cell.isToday &&
                      (!cell.record ||
                        (!cell.record.checkIn &&
                          !cell.record.checkOut &&
                          !(cell.record.statusOverridden && status === "Absent")));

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
                    } else if (status === "On Leave" || isNoPunchPastDay) {
                      cellCls = "border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-200/70";
                      label = "Leave";
                    } else if (status === "Absent") {
                      cellCls = "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/70";
                      label = "Absent";
                    } else if (cell.isFuture) {
                      cellCls = "border-gray-100 bg-white text-gray-300";
                    }

                    const isSelected = selectedDay?.dateStr === cell.dateStr;

                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => setSelectedDay(isSelected ? null : cell)}
                        title={`${cell.dateStr}${label ? ` · ${label}` : ""}`}
                        className={`relative flex h-12 sm:h-16 flex-col items-center justify-center rounded-xl sm:rounded-2xl border p-1 transition-all cursor-pointer ${cellCls} ${
                          cell.isToday ? "ring-2 ring-gray-900 ring-offset-1" : ""
                        } ${isSelected ? "scale-[1.03] shadow-md ring-2 ring-indigo-500" : ""}`}
                      >
                        <span className="text-xs sm:text-sm font-black leading-none">{cell.day}</span>
                        {label && (
                          <span className="mt-1 hidden sm:inline-block text-[10px] font-bold leading-none truncate max-w-full px-1">
                            {label}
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

                {/* Selected Day Details Bar */}
                {selectedDay && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm">
                    <div className="flex items-center gap-2 font-bold text-gray-900">
                      <span>{fmtDate(selectedDay.dateStr)}</span>
                      {selectedDay.isSunday && (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 border border-red-200">
                          Sunday (Weekly Off)
                        </span>
                      )}
                      {!selectedDay.isSunday && selectedDay.record && (
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLE[selectedDay.record.status]}`}>
                          {selectedDay.record.status}
                        </span>
                      )}
                      {!selectedDay.isSunday && !selectedDay.record && (
                        selectedDay.isFuture ? (
                          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                            Upcoming
                          </span>
                        ) : selectedDay.isToday ? (
                          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                            No Punch Yet
                          </span>
                        ) : (
                          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700 border border-blue-200">
                            On Leave (No Punch In / Out)
                          </span>
                        )
                      )}
                    </div>
                    {selectedDay.record && (
                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-gray-600">
                        <span>In: <strong className="font-mono text-gray-900">{fmtTime(selectedDay.record.checkIn)}</strong></span>
                        <span>Out: <strong className="font-mono text-gray-900">{fmtTime(selectedDay.record.checkOut)}</strong></span>
                        <span>Hours: <strong className="text-indigo-600">{selectedDay.record.totalHours ? `${selectedDay.record.totalHours}h` : "--"}</strong></span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* SEARCH */}
            <div className="rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white p-3.5 sm:p-5 shadow-sm">
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input
                  type="text"
                  placeholder="Search by date or status..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl sm:rounded-2xl border border-gray-200 bg-gray-50 pl-11 pr-4 py-2.5 sm:py-3 text-xs sm:text-sm text-gray-800 outline-none transition-all duration-300 focus:border-blue-500 focus:bg-white focus:shadow-md"
                />
              </div>
            </div>

            {/* SUMMARY TABLE */}
            <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-4 py-3.5 sm:px-6 sm:py-5">
                <h3 className="text-lg sm:text-xl font-black text-gray-900">Attendance Records</h3>
              </div>

              {/* MOBILE CARDS VIEW */}
              <div className="divide-y divide-gray-100 block md:hidden">
                {loading ? (
                  <div className="py-12 text-center text-sm text-gray-400">
                    <div className="flex items-center justify-center gap-2">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
                      Loading attendance...
                    </div>
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="py-12 text-center text-sm text-gray-400">
                    No attendance records found for this month
                  </div>
                ) : (
                  filtered.map((record) => {
                    const isSundayLeave = record.status === "On Leave" && isSundayDate(record.date);
                    const badgeStyle = isSundayLeave
                      ? "bg-red-100 text-red-700 border-red-200"
                      : STATUS_STYLE[record.status];
                    return (
                    <div key={record._id || record.date} className="p-3.5 sm:p-4 space-y-2 bg-white">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-gray-900">{fmtDate(record.date)}</span>
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold border ${badgeStyle}`}>
                          {isSundayLeave ? "Sunday Leave" : record.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center text-xs">
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">In</span>
                          <span className="font-mono text-xs font-semibold text-gray-800">{fmtTime(record.checkIn)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">Out</span>
                          <span className="font-mono text-xs font-semibold text-gray-800">{fmtTime(record.checkOut)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block uppercase">Hours</span>
                          <span className="font-bold text-indigo-600">{record.totalHours ? `${record.totalHours}h` : "--"}</span>
                        </div>
                      </div>
                    </div>
                    );
                  })
                )}
              </div>

              {/* DESKTOP TABLE VIEW */}
              <div className="overflow-x-auto hidden md:block">
                <table className="min-w-[600px] w-full">
                  <thead>
                    <tr className="border-b border-gray-100 bg-slate-50">
                      {["Date", "Punch In", "Punch Out", "Hours Worked", "Status"].map((h) => (
                        <th key={h} className="px-5 py-4 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      <tr><td colSpan={5} className="py-12 text-center text-sm text-gray-400">
                        <div className="flex items-center justify-center gap-2">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
                          Loading attendance...
                        </div>
                      </td></tr>
                    ) : filtered.length === 0 ? (
                      <tr><td colSpan={5} className="py-12 text-center text-sm text-gray-400">No attendance records found for this month</td></tr>
                    ) : (
                      filtered.map((record) => {
                        const isSundayLeave = record.status === "On Leave" && isSundayDate(record.date);
                        const badgeStyle = isSundayLeave
                          ? "bg-red-100 text-red-700 border-red-200"
                          : STATUS_STYLE[record.status];
                        return (
                        <tr key={record._id || record.date} className="transition-all hover:bg-slate-50">
                          <td className="px-5 py-4"><span className="text-sm font-semibold text-gray-900">{fmtDate(record.date)}</span></td>
                          <td className="px-5 py-4"><span className="font-mono text-xs text-gray-600">{fmtTime(record.checkIn)}</span></td>
                          <td className="px-5 py-4"><span className="font-mono text-xs text-gray-600">{fmtTime(record.checkOut)}</span></td>
                          <td className="px-5 py-4"><span className="text-sm font-semibold text-gray-900">{record.totalHours ? `${record.totalHours}h` : "--"}</span></td>
                          <td className="px-5 py-4">
                            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold border ${badgeStyle}`}>
                              {isSundayLeave ? "Sunday Leave" : record.status}
                            </span>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activeTab === "punch" && (
          <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 px-4 py-3.5 sm:px-6 sm:py-5">
              <div>
                <h3 className="text-lg sm:text-xl font-black text-gray-900">Full Punch Log</h3>
                <p className="mt-0.5 text-xs sm:text-sm text-gray-400">Every punch in, punch out &amp; break event</p>
              </div>
              <button
                onClick={handleExportPunchHistory}
                disabled={exportingPunch || attendance.length === 0}
                className="flex items-center justify-center gap-2 rounded-xl sm:rounded-2xl bg-gray-900 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white transition-all hover:scale-[1.02] hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Download size={14} />
                <span>{exportingPunch ? "Exporting..." : "Download CSV"}</span>
              </button>
            </div>

            {/* MOBILE CARDS VIEW */}
            <div className="divide-y divide-gray-100 block md:hidden">
              {punchLoading ? (
                <div className="py-12 text-center text-sm text-gray-400">
                  <div className="flex items-center justify-center gap-2">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
                    Loading punch log...
                  </div>
                </div>
              ) : punchHistory.length === 0 ? (
                <div className="py-12 text-center text-sm text-gray-400">
                  No punch records found for this month
                </div>
              ) : (
                punchHistory.map((p, i) => (
                  <div key={p._id || i} className="p-3 sm:p-4 flex items-center justify-between gap-3 bg-white">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${ACTION_STYLE[p.action] || "bg-gray-100 text-gray-600"}`}>
                          {p.action}
                        </span>
                        <span className="text-xs text-gray-400">{p.status || "--"}</span>
                      </div>
                      <p className="text-xs text-gray-500 font-medium mt-1">{fmtDate(p.timestamp || p.date)}</p>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-700 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/60 shrink-0">
                      {fmtTime(p.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* DESKTOP TABLE VIEW */}
            <div className="overflow-x-auto hidden md:block">
              <table className="min-w-[500px] w-full">
                <thead>
                  <tr className="border-b border-gray-100 bg-slate-50">
                    {["Date", "Time", "Action", "Status"].map((h) => (
                      <th key={h} className="px-5 py-4 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {punchLoading ? (
                    <tr><td colSpan={4} className="py-12 text-center text-sm text-gray-400">
                      <div className="flex items-center justify-center gap-2">
                        <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
                        Loading punch log...
                      </div>
                    </td></tr>
                  ) : punchHistory.length === 0 ? (
                    <tr><td colSpan={4} className="py-12 text-center text-sm text-gray-400">No punch records found for this month</td></tr>
                  ) : (
                    punchHistory.map((p, i) => (
                      <tr key={p._id || i} className="transition-all hover:bg-slate-50">
                        <td className="px-5 py-4"><span className="text-sm font-semibold text-gray-900">{fmtDate(p.timestamp || p.date)}</span></td>
                        <td className="px-5 py-4"><span className="font-mono text-xs text-gray-600">{fmtTime(p.timestamp)}</span></td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${ACTION_STYLE[p.action] || "bg-gray-100 text-gray-600"}`}>{p.action}</span>
                        </td>
                        <td className="px-5 py-4"><span className="text-xs text-gray-500">{p.status || "--"}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </DashboardLayout>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="rounded-2xl sm:rounded-[30px] border border-gray-200 bg-white p-3.5 sm:p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
      <p className="text-xs sm:text-sm font-medium text-gray-500 truncate">{label}</p>
      <h3 className="mt-1 sm:mt-3 text-2xl sm:text-4xl font-black text-gray-900">{value}</h3>
    </div>
  );
}
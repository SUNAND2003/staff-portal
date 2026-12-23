// src/pages/Reports.jsx
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import DashboardLayout from "../layouts/DashboardLayout";
import useAuthStore from "../store/authStore";
import { attendanceAPI, reportsAPI } from "../services/api";
import { mapAttendanceRecord, isLateCheckIn } from "../utils/adminData";
import { downloadCsv, isSundayDate } from "../utils/helpers";
import {
  Search, Activity, Users, Clock3, Download,
  Radio, ChevronDown, UserCheck, Coffee,
  Calendar, CheckSquare, TrendingUp, AlertCircle,
  BarChart2, Clock, Award, Zap,
} from "lucide-react";

// ─── Style maps ───────────────────────────────────────────────────────────────
const STATUS_BADGE = {
  working:     { label: "Working",     cls: "bg-emerald-100 text-emerald-700" },
  late:        { label: "Late",        cls: "bg-amber-100 text-amber-700"     },
  on_break:    { label: "On Break",    cls: "bg-amber-100 text-amber-700"     },
  checked_out: { label: "Checked Out", cls: "bg-slate-100 text-slate-600"     },
  absent:      { label: "Absent",      cls: "bg-red-100 text-red-600"         },
  on_leave:    { label: "On Leave",    cls: "bg-purple-100 text-purple-700"   },
};

const TABLE_STATUS_STYLE = {
  Present:    "bg-emerald-100 text-emerald-700 border-emerald-200",
  "On Break": "bg-yellow-100 text-yellow-700 border-yellow-200",
  Late:       "bg-amber-100 text-amber-700 border-amber-200",
  "On Leave": "bg-blue-100 text-blue-700 border-blue-200",
  Absent:     "bg-slate-100 text-slate-500 border-gray-200",
};

const TASK_STATUS_STYLE = {
  completed:   "bg-emerald-100 text-emerald-700",
  in_progress: "bg-blue-100 text-blue-700",
  pending:     "bg-amber-100 text-amber-700",
  on_hold:     "bg-slate-100 text-slate-600",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmtTime = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      })
    : "--";

const initials = (name = "") =>
  name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);

const localTodayStr = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const toLocalDay = (iso) => {
  if (!iso) return null;
  if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    date.setHours(0, 0, 0, 0);
    return date;
  }
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  return d;
};

const passesDateFilter = (r, filterType, startDate, endDate) => {
  const rawDate = r.rawDate;
  if (!rawDate) return true;
  const recordDateStr =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(rawDate)
      ? rawDate.slice(0, 10)
      : new Date(rawDate).toLocaleDateString("en-CA");
  const todayStr = localTodayStr();
  if (filterType === "today") return recordDateStr === todayStr;
  const rd = toLocalDay(rawDate);
  const today = toLocalDay(todayStr);
  if (filterType === "week") {
    const from = new Date(today); from.setDate(today.getDate() - 6);
    return rd >= from && rd <= today;
  }
  if (filterType === "month") {
    const from = new Date(today); from.setDate(today.getDate() - 29);
    return rd >= from && rd <= today;
  }
  if (filterType === "custom" && startDate && endDate) {
    const from = toLocalDay(startDate);
    const to   = toLocalDay(endDate);
    if (to) to.setHours(23, 59, 59, 999);
    return rd >= from && rd <= to;
  }
  return true;
};

const unwrap = (data, ...keys) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  for (const k of keys) if (Array.isArray(data[k])) return data[k];
  return [];
};

const buildFilter = (filterType, startDate, endDate) => {
  if (filterType === "today")  return { filter: "today" };
  if (filterType === "week")   return { filter: "week" };
  if (filterType === "month")  return { filter: "month" };
  if (filterType === "custom" && startDate && endDate)
    return { filter: "custom", from: startDate, to: endDate };
  return { filter: "month" };
};

const buildAttendanceFilter = (filterType, startDate, endDate) => {
  if (filterType === "today") return { date: localTodayStr() };
  const now = new Date();
  if (filterType === "week") {
    const from = new Date(now); from.setDate(now.getDate() - 6);
    return { from: from.toLocaleDateString("en-CA"), to: now.toLocaleDateString("en-CA") };
  }
  if (filterType === "month") {
    const from = new Date(now); from.setDate(now.getDate() - 29);
    return { from: from.toLocaleDateString("en-CA"), to: now.toLocaleDateString("en-CA") };
  }
  if (filterType === "custom" && startDate && endDate)
    return { from: startDate, to: endDate };
  return {};
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function StatCard({ label, value, sub, icon: Icon, bg, accent }) {
  return (
    <div className="rounded-[30px] border border-gray-200 bg-white/95 p-6 shadow-sm backdrop-blur-md transition-all hover:-translate-y-1 hover:shadow-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">{label}</p>
          <h2 className="mt-2 text-4xl font-black text-gray-900">{value}</h2>
          {sub && <p className="mt-2 text-xs text-gray-400">{sub}</p>}
        </div>
        <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${bg}`}>
          <Icon size={24} />
        </div>
      </div>
      {accent !== undefined && (
        <div className="mt-4">
          <div className="h-1.5 w-full rounded-full bg-gray-100">
            <div
              className="h-1.5 rounded-full bg-gradient-to-r from-[#111827] to-[#374151] transition-all duration-700"
              style={{ width: `${Math.min(100, accent)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ name }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-indigo-100 text-xs font-bold text-indigo-700">
      {initials(name)}
    </div>
  );
}

// Simple bar chart using divs (no charting library needed)
function BarChart({ data, maxVal, color = "bg-[#111827]" }) {
  if (!data || data.length === 0) return (
    <div className="flex h-32 items-center justify-center text-sm text-gray-300">No data</div>
  );
  const max = maxVal || Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex h-32 items-end gap-1">
      {data.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <div className="relative w-full" style={{ height: "96px" }}>
            <div
              className={`absolute bottom-0 w-full rounded-t-lg transition-all duration-700 ${color} opacity-90`}
              style={{ height: `${Math.max(4, (d.value / max) * 96)}px` }}
              title={`${d.label}: ${d.value}`}
            />
          </div>
          <span className="text-[9px] font-bold text-gray-400 truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Employee Report View ──────────────────────────────────────────────────────
function EmployeeReportView({ filterType, startDate, endDate }) {
  const { user } = useAuthStore();
  const [report, setReport] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);

  const loadReport = useCallback(async () => {
    setHasError(false);
    try {
      const params = buildFilter(filterType, startDate, endDate);
      const data = await reportsAPI.get(params);
      if (!data) {
        setReport(null);
        return;
      }

      // Cross-fetch employee attendance records for the same date window so Punch In / Out
      // times and status overrides are always available in Daily Attendance Log
      let myRecords = [];
      if (data.startDate && data.endDate) {
        try {
          const myRes = await attendanceAPI.getMyAttendance({
            from: data.startDate,
            to: data.endDate,
          });
          myRecords = unwrap(myRes, "records", "attendance", "data");
        } catch {
          myRecords = [];
        }
      }

      const todayIst = localTodayStr();
      const byFullDate = new Map();
      const byDayNum = new Map();
      for (const rec of myRecords) {
        if (rec.date) {
          byFullDate.set(rec.date, rec);
          const dayNum = parseInt(String(rec.date).split("-")[2], 10);
          if (!Number.isNaN(dayNum) && !byDayNum.has(dayNum)) byDayNum.set(dayNum, rec);
        }
      }

      const monthlyByFullDate = new Map();
      const monthlyByDayNum = new Map();
      for (const d of (data.monthlyData || [])) {
        if (d.fullDate) monthlyByFullDate.set(d.fullDate, d);
        if (d.date !== undefined) monthlyByDayNum.set(d.date, d);
      }

      const resolveRowStatus = (row, dateStr) => {
        if (isSundayDate(dateStr) && !row.checkIn) return "on_leave";
        if (row.rawStatus === "on_leave" || row.status === "on_leave") return "on_leave";
        if (row.rawStatus === "on_break" || row.status === "on_break") return "on_break";
        if (row.rawStatus === "absent") {
          const noPunchPast = !row.checkIn && !row.checkOut && !row.statusOverridden && dateStr && dateStr < todayIst;
          return noPunchPast ? "on_leave" : "absent";
        }
        if (row.checkIn) {
          const late = (typeof row.lateCutoffMinutes === "number" || row.statusOverridden)
            ? Boolean(row.isLate)
            : isLateCheckIn(row.checkIn);
          return late ? "late" : "present";
        }
        if (!row.rawStatus && dateStr && dateStr < todayIst) {
          return "on_leave";
        }
        return row.status || "absent";
      };

      // Build full date list up to min(endDate, todayIst) so past days without punch in/out show as Leave
      let mergedMonthly = [];
      if (data.startDate && data.endDate) {
        const effectiveEnd = data.endDate > todayIst ? todayIst : data.endDate;
        const cur = new Date(`${data.startDate}T12:00:00Z`);
        const end = new Date(`${effectiveEnd}T12:00:00Z`);
        while (!Number.isNaN(cur.getTime()) && !Number.isNaN(end.getTime()) && cur <= end) {
          const fullDate = cur.toISOString().slice(0, 10);
          const dayNum = parseInt(fullDate.split("-")[2], 10);
          const d = monthlyByFullDate.get(fullDate) || (filterType === "month" ? monthlyByDayNum.get(dayNum) : null) || {};
          const rec = byFullDate.get(fullDate) || (filterType === "month" ? byDayNum.get(dayNum) : null);
          const merged = {
            date: dayNum,
            fullDate,
            checkIn: d.checkIn || rec?.checkIn || null,
            checkOut: d.checkOut || rec?.checkOut || null,
            rawStatus: d.rawStatus || rec?.status || null,
            isLate: rec && typeof rec.lateCutoffMinutes === "number" ? rec.isLate : d.isLate,
            lateCutoffMinutes: typeof d.lateCutoffMinutes === "number" ? d.lateCutoffMinutes : rec?.lateCutoffMinutes,
            statusOverridden: Boolean(d.statusOverridden || rec?.statusOverridden),
            hours: d.hours || (rec?.totalHours ? Math.round(rec.totalHours * 10) / 10 : 0),
            status: d.status || null,
          };
          merged.status = resolveRowStatus(merged, fullDate);
          mergedMonthly.push(merged);
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
      } else {
        mergedMonthly = (data.monthlyData || []).map((d) => {
          const rec = (d.fullDate && byFullDate.get(d.fullDate)) || byDayNum.get(d.date);
          const fullDate = d.fullDate || rec?.date || "";
          const merged = {
            ...d,
            fullDate,
            checkIn: d.checkIn || rec?.checkIn || null,
            checkOut: d.checkOut || rec?.checkOut || null,
            rawStatus: d.rawStatus || rec?.status,
            isLate: rec && typeof rec.lateCutoffMinutes === "number" ? rec.isLate : d.isLate,
            lateCutoffMinutes: typeof d.lateCutoffMinutes === "number" ? d.lateCutoffMinutes : rec?.lateCutoffMinutes,
            statusOverridden: Boolean(d.statusOverridden || rec?.statusOverridden),
            hours: d.hours || (rec?.totalHours ? Math.round(rec.totalHours * 10) / 10 : 0),
          };
          merged.status = resolveRowStatus(merged, fullDate);
          return merged;
        });
      }

      if (mergedMonthly.length > 0) {
        const presentDays = mergedMonthly.filter((r) => r.status === "present" || r.status === "late" || r.status === "on_break").length;
        const absentDays  = mergedMonthly.filter((r) => r.status === "absent").length;
        const lateDays    = mergedMonthly.filter((r) => r.status === "late").length;
        const leaveAtt    = mergedMonthly.filter((r) => r.status === "on_leave").length;
        const workingDays = Math.max(0, mergedMonthly.length - leaveAtt);
        setReport({
          ...data,
          totalDays: mergedMonthly.length,
          presentDays,
          absentDays,
          lateDays,
          workingDays,
          leaveDays: Math.max(data.leaveDays || 0, leaveAtt),
          attendancePercent: workingDays > 0 ? Math.min(100, Math.round((presentDays / workingDays) * 100)) : 0,
          monthlyData: mergedMonthly,
        });
      } else {
        setReport(data);
      }
      setSelectedDay(null);
    } catch (e) {
      console.error("Employee report error:", e);
      setHasError(true);
      setReport(null);
    }
  }, [filterType, startDate, endDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  useEffect(() => {
    const handler = () => { loadReport(); };
    window.addEventListener("punch", handler);
    window.addEventListener("attendanceUpdate", handler);
    return () => {
      window.removeEventListener("punch", handler);
      window.removeEventListener("attendanceUpdate", handler);
    };
  }, [loadReport]);

  const handleExport = async () => {
    if (!report) return;
    setExporting(true);
    try {
      const statusLabel = (s) =>
        s === "on_leave" ? "On Leave" :
        s === "on_break" ? "On Break" :
        s ? s.charAt(0).toUpperCase() + s.slice(1) : "Absent";

      const rows = [
        ["Employee Report", user?.name || ""],
        ["Employee ID", user?.employeeId || ""],
        ["Period", `${filterType}${startDate ? ` (${startDate} to ${endDate})` : ""}`],
        ["Exported", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
        [],
        ["ATTENDANCE SUMMARY"],
        ["Total Days", report.totalDays ?? 0],
        ["Working Days", report.workingDays ?? report.totalDays ?? 0],
        ["Present Days", report.presentDays ?? 0],
        ["Absent Days", report.absentDays ?? 0],
        ["Late Days", report.lateDays ?? 0],
        ["Leave Days", report.leaveDays ?? 0],
        ["Total Hours", `${report.totalHours ?? 0}h`],
        ["Avg Hours/Day", `${report.avgHours ?? 0}h`],
        ["Break Time", `${report.totalBreak ?? 0}h`],
        ["Attendance %", `${report.attendancePercent ?? 0}%`],
        [],
        ["DAILY ATTENDANCE LOG"],
        ["Date", "Day", "Punch In", "Punch Out", "Hours Worked", "Status"],
        ...(report.monthlyData || []).map((d) => [
          d.fullDate || "",
          `Day ${d.date}`,
          fmtTime(d.checkIn),
          fmtTime(d.checkOut),
          `${d.hours ?? 0}h`,
          d.status === "on_leave" && isSundayDate(d.fullDate) ? "Sunday Leave" : statusLabel(d.status),
        ]),
        [],
        ["TASK SUMMARY"],
        ["Total Tasks", report.taskStats?.total ?? 0],
        ["Completed", report.taskStats?.completed ?? 0],
        ["In Progress", report.taskStats?.inProgress ?? 0],
        ["Pending", report.taskStats?.pending ?? 0],
        ["On Hold", report.taskStats?.onHold ?? 0],
        [],
        ["WEEKLY HOURS"],
        ["Day", "Work Hours", "Break Hours"],
        ...(report.weeklyData || []).map((d) => [d.day, d.work, d.break]),
      ];

      await downloadCsv(rows, `my-report-${filterType}-${localTodayStr()}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  const todayIst = localTodayStr();
  const calendarMonthStr = (report?.startDate || todayIst).slice(0, 7);
  const calendarData = useMemo(() => {
    const [yStr, mStr] = calendarMonthStr.split("-");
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
    for (const row of (report?.monthlyData || [])) {
      const key = row.fullDate || `${year}-${String(month).padStart(2, "0")}-${String(row.date).padStart(2, "0")}`;
      recordMap.set(key, row);
    }

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const weekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      cells.push({
        empty: false,
        key: dateStr,
        day: d,
        dateStr,
        isSunday: weekday === 0,
        isToday: dateStr === todayIst,
        isFuture: dateStr > todayIst,
        record: recordMap.get(dateStr) || null,
      });
    }
    return { monthLabel, cells };
  }, [calendarMonthStr, report?.monthlyData, todayIst]);

  if (hasError && !report) return (
    <div className="flex flex-col items-center justify-center py-32 text-center">
      <AlertCircle size={48} className="mb-4 text-gray-300" />
      <p className="font-semibold text-gray-500">Could not load report</p>
      <button onClick={loadReport} className="mt-4 rounded-2xl bg-gray-900 px-6 py-2.5 text-sm font-bold text-white">Retry</button>
    </div>
  );

  const safeReport = report || {
    totalDays: 0,
    presentDays: 0,
    absentDays: 0,
    lateDays: 0,
    leaveDays: 0,
    totalHours: 0,
    avgHours: 0,
    totalBreak: 0,
    attendancePercent: 0,
    taskStats: { total: 0, completed: 0, inProgress: 0, pending: 0, onHold: 0 },
    weeklyData: [],
    monthlyData: [],
  };

  const attendancePercent = safeReport.attendancePercent ?? 0;
  const taskComplete = safeReport.taskStats?.total > 0
    ? Math.round((safeReport.taskStats.completed / safeReport.taskStats.total) * 100)
    : 0;

  const statCards = [
    {
      label: "Days Present",
      value: `${safeReport.presentDays}/${safeReport.totalDays}`,
      sub: `${safeReport.lateDays} late arrival${safeReport.lateDays !== 1 ? "s" : ""}`,
      icon: Calendar,
      bg: "bg-emerald-100 text-emerald-600",
      accent: attendancePercent,
    },
    {
      label: "Total Hours",
      value: `${safeReport.totalHours}h`,
      sub: `avg ${safeReport.avgHours}h/day`,
      icon: Clock,
      bg: "bg-indigo-100 text-indigo-600",
      accent: Math.min(100, (safeReport.avgHours / 8) * 100),
    },
    {
      label: "Attendance",
      value: `${attendancePercent}%`,
      sub: `${safeReport.absentDays} absent day${safeReport.absentDays !== 1 ? "s" : ""}`,
      icon: TrendingUp,
      bg: attendancePercent >= 80 ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600",
      accent: attendancePercent,
    },
    {
      label: "Tasks Done",
      value: `${safeReport.taskStats?.completed ?? 0}/${safeReport.taskStats?.total ?? 0}`,
      sub: `${safeReport.taskStats?.inProgress ?? 0} in progress`,
      icon: CheckSquare,
      bg: "bg-blue-100 text-blue-600",
      accent: taskComplete,
    },
  ];

  const weekBarData = (safeReport.weeklyData || []).map((d) => ({ label: d.day, value: d.work }));
  const monthBarData = (safeReport.monthlyData || []).map((d) => ({ label: String(d.date), value: d.hours }));

  return (
    <div className="space-y-8">

      {/* Export button row */}
      <div className="flex justify-end">
        <button
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center gap-2 rounded-2xl bg-white border border-gray-200 px-5 py-2.5 text-sm font-bold text-gray-900 shadow-sm transition-all hover:scale-[1.02] hover:shadow-lg disabled:opacity-50"
        >
          <Download size={15} />
          {exporting ? "Exporting..." : "Export Report CSV"}
        </button>
      </div>

      {/* Stat cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        {statCards.map(({ label, value, sub, icon, bg, accent }) => (
          <StatCard key={label} label={label} value={value} sub={sub} icon={icon} bg={bg} accent={accent} />
        ))}
      </section>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-2">

        {/* Weekly hours chart */}
        <div className="rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 p-4 sm:p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-black text-gray-900">Weekly Hours</h3>
              <p className="text-sm text-gray-400">Average work hours by day of week</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
              <BarChart2 size={18} />
            </div>
          </div>
          <BarChart data={weekBarData} maxVal={10} color="bg-indigo-500" />
          <div className="mt-3 flex items-center justify-between text-xs text-gray-400">
            <span>0h</span>
            <span className="font-semibold text-gray-600">Target: 8h/day</span>
            <span>10h+</span>
          </div>
        </div>

        {/* Monthly daily hours */}
        <div className="rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 p-4 sm:p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-black text-gray-900">Daily Hours</h3>
              <p className="text-sm text-gray-400">Hours worked per day this period</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
              <Activity size={18} />
            </div>
          </div>
          <BarChart data={monthBarData.slice(0, 30)} maxVal={12} color="bg-emerald-500" />
          <div className="mt-3 flex items-center justify-between text-xs text-gray-400">
            <span>0h</span>
            <span className="font-semibold text-gray-600">Break time: {safeReport.totalBreak}h total</span>
            <span>12h+</span>
          </div>
        </div>
      </div>

      {/* Attendance breakdown + Task breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">

        {/* Attendance breakdown */}
        <div className="rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 p-4 sm:p-6 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
              <Calendar size={18} />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900">Attendance Breakdown</h3>
              <p className="text-sm text-gray-400">For selected period</p>
            </div>
          </div>
          <div className="space-y-3">
            {[
              { label: "Present",      value: safeReport.presentDays, total: safeReport.totalDays, color: "bg-emerald-500" },
              { label: "Absent",       value: safeReport.absentDays,  total: safeReport.totalDays, color: "bg-red-400"     },
              { label: "Late Arrivals",value: safeReport.lateDays,    total: safeReport.totalDays, color: "bg-amber-400"   },
              { label: "Leave Days",   value: safeReport.leaveDays,   total: safeReport.totalDays, color: "bg-purple-400"  },
            ].map(({ label, value, total, color }) => {
              const pct = total > 0 ? Math.round((value / total) * 100) : 0;
              return (
                <div key={label}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="font-semibold text-gray-700">{label}</span>
                    <span className="font-black text-gray-900">{value} <span className="font-normal text-gray-400">days ({pct}%)</span></span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-gray-100">
                    <div className={`h-2 rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3">
            <Award size={16} className="text-gray-500" />
            <span className="text-sm font-semibold text-gray-700">
              Attendance rate: <span className={`font-black ${attendancePercent >= 80 ? "text-emerald-600" : "text-amber-600"}`}>{attendancePercent}%</span>
            </span>
          </div>
        </div>

        {/* Task breakdown */}
        <div className="rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 p-4 sm:p-6 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
              <CheckSquare size={18} />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900">Task Summary</h3>
              <p className="text-sm text-gray-400">Your assigned tasks</p>
            </div>
          </div>
          {(safeReport.taskStats?.total ?? 0) === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckSquare size={36} className="mb-3 text-gray-200" />
              <p className="text-sm font-semibold text-gray-400">No tasks assigned for this period</p>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {[
                  { label: "Completed",   value: safeReport.taskStats.completed,  color: "bg-emerald-500", badge: TASK_STATUS_STYLE.completed   },
                  { label: "In Progress", value: safeReport.taskStats.inProgress, color: "bg-blue-500",    badge: TASK_STATUS_STYLE.in_progress },
                  { label: "Pending",     value: safeReport.taskStats.pending,    color: "bg-amber-400",   badge: TASK_STATUS_STYLE.pending     },
                  { label: "On Hold",     value: safeReport.taskStats.onHold,     color: "bg-slate-400",   badge: TASK_STATUS_STYLE.on_hold     },
                ].map(({ label, value, color, badge }) => {
                  const pct = safeReport.taskStats.total > 0 ? Math.round((value / safeReport.taskStats.total) * 100) : 0;
                  return (
                    <div key={label}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-xl px-2 py-0.5 text-[10px] font-bold ${badge}`}>{label}</span>
                        </div>
                        <span className="font-black text-gray-900">{value} <span className="font-normal text-gray-400">({pct}%)</span></span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-gray-100">
                        <div className={`h-2 rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3">
                <Zap size={16} className="text-gray-500" />
                <span className="text-sm font-semibold text-gray-700">
                  Completion rate: <span className={`font-black ${taskComplete >= 70 ? "text-emerald-600" : "text-amber-600"}`}>{taskComplete}%</span>
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Attendance Calendar */}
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
        </div>

        <div className="p-3.5 sm:p-6">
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
            {calendarData.cells.map((cell) => {
              if (cell.empty) {
                return <div key={cell.key} className="h-12 sm:h-16 rounded-xl sm:rounded-2xl bg-slate-50/40" />;
              }

              const st = cell.record?.status || null;
              const isNoPunchPastDay =
                !cell.isFuture &&
                !cell.isToday &&
                (!cell.record ||
                  (!cell.record.checkIn &&
                    !cell.record.checkOut &&
                    !(cell.record.statusOverridden && st === "absent")));

              let cellCls = "border-gray-100 bg-slate-50/70 text-gray-500 hover:bg-slate-100";
              let label = "";

              if (cell.isSunday) {
                cellCls = "border-red-200 bg-red-100 text-red-700 hover:bg-red-200/70";
                label = "Sunday";
              } else if (st === "present") {
                cellCls = "border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70";
                label = "Present";
              } else if (st === "late") {
                cellCls = "border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-200/70";
                label = "Late";
              } else if (st === "on_break") {
                cellCls = "border-yellow-200 bg-yellow-100 text-yellow-800 hover:bg-yellow-200/70";
                label = "Break";
              } else if (st === "on_leave" || isNoPunchPastDay) {
                cellCls = "border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-200/70";
                label = "Leave";
              } else if (st === "absent") {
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

          {selectedDay && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <span>{selectedDay.dateStr}</span>
                {selectedDay.isSunday ? (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 border border-red-200">
                    Sunday Leave
                  </span>
                ) : selectedDay.record ? (
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                    selectedDay.record.status === "present"   ? "bg-emerald-100 text-emerald-700" :
                    selectedDay.record.status === "late"      ? "bg-amber-100 text-amber-700"     :
                    selectedDay.record.status === "on_break"  ? "bg-yellow-100 text-yellow-700"   :
                    selectedDay.record.status === "on_leave"  ? "bg-blue-100 text-blue-700"       :
                    "bg-slate-100 text-slate-600"
                  }`}>
                    {selectedDay.record.status === "on_leave" ? "On Leave" : selectedDay.record.status === "on_break" ? "On Break" : selectedDay.record.status}
                  </span>
                ) : selectedDay.isFuture ? (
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
                )}
              </div>
              {selectedDay.record && (
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-gray-600">
                  <span>In: <strong className="font-mono text-gray-900">{fmtTime(selectedDay.record.checkIn)}</strong></span>
                  <span>Out: <strong className="font-mono text-gray-900">{fmtTime(selectedDay.record.checkOut)}</strong></span>
                  <span>Hours: <strong className="text-indigo-600">{selectedDay.record.hours ?? 0}h</strong></span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Monthly data table */}
      {safeReport.monthlyData && safeReport.monthlyData.length > 0 && (
        <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5">
            <h3 className="text-lg sm:text-xl font-black text-gray-900">Daily Attendance Log</h3>
            <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-gray-400">{safeReport.monthlyData.length} days in selected period</p>
          </div>

          {/* MOBILE CARDS */}
          <div className="divide-y divide-gray-100 block md:hidden">
            {safeReport.monthlyData.map((d, i) => {
              const rowStatus = d.status || "absent";
              const isSundayLeave = rowStatus === "on_leave" && isSundayDate(d.fullDate);
              return (
                <div key={d.fullDate || i} className="p-3.5 sm:p-4 space-y-2 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-gray-900">
                      Day {d.date}{d.fullDate ? ` · ${d.fullDate}` : ""}
                    </span>
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize border ${
                      isSundayLeave             ? "bg-red-100 text-red-700 border-red-200"         :
                      rowStatus === "present"   ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                      rowStatus === "late"      ? "bg-amber-100 text-amber-700 border-amber-200"     :
                      rowStatus === "on_break"  ? "bg-yellow-100 text-yellow-700 border-yellow-200"   :
                      rowStatus === "on_leave"  ? "bg-blue-100 text-blue-700 border-blue-200"       :
                      "bg-slate-100 text-slate-500 border-gray-200"
                    }`}>
                      {isSundayLeave ? "Sunday Leave" : rowStatus === "on_leave" ? "On Leave" : rowStatus === "on_break" ? "On Break" : rowStatus}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center text-xs">
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold block uppercase">In</span>
                      <span className="font-mono font-semibold text-gray-800">{fmtTime(d.checkIn)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold block uppercase">Out</span>
                      <span className="font-mono font-semibold text-gray-800">{fmtTime(d.checkOut)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold block uppercase">Hours</span>
                      <span className="font-bold text-indigo-600">{d.hours}h</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* DESKTOP TABLE */}
          <div className="overflow-x-auto hidden md:block">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-slate-50">
                  {["Day", "Punch In", "Punch Out", "Hours Worked", "Status"].map((h) => (
                    <th key={h} className="px-3.5 sm:px-5 py-3 sm:py-4 text-left text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {safeReport.monthlyData.map((d, i) => {
                  const rowStatus = d.status || "absent";
                  const isSundayLeave = rowStatus === "on_leave" && isSundayDate(d.fullDate);
                  return (
                    <tr key={d.fullDate || i} className="transition-all hover:bg-slate-50">
                      <td className="px-3.5 sm:px-5 py-3 font-semibold text-gray-900 whitespace-nowrap">Day {d.date}</td>
                      <td className="px-3.5 sm:px-5 py-3 font-mono text-xs text-gray-700 whitespace-nowrap">{fmtTime(d.checkIn)}</td>
                      <td className="px-3.5 sm:px-5 py-3 font-mono text-xs text-gray-500 whitespace-nowrap">{fmtTime(d.checkOut)}</td>
                      <td className="px-3.5 sm:px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 sm:w-24 rounded-full bg-gray-100">
                            <div
                              className="h-1.5 rounded-full bg-indigo-500"
                              style={{ width: `${Math.min(100, (d.hours / 10) * 100)}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold text-gray-700">{d.hours}h</span>
                        </div>
                      </td>
                      <td className="px-3.5 sm:px-5 py-3">
                        <span className={`inline-flex rounded-full px-2.5 sm:px-3 py-1 text-[10px] font-bold capitalize border ${
                          isSundayLeave             ? "bg-red-100 text-red-700 border-red-200"         :
                          rowStatus === "present"   ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                          rowStatus === "late"      ? "bg-amber-100 text-amber-700 border-amber-200"     :
                          rowStatus === "on_break"  ? "bg-yellow-100 text-yellow-700 border-yellow-200"   :
                          rowStatus === "on_leave"  ? "bg-blue-100 text-blue-700 border-blue-200"       :
                          "bg-slate-100 text-slate-500 border-gray-200"
                        }`}>{isSundayLeave ? "Sunday Leave" : rowStatus === "on_leave" ? "On Leave" : rowStatus === "on_break" ? "On Break" : rowStatus}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Admin Report View (original) ─────────────────────────────────────────────
function AdminReportView({ filterType, startDate, endDate }) {
  const { user } = useAuthStore();
  const [reports,     setReports]     = useState([]);
  const [liveData,    setLiveData]    = useState([]);
  const [presentList, setPresentList] = useState([]);
  const [stats, setStats] = useState({
    totalEmployees: "—", todayPresent: "—", todayOnBreak: "—",
    todayAbsent: "—", pendingLeaves: "—", openTasks: "—",
  });
  const [loading, setLoading]   = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const prevCountRef = useRef(0);
  const [search, setSearch] = useState("");

  const loadAdminReport = useCallback(async () => {
    try {
      const data = await reportsAPI.getAdminStats();
      if (!data) return;
      setStats({
        totalEmployees: String(data.totalEmployees ?? "—"),
        todayPresent:   String(data.todayPresent   ?? "—"),
        todayOnBreak:   String(data.todayOnBreak   ?? "—"),
        todayAbsent:    String(data.todayAbsent    ?? "—"),
        pendingLeaves:  String(data.pendingLeaves  ?? "—"),
        openTasks:      String(data.openTasks      ?? "—"),
      });
      const attendance = unwrap(data.todayAttendance || data, "todayAttendance");
      setLiveData(attendance);
      const present = attendance.filter(
        (a) => a.checkIn && !a.checkOut && a.status !== "absent" && a.status !== "on_leave"
      );
      setPresentList(present.map(mapAttendanceRecord));
      const newCount = attendance.filter(
        (a) => a.checkIn && a.status !== "absent" && a.status !== "on_leave"
      ).length;
      if (newCount > prevCountRef.current) setLastSeen((n) => n + (newCount - prevCountRef.current));
      prevCountRef.current = newCount;
    } catch (e) { console.error("Admin report failed:", e); }
  }, []);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const filterParams = buildAttendanceFilter(filterType, startDate, endDate);
      const raw  = await attendanceAPI.getAllAttendance(filterParams);
      const rows = unwrap(raw, "attendance", "data", "records").map(mapAttendanceRecord);
      setReports(rows);
    } catch (e) {
      console.error("Attendance fetch failed:", e);
      setReports([]);
    } finally { setLoading(false); }
  }, [filterType, startDate, endDate]);

  useEffect(() => { loadAdminReport(); }, [loadAdminReport]);
  useEffect(() => { loadAttendance(); }, [loadAttendance]);
  useEffect(() => {
    const t1 = setInterval(loadAdminReport, 10_000);
    const t2 = setInterval(loadAttendance,  30_000);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, [loadAdminReport, loadAttendance]);
  useEffect(() => {
    const handler = () => { loadAdminReport(); loadAttendance(); };
    window.addEventListener("punch", handler);
    window.addEventListener("attendanceUpdate", handler);
    return () => {
      window.removeEventListener("punch", handler);
      window.removeEventListener("attendanceUpdate", handler);
    };
  }, [loadAdminReport, loadAttendance]);

  const handleStatusChange = async (recordId, newStatus) => {
    if (!recordId) return;
    setReports((prev) =>
      prev.map((item) =>
        item._raw?._id === recordId ? { ...item, status: newStatus } : item
      )
    );
    try {
      await attendanceAPI.updateAttendance(recordId, { status: newStatus });
      toast.success("Attendance status updated");
      window.dispatchEvent(new CustomEvent("attendanceUpdate"));
      await Promise.all([loadAdminReport(), loadAttendance()]);
    } catch (err) {
      console.error("Status update error:", err);
      toast.error(err?.message || "Failed to update status");
      loadAttendance();
    }
  };

  const handleExport = () => {
    const exportDate = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
    const headers = ["Date", "Employee ID", "Name", "Department", "Check In", "Check Out", "Hours", "Status"];
    const dataRows = filtered.map((r) => {
      const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
      return [
        r.date || (typeof r.rawDate === "string" ? r.rawDate.slice(0, 10) : ""),
        r.id || "",
        r.name || "",
        r.department || "",
        r.checkIn || "--",
        r.checkOut || "--",
        r.hours || "--",
        isSundayLeave ? "Sunday Leave" : (r.status || "Absent"),
      ];
    });
    downloadCsv(
      [
        ["Export Date", exportDate],
        ["Filter", filterType],
        ["Total Records", filtered.length],
        [],
        headers,
        ...dataRows,
      ],
      `attendance-${filterType}-${localTodayStr()}.csv`
    );
  };

  const filtered = reports.filter((r) => {
    const q = search.toLowerCase();
    return (r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || (r.department||"").toLowerCase().includes(q))
      && passesDateFilter(r, filterType, startDate, endDate);
  });

  const statCards = [
    { label: "Total Employees", value: stats.totalEmployees, sub: "",                                icon: Users,     bg: "bg-indigo-100 text-indigo-600"   },
    { label: "Present Today",   value: stats.todayPresent,   sub: `${stats.todayOnBreak} on break`, icon: UserCheck, bg: "bg-emerald-100 text-emerald-600" },
    { label: "Absent Today",    value: stats.todayAbsent,    sub: "",                                icon: Activity,  bg: "bg-red-100 text-red-600"         },
    { label: "Pending Leaves",  value: stats.pendingLeaves,  sub: `${stats.openTasks} open tasks`,  icon: Clock3,    bg: "bg-amber-100 text-amber-600"     },
  ];

  return (
    <div className="space-y-8">
      {/* STATS */}
      <section className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        {statCards.map(({ label, value, sub, icon, bg }) => (
          <StatCard key={label} label={label} value={value} sub={sub} icon={icon} bg={bg} />
        ))}
      </section>

      {/* PRESENT + LIVE FEED */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_1fr]">
        {/* Present Employees */}
        <div className="flex flex-col overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5">
            <div>
              <div className="flex items-center gap-2">
                <UserCheck size={20} className="text-emerald-500" />
                <h2 className="text-xl font-black text-gray-900">Present Now</h2>
              </div>
              <p className="mt-1 text-sm text-gray-400">{presentList.length} employee{presentList.length !== 1 ? "s" : ""} currently in</p>
            </div>
            <div className="flex gap-2">
              <span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {presentList.filter((r) => r._raw?.status === "working").length} working
              </span>
              <span className="flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                <Coffee size={10} />
                {presentList.filter((r) => r._raw?.status === "on_break").length} break
              </span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4" style={{ maxHeight: 440 }}>
            {presentList.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <UserCheck size={40} className="mb-3 text-gray-200" />
                <p className="font-semibold text-gray-400">No one is in yet</p>
                <p className="mt-1 text-xs text-gray-300">Employees appear here when they punch in</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {presentList.map((r, i) => {
                  const onBreak = r._raw?.status === "on_break";
                  return (
                    <div key={r.id || i} className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-slate-50 p-3 transition-all hover:bg-white hover:shadow-md">
                      <div className="relative shrink-0">
                        <Avatar name={r.name} />
                        <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${onBreak ? "bg-amber-400" : "bg-emerald-500"}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-900">{r.name}</p>
                        <p className="truncate text-xs text-gray-400">{r.department || r.id}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={`rounded-xl px-2 py-0.5 text-[10px] font-bold ${onBreak ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                          {onBreak ? "Break" : "Working"}
                        </span>
                        <p className="mt-1 text-[10px] text-gray-400">{r.checkIn}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Live Feed */}
        <div className="flex flex-col overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="relative shrink-0">
                <Radio size={20} className="text-indigo-500 sm:w-[22px] sm:h-[22px]" />
                <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 animate-pulse" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-black text-gray-900">Live Activity Feed</h2>
                <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-gray-400">Today's attendance · refreshes every 10s</p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {lastSeen > 0 && (
                <button onClick={() => setLastSeen(0)} className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white hover:bg-indigo-700">+{lastSeen} new</button>
              )}
              <span className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-100 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Live
              </span>
            </div>
          </div>
          <div className="flex-1 divide-y divide-gray-100 overflow-y-auto" style={{ maxHeight: 440 }}>
            {liveData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 sm:py-20 text-center">
                <Radio size={42} className="mb-4 text-gray-300" />
                <p className="font-semibold text-gray-500">No attendance yet today</p>
                <p className="mt-1 text-xs text-gray-400">Employees appear here when they punch in</p>
              </div>
            ) : (
              [...liveData].filter((a) => a.checkIn).sort((a, b) => new Date(b.checkIn) - new Date(a.checkIn)).map((item, i) => {
                const empName = item.employee?.name       || item.employeeName || "—";
                const empDept = item.employee?.department || item.department   || "—";
                const empId   = item.employeeId                                || "—";
                const late    = (item.status === "absent" || item.status === "on_leave")
                  ? false
                  : (typeof item.lateCutoffMinutes === "number" || item.statusOverridden)
                    ? Boolean(item.isLate)
                    : isLateCheckIn(item.checkIn);
                const isSundayLeave = item.status === "on_leave" && isSundayDate(item.date || item.checkIn);
                const statusKey = item.status === "working" && late ? "late" : item.status;
                const badge   = isSundayLeave
                  ? { label: "Sunday Leave", cls: "bg-red-100 text-red-700" }
                  : (STATUS_BADGE[statusKey] || STATUS_BADGE.absent);
                return (
                  <div key={item._id || i} className="flex items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-4 transition-all hover:bg-slate-50">
                    <div className="relative shrink-0">
                      <Avatar name={empName} />
                      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                        isSundayLeave              ? "bg-red-500"   :
                        item.status === "on_break" ? "bg-amber-400" :
                        item.status === "absent"   ? "bg-red-500"   :
                        item.status === "on_leave" ? "bg-purple-500":
                        item.checkOut              ? "bg-slate-400" :
                        "bg-emerald-500"
                      }`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-900">{empName}</p>
                      <p className="truncate text-xs text-gray-400">{empDept} · {empId}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <span className={`rounded-xl px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                        {item.status === "checked_out" && late && (
                          <span className="rounded-xl px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700">Late</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-bold text-gray-900">{fmtTime(item.checkIn)}</p>
                      {item.checkOut && <p className="text-[10px] text-gray-400">out {fmtTime(item.checkOut)}</p>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ATTENDANCE TABLE */}
      <div className="overflow-hidden rounded-2xl sm:rounded-[32px] border border-gray-200 bg-white/95 shadow-sm">
        <div className="flex flex-col gap-3.5 sm:gap-4 border-b border-gray-100 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg sm:text-2xl font-black text-gray-900">Attendance Report</h2>
            <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-gray-500">{`${filtered.length} record${filtered.length !== 1 ? "s" : ""} found`}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 w-full lg:w-auto">
            <div className="relative w-full lg:w-80">
              <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID, department…"
                className="w-full rounded-2xl border border-gray-200 bg-slate-50 py-2.5 sm:py-3 pl-11 pr-4 text-sm text-gray-700 outline-none transition-all focus:border-[#111827] focus:bg-white focus:shadow-lg" />
            </div>
            <button onClick={handleExport} className="flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-gray-900 px-5 py-2.5 sm:py-3 text-sm font-bold text-white shadow-lg transition-all hover:scale-[1.02] hover:shadow-2xl whitespace-nowrap">
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>
        {/* MOBILE CARDS */}
        <div className="divide-y divide-gray-100 block md:hidden">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-gray-400">No records for this period.</div>
          ) : (
            filtered.map((r, i) => (
              <div key={`${r.id}-m-${i}`} className="p-4 space-y-2.5 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={r.name} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900 truncate">{r.name}</p>
                      <p className="text-[11px] text-gray-500 truncate">{r.department} · {r.date || "—"}</p>
                    </div>
                  </div>
                  <span className="rounded-xl bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700 shrink-0">{r.id}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center text-xs">
                  <div><span className="text-[10px] text-gray-400 font-bold block uppercase">In</span><span className="font-mono font-semibold text-gray-800">{r.checkIn}</span></div>
                  <div><span className="text-[10px] text-gray-400 font-bold block uppercase">Out</span><span className="font-mono font-semibold text-gray-800">{r.checkOut}</span></div>
                  <div><span className="text-[10px] text-gray-400 font-bold block uppercase">Hours</span><span className="font-bold text-indigo-600">{r.hours}</span></div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">Status</span>
                  {(() => {
                    const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                    const statusCls = isSundayLeave
                      ? "bg-red-100 text-red-700 border-red-200"
                      : (TABLE_STATUS_STYLE[r.status] || "bg-slate-100 text-slate-500 border-gray-200");
                    return r._raw?._id ? (
                      <select
                        value={r.status}
                        onChange={(e) => handleStatusChange(r._raw._id, e.target.value)}
                        className={`rounded-xl border px-2.5 py-1 text-xs font-bold outline-none cursor-pointer ${statusCls}`}
                      >
                        <option value="Present" className="bg-white text-gray-800">Present</option>
                        <option value="Late" className="bg-white text-gray-800">Late</option>
                        <option value="On Break" className="bg-white text-gray-800">On Break</option>
                        <option value="On Leave" className="bg-white text-gray-800">{isSundayLeave ? "Sunday Leave" : "On Leave"}</option>
                        <option value="Absent" className="bg-white text-gray-800">Absent</option>
                      </select>
                    ) : (
                      <span className={`rounded-xl px-2.5 py-0.5 text-xs font-bold ${statusCls}`}>{isSundayLeave ? "Sunday Leave" : r.status}</span>
                    );
                  })()}
                </div>
              </div>
            ))
          )}
        </div>
        <div className="overflow-x-auto hidden md:block">
          <table className="min-w-[900px] w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-slate-50">
                {["Date","Employee ID","Name","Department","Check In","Check Out","Hours","Status"].map((h) => (
                  <th key={h} className="px-5 py-4 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={8} className="py-20 text-center text-sm text-gray-400">No records for this period.</td></tr>
              ) : (
                filtered.map((r, i) => (
                  <tr key={`${r.id}-${i}`} className="border-b border-gray-50 transition-all hover:bg-slate-50">
                    <td className="px-5 py-4 text-sm font-semibold text-gray-700">{r.date || "—"}</td>
                    <td className="px-5 py-4"><span className="rounded-xl bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700">{r.id}</span></td>
                    <td className="px-5 py-4"><div className="flex items-center gap-3"><Avatar name={r.name} /><span className="font-semibold text-gray-900">{r.name}</span></div></td>
                    <td className="px-5 py-4 text-gray-500">{r.department}</td>
                    <td className="px-5 py-4 font-semibold text-gray-700">{r.checkIn}</td>
                    <td className="px-5 py-4 font-semibold text-gray-700">{r.checkOut}</td>
                    <td className="px-5 py-4"><span className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-gray-700">{r.hours}</span></td>
                    <td className="px-5 py-4">
                      {(() => {
                        const isSundayLeave = r.status === "On Leave" && isSundayDate(r.date || r.rawDate);
                        const statusCls = isSundayLeave
                          ? "bg-red-100 text-red-700 border-red-200"
                          : (TABLE_STATUS_STYLE[r.status] || "bg-slate-100 text-slate-500 border-gray-200");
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Reports() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin" || user?.role === "manager" || user?.role === "superadmin";

  const [filterType, setFilterType] = useState("month");
  const [startDate,  setStartDate]  = useState("");
  const [endDate,    setEndDate]    = useState("");

  return (
    <DashboardLayout>
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100 p-1 sm:p-4 md:p-6">

        {/* HEADER */}
        <div className="mb-6 sm:mb-8 rounded-2xl sm:rounded-[34px] bg-gradient-to-r from-[#111827] via-[#1f2937] to-[#374151] p-5 sm:p-8 text-white shadow-2xl">
          <div className="flex flex-col gap-4 sm:gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black md:text-4xl">
                {isAdmin ? "Reports & Analytics" : "My Reports"}
              </h1>
              <p className="mt-1 sm:mt-2 text-xs sm:text-sm text-white/80">
                {isAdmin
                  ? "Live attendance, present employees and productivity overview"
                  : `Attendance, tasks and performance — ${user?.name || ""}`}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <div className="relative">
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="w-full sm:w-auto appearance-none rounded-2xl border border-white/10 bg-white/10 py-2.5 sm:py-3 pl-4 pr-10 text-sm font-semibold text-white backdrop-blur-md outline-none [&>option]:bg-gray-900 [&>option]:text-white"
                >
                  {isAdmin && <option value="today">Today</option>}
                  <option value="week">This Week</option>
                  <option value="month">This Month</option>
                  <option value="custom">Custom Range</option>
                </select>
                <ChevronDown size={14} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white/70" />
              </div>
              {filterType === "custom" && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                    className="w-full sm:w-auto rounded-2xl border border-white/10 bg-white/10 px-4 py-2.5 sm:py-3 text-sm text-white backdrop-blur-md outline-none" />
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                    className="w-full sm:w-auto rounded-2xl border border-white/10 bg-white/10 px-4 py-2.5 sm:py-3 text-sm text-white backdrop-blur-md outline-none" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ROLE-AWARE BODY */}
        {isAdmin
          ? <AdminReportView filterType={filterType} startDate={startDate} endDate={endDate} />
          : <EmployeeReportView filterType={filterType} startDate={startDate} endDate={endDate} />
        }

      </div>
    </DashboardLayout>
  );
}
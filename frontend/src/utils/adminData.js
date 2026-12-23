// src/utils/adminData.js
import { attendanceAPI, leaveAPI, taskAPI, workLogAPI } from "../services/api";

export const getLiveAttendance   = () => attendanceAPI.getAllAttendance();
export const getAttendanceReport = () => attendanceAPI.getAllAttendance();
export const getLeaveRequests    = () => leaveAPI.getAllLeaves();
export const approveLeaveRequest = (id, note = "") => leaveAPI.approveLeave(id, note);
export const rejectLeaveRequest  = (id, note = "") => leaveAPI.rejectLeave(id, note);

export const updateLeaveRequest = async (id, status, note = "") => {
  if (status === "Approved")      await leaveAPI.approveLeave(id, note);
  else if (status === "Rejected") await leaveAPI.rejectLeave(id, note);
  window.dispatchEvent(new CustomEvent("leaveUpdate"));
  return leaveAPI.getAllLeaves();
};

export const onLeaveUpdate = (cb) => {
  window.addEventListener("leaveUpdate", cb);
  return () => window.removeEventListener("leaveUpdate", cb);
};

export const getWorkTasks = () => workLogAPI.getAllLogs();
export const getAllTasks   = () => taskAPI.getAllTasks();

// ── STATUS MAP ────────────────────────────────────────────────────────────────
// Attendance schema status enum: working | on_break | checked_out | absent | on_leave
const STATUS_MAP = {
  working:     "Present",
  on_break:    "On Break",
  checked_out: "Present",
  absent:      "Absent",
  on_leave:    "On Leave",
};

// ── getCompletedHours ────────────────────────────────────────────────────────
export const getCompletedHours = (r, nowTime = new Date()) => {
  const raw = r?._raw || r || {};
  const checkInVal = raw.checkIn || r?.checkIn;
  const checkOutVal = raw.checkOut || r?.checkOut;

  const hasCheckIn = Boolean(checkInVal && checkInVal !== "—");
  const hasCheckOut = Boolean(checkOutVal && checkOutVal !== "—");

  if (!hasCheckIn) {
    return {
      display: "—",
      fullText: "No hours recorded today",
      statusLabel: "Not Checked In",
      isActive: false,
      breakText: null,
      hours: 0,
      mins: 0,
    };
  }

  let totalSec = 0;
  let isActive = false;

  if (hasCheckOut) {
    if (typeof raw.workSeconds === "number" && raw.workSeconds > 0) {
      totalSec = raw.workSeconds;
    } else if (typeof raw.totalHours === "number" && raw.totalHours > 0) {
      totalSec = Math.round(raw.totalHours * 3600);
    } else if (raw.checkIn && raw.checkOut) {
      const start = new Date(raw.checkIn).getTime();
      const end = new Date(raw.checkOut).getTime();
      if (!isNaN(start) && !isNaN(end) && end >= start) {
        totalSec = Math.max(0, Math.floor((end - start) / 1000) - (raw.breakSeconds || 0));
      }
    }
  } else {
    // Checked in, but not checked out yet -> Active live work
    isActive = true;
    if (raw.checkIn) {
      const start = new Date(raw.checkIn).getTime();
      const nowMs = (nowTime instanceof Date ? nowTime : new Date(nowTime)).getTime();
      if (!isNaN(start) && nowMs >= start) {
        totalSec = Math.max(0, Math.floor((nowMs - start) / 1000) - (raw.breakSeconds || 0));
      }
    } else if (typeof raw.totalHours === "number" && raw.totalHours > 0) {
      totalSec = Math.round(raw.totalHours * 3600);
    }
  }

  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);

  const display = `${hours}h ${mins}m`;
  const fullText = `${hours} hr${hours !== 1 ? "s" : ""} ${mins} min${mins !== 1 ? "s" : ""} completed`;

  const statusLabel = isActive
    ? (raw.status === "on_break" || r?.status === "On Break" ? "On Break (Live)" : "In Progress (Live)")
    : "Completed";

  const breakSec = raw.breakSeconds || 0;
  const breakText = breakSec > 0 ? `${Math.floor(breakSec / 60)} mins` : null;

  return {
    display,
    fullText,
    statusLabel,
    isActive,
    breakText,
    hours,
    mins,
  };
};

// ── mapAttendanceRecord ───────────────────────────────────────────────────────
// Handles two backend shapes:
//
// Shape A — populated (backend does .populate('employee')):
//   { employee: { name, department, employeeId, avatar }, employeeId, checkIn, ... }
//
// Shape B — flat (backend does NOT populate):
//   { employeeId, employeeName, department, checkIn, ... }
//
// Attendance schema stores employeeId as a denormalized String at top level.
// employee.name / employee.department only exist when populate('employee') is used.
export const isLateCheckIn = (checkIn, cutoffMinutes = 10 * 60) => {
  if (!checkIn || checkIn === "—") return false;
  const d = new Date(checkIn);
  if (Number.isNaN(d.getTime())) return false;
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const totalMinutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return totalMinutes > cutoffMinutes;
};

export const mapAttendanceRecord = (r) => {
  const empObj = r.employee && typeof r.employee === "object" ? r.employee : {};

  const name       = empObj.name       || r.employeeName  || r.name       || "—";
  const department = empObj.department || r.department                    || "—";
  // employeeId is stored as String on the Attendance doc itself (denormalized)
  const empId      = r.employeeId      || empObj.employeeId               || "—";
  const avatar     = empObj.avatarUrl  || empObj.avatar   || r.avatarUrl  || r.avatar || null;

  // Respect backend-normalized late status (WorkingHours + manual overrides); fallback to 10:00 AM IST
  let displayStatus = STATUS_MAP[r.status] || "Absent";
  let late = false;
  if (displayStatus !== "Absent" && displayStatus !== "On Leave") {
    if (typeof r.lateCutoffMinutes === "number" || r.statusOverridden) {
      late = Boolean(r.isLate);
    } else {
      late = r.checkIn ? isLateCheckIn(r.checkIn) : Boolean(r.isLate);
    }
  }
  if (late && displayStatus === "Present") displayStatus = "Late";

  const completed = getCompletedHours(r, new Date());

  return {
    id:         empId,
    name,
    department,
    avatar,
    avatarUrl:  avatar,

    checkIn:    r.checkIn  ? new Date(r.checkIn).toLocaleTimeString("en-IN",  { hour: "2-digit", minute: "2-digit" }) : "—",
    checkOut:   r.checkOut ? new Date(r.checkOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—",
    // Clean formatted hours completed
    hours:      completed.display,
    hoursCompleted: completed.fullText,
    status:     displayStatus,

    // ✅ rawDate: prefer r.date (YYYY-MM-DD string from schema) for TZ-safe filtering
    date:       r.date || null,
    rawDate:    r.date || r.checkIn || r.createdAt || null,

    isLate:     late,
    _raw:       r,
  };
};

// ── mapLeave ──────────────────────────────────────────────────────────────────
const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ") : "—";

export const mapLeave = (l) => ({
  id:         l._id,
  employee:   l.employee?.name || l.employeeName || "—",
  employeeId: l.employee?.employeeId || l.employeeId || "—",
  department: l.employee?.department || "—",
  type:       cap(l.type),
  from:       l.startDate ? new Date(l.startDate).toLocaleDateString("en-IN") : "—",
  to:         l.endDate   ? new Date(l.endDate).toLocaleDateString("en-IN")   : "—",
  days:       l.days,
  reason:     l.reason,
  status:     cap(l.status),
  _raw:       l,
});
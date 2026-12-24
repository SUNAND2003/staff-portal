const Attendance = require('../models/Attendance');
const Punch      = require('../models/Punch');
const Leave      = require('../models/Leave');
const Task       = require('../models/Task');
const WorkLog    = require('../models/WorkLog');
const User       = require('../models/User');
const WorkingHours = require('../models/WorkingHours');
const { getDatesInMonth, getWeekRange, toDateStr, isLateCheckIn, getLateCutoffMinutes } = require('../utils/dateHelpers');
const { ensureSundayLeaveForEmployee, ensureSundayLeaveForAllEmployees } = require('../utils/sundayLeave');

const isRecordPresent = (r) =>
  Boolean(r.checkIn) && r.status !== 'absent' && r.status !== 'on_leave';

const isRecordLate = (r, cutoffMinutes = 10 * 60) => {
  if (r.status === 'absent' || r.status === 'on_leave') return false;
  if (r.checkIn) {
    return isLateCheckIn(r.checkIn, cutoffMinutes) && !(r.statusOverridden && !r.isLate);
  }
  return Boolean(r.isLate);
};

// ─── GET /api/reports  ────────────────────────────────────────────────────────
// Query: filter=today|week|month|custom, from, to, employeeId
exports.getReport = async (req, res) => {
  try {
    const { filter = 'month', from, to, employeeId } = req.query;

    let startDate, endDate;
    const now = new Date();

    if (filter === 'today') {
      startDate = endDate = toDateStr(now);
    } else if (filter === 'week') {
      const range = getWeekRange(now);
      startDate = range.start;
      endDate   = range.end;
    } else if (filter === 'custom' && from && to) {
      startDate = from;
      endDate   = to;
    } else {
      // Default: current month in IST
      const [yStr, mStr] = toDateStr(now).split('-');
      const m = parseInt(mStr, 10);
      const y = parseInt(yStr, 10);
      startDate = `${y}-${String(m).padStart(2, '0')}-01`;
      endDate   = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;
    }

    const empFilter = {};
    if (req.user.role === 'employee') {
      empFilter.employee = req.user._id;
      await ensureSundayLeaveForEmployee(req.user._id, req.user.employeeId, startDate, endDate);
    } else if (employeeId) {
      empFilter.employee = employeeId;
      await ensureSundayLeaveForEmployee(employeeId, null, startDate, endDate);
    } else {
      await ensureSundayLeaveForAllEmployees(startDate, endDate);
    }

    const attendanceFilter = { ...empFilter, date: { $gte: startDate, $lte: endDate } };

    const [rawAttendance, punches, leaves, tasks, workLogs, config] = await Promise.all([
      Attendance.find(attendanceFilter).sort({ date: 1 }).lean(),
      Punch.find({
        ...empFilter,
        date: { $gte: startDate, $lte: endDate },
        action: { $in: ['Punch In', 'Punch Out'] },
      }).sort({ timestamp: 1 }).lean(),
      Leave.find({
        ...(empFilter.employee ? { employee: empFilter.employee } : {}),
        status: { $in: ['approved', 'pending'] },
        startDate: { $lte: new Date(endDate) },
        endDate:   { $gte: new Date(startDate) },
      }),
      Task.find(req.user.role === 'employee' ? { assignedTo: req.user._id } : empFilter.employee ? { assignedTo: empFilter.employee } : {})
          .select('status priority completedAt dueDate'),
      WorkLog.find(attendanceFilter).sort({ date: 1 }),
      WorkingHours.findOne().lean().catch(() => null),
    ]);
    const cutoffMinutes = getLateCutoffMinutes(config);

    // Fallback map from Punch collection in case an Attendance doc is missing checkIn/checkOut
    const punchInMap = new Map();
    const punchOutMap = new Map();
    for (const p of punches) {
      const key = `${String(p.employee)}_${p.date}`;
      if (p.action === 'Punch In' && !punchInMap.has(key)) {
        punchInMap.set(key, p.timestamp);
      } else if (p.action === 'Punch Out') {
        punchOutMap.set(key, p.timestamp);
      }
    }

    const todayIst = toDateStr(now);
    const attendance = rawAttendance.map((r) => {
      const key = `${String(r.employee)}_${r.date}`;
      const isMarkedOff = r.status === 'absent' || r.status === 'on_leave';
      const checkIn = r.checkIn || (!isMarkedOff ? punchInMap.get(key) || null : null);
      const checkOut = r.checkOut || (!isMarkedOff ? punchOutMap.get(key) || null : null);
      let totalHours = r.totalHours || 0;
      if (checkIn && !checkOut && r.date === todayIst && totalHours === 0) {
        const elapsedSec = Math.max(0, Math.floor((now.getTime() - new Date(checkIn).getTime()) / 1000) - (r.breakSeconds || 0));
        totalHours = Math.round((elapsedSec / 3600) * 100) / 100;
      }
      return {
        ...r,
        checkIn,
        checkOut,
        totalHours,
      };
    });

    // ── Attendance stats ──
    const presentDays = attendance.filter(isRecordPresent).length;
    const onLeaveAttendanceDays = attendance.filter((r) => r.status === 'on_leave').length;
    const absentDays  = attendance.filter((r) => r.status === 'absent' || (!r.checkIn && r.status !== 'on_leave')).length;
    const lateDays    = attendance.filter((r) => isRecordLate(r, cutoffMinutes)).length;
    const totalHours  = attendance.reduce((s, r) => s + (r.totalHours || 0), 0);
    const totalBreak  = attendance.reduce((s, r) => s + (r.breakSeconds || 0), 0) / 3600;
    const workingDays = Math.max(0, attendance.length - onLeaveAttendanceDays);
    const leaveRequestDays = leaves.reduce((s, l) => s + l.days, 0);

    // ── Task stats ──
    const taskStats = {
      total:      tasks.length,
      completed:  tasks.filter((t) => t.status === 'completed').length,
      inProgress: tasks.filter((t) => t.status === 'in_progress' || t.status === 'in-progress').length,
      pending:    tasks.filter((t) => t.status === 'pending').length,
      onHold:     tasks.filter((t) => t.status === 'on_hold' || t.status === 'on-hold' || t.status === 'hold').length,
    };

    // ── Weekly chart data ──
    const weekDays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const weeklyData = weekDays.map((day, i) => {
      const dayRecords = attendance.filter((r) => {
        const d = new Date(r.date);
        return d.getDay() === (i + 1) % 7;
      });
      const avgWork  = dayRecords.length
        ? dayRecords.reduce((s, r) => s + (r.totalHours || 0), 0) / dayRecords.length
        : 0;
      const avgBreak = dayRecords.length
        ? dayRecords.reduce((s, r) => s + (r.breakSeconds || 0) / 3600, 0) / dayRecords.length
        : 0;
      return { day, work: Math.round(avgWork * 10) / 10, break: Math.round(avgBreak * 100) / 100, target: 8 };
    });

    // ── Monthly chart data ──
    const monthlyData = attendance.map((r) => {
      const late = isRecordLate(r, cutoffMinutes);
      let status;
      if (r.status === 'on_leave') status = 'on_leave';
      else if (r.status === 'absent' || !r.checkIn) status = 'absent';
      else if (r.status === 'on_break') status = 'on_break';
      else status = late ? 'late' : 'present';

      return {
        date:   parseInt(r.date.split('-')[2]),
        fullDate: r.date,
        hours:  Math.round((r.totalHours || 0) * 10) / 10,
        status,
        checkIn: r.checkIn || null,
        checkOut: r.checkOut || null,
        rawStatus: r.status,
        isLate: late,
        lateCutoffMinutes: cutoffMinutes,
        statusOverridden: Boolean(r.statusOverridden),
      };
    });

    res.json({
      filter, startDate, endDate,
      totalDays:         attendance.length,
      workingDays,
      presentDays,
      absentDays,
      lateDays,
      totalHours:        Math.round(totalHours * 10) / 10,
      avgHours:          presentDays > 0 ? Math.round((totalHours / presentDays) * 10) / 10 : 0,
      totalBreak:        Math.round(totalBreak * 10) / 10,
      attendancePercent: workingDays > 0 ? Math.min(100, Math.round((presentDays / workingDays) * 100)) : 0,
      leaveDays:         Math.max(leaveRequestDays, onLeaveAttendanceDays),
      lateCutoffMinutes: cutoffMinutes,
      taskStats,
      weeklyData,
      monthlyData,
    });
  } catch (err) {
    console.error('Reports error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── GET /api/reports/admin  (admin/manager – full team report) ───────────────
exports.getAdminReport = async (req, res) => {
  try {
    const today = toDateStr(new Date());
    await ensureSundayLeaveForAllEmployees(today, today);

    const [totalEmployees, rawTodayAttendance, pendingLeaves, openTasks, config] = await Promise.all([
      User.countDocuments({ role: { $nin: ['admin', 'superadmin'] }, status: 'active' }),
      Attendance.find({ date: today }).populate('employee', 'name department role').lean(),
      Leave.countDocuments({ status: 'pending' }),
      Task.countDocuments({ status: { $in: ['pending', 'in_progress', 'in-progress', 'on_hold', 'on-hold', 'hold'] } }),
      WorkingHours.findOne().lean().catch(() => null),
    ]);
    const cutoffMinutes = getLateCutoffMinutes(config);

    const todayAttendance = rawTodayAttendance
      .filter((a) => a.employee && a.employee.role !== 'admin' && a.employee.role !== 'superadmin')
      .map((a) => ({
        ...a,
        isLate: isRecordLate(a, cutoffMinutes),
        lateCutoffMinutes: cutoffMinutes,
      }));

    const present  = todayAttendance.filter(isRecordPresent).length;
    const onBreak  = todayAttendance.filter((a) => a.status === 'on_break').length;
    const onLeave  = todayAttendance.filter((a) => a.status === 'on_leave').length;
    const absent   = Math.max(0, totalEmployees - present - onLeave);

    res.json({
      totalEmployees,
      todayPresent:  present,
      todayAbsent:   absent,
      todayOnBreak:  onBreak,
      pendingLeaves,
      openTasks,
      lateCutoffMinutes: cutoffMinutes,
      todayAttendance,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};
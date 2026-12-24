const Attendance = require('../models/Attendance');
const WorkingHours = require('../models/WorkingHours');
const { todayStr, toDateStr, isLateCheckIn, getLateCutoffMinutes, isSundayDateStr } = require('../utils/dateHelpers');
const { ensureSundayLeaveForEmployee, ensureSundayLeaveForAllEmployees } = require('../utils/sundayLeave');

const resolveRecordLate = (r, cutoffMinutes) => {
  if (r.status === 'absent' || r.status === 'on_leave') return false;
  if (r.checkIn) {
    return isLateCheckIn(r.checkIn, cutoffMinutes) && !(r.statusOverridden && !r.isLate);
  }
  return Boolean(r.isLate);
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const getTodayRecord = async (employeeId) => {
  return Attendance.findOne({ employee: employeeId, date: todayStr() });
};

const calcWorkSeconds = (checkIn, checkOut, breaks) => {
  const total = (checkOut - checkIn) / 1000;
  const breakSecs = breaks.reduce((sum, b) => {
    if (b.start && b.end) sum += (b.end - b.start) / 1000;
    return sum;
  }, 0);
  return Math.floor(Math.max(0, total - breakSecs));
};

// ─── POST /api/attendance/checkin ─────────────────────────────────────────────
exports.checkIn = async (req, res) => {
  try {
    if (req.user && req.user.role === 'admin') {
      return res.status(403).json({ message: 'Attendance punch is only enabled for employees. Admins do not punch.' });
    }
    const today = todayStr();
    if (isSundayDateStr(today)) {
      return res.status(400).json({ message: 'Today is Sunday (Weekly Leave). Attendance punch is disabled on Sundays.' });
    }
    let record = await getTodayRecord(req.user._id);

    if (record && record.checkIn) {
      return res.status(400).json({ message: 'Already checked in today.' });
    }

    const now = new Date();
    const config = await WorkingHours.findOne().lean().catch(() => null);
    const cutoffMinutes = getLateCutoffMinutes(config);
    const isLate = isLateCheckIn(now, cutoffMinutes);

    if (record) {
      record.checkIn = now;
      record.status  = 'working';
      record.isLate  = isLate;
      record.statusOverridden = false;
    } else {
      record = new Attendance({
        employee:   req.user._id,
        employeeId: req.user.employeeId,
        date:       today,
        checkIn:    now,
        status:     'working',
        isLate,
        statusOverridden: false,
      });
    }

    await record.save();
    res.json({ checkInTime: now, status: 'working', isLate, record });
  } catch (err) {
    console.error('CheckIn error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── POST /api/attendance/checkout ────────────────────────────────────────────
exports.checkOut = async (req, res) => {
  try {
    if (req.user && req.user.role === 'admin') {
      return res.status(403).json({ message: 'Attendance punch is only enabled for employees. Admins do not punch.' });
    }
    const record = await getTodayRecord(req.user._id);

    if (!record || !record.checkIn) {
      return res.status(400).json({ message: 'Not checked in today.' });
    }
    if (record.checkOut) {
      return res.status(400).json({ message: 'Already checked out.' });
    }

    // Close any open break
    if (record.status === 'on_break') {
      const openBreak = record.breaks.find((b) => !b.end);
      if (openBreak) {
        openBreak.end = new Date();
        openBreak.durationSeconds = Math.floor((openBreak.end - openBreak.start) / 1000);
      }
    }

    const now = new Date();
    record.checkOut     = now;
    record.status       = 'checked_out';
    record.workSeconds  = Math.floor(calcWorkSeconds(record.checkIn, now, record.breaks));
    record.breakSeconds = record.breaks.reduce((s, b) => s + (b.durationSeconds || 0), 0);
    record.totalHours   = Math.round((record.workSeconds / 3600) * 100) / 100;

    await record.save();
    res.json({ checkOutTime: now, status: 'checked_out', record });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── POST /api/attendance/break/start ─────────────────────────────────────────
exports.breakStart = async (req, res) => {
  try {
    if (req.user && req.user.role === 'admin') {
      return res.status(403).json({ message: 'Attendance punch is only enabled for employees. Admins do not punch.' });
    }
    const record = await getTodayRecord(req.user._id);

    if (!record || !record.checkIn || record.checkOut) {
      return res.status(400).json({ message: 'Not currently working.' });
    }
    if (record.status === 'on_break') {
      return res.status(400).json({ message: 'Already on break.' });
    }

    const now = new Date();
    record.breaks.push({ start: now });
    record.status = 'on_break';
    await record.save();

    res.json({ breakStartTime: now, status: 'on_break' });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── POST /api/attendance/break/end ───────────────────────────────────────────
exports.breakEnd = async (req, res) => {
  try {
    if (req.user && req.user.role === 'admin') {
      return res.status(403).json({ message: 'Attendance punch is only enabled for employees. Admins do not punch.' });
    }
    const record = await getTodayRecord(req.user._id);

    if (!record || record.status !== 'on_break') {
      return res.status(400).json({ message: 'Not on break.' });
    }

    const now = new Date();
    const openBreak = record.breaks.find((b) => !b.end);
    if (openBreak) {
      openBreak.end = now;
      openBreak.durationSeconds = Math.floor((now - openBreak.start) / 1000);
    }

    record.status = 'working';
    await record.save();

    res.json({ breakEndTime: now, status: 'working' });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── GET /api/attendance/today ────────────────────────────────────────────────
exports.getToday = async (req, res) => {
  try {
    const today = todayStr();
    if (isSundayDateStr(today) && req.user?.role !== 'admin' && req.user?.role !== 'superadmin') {
      await ensureSundayLeaveForEmployee(req.user._id, req.user.employeeId, today, today);
    }
    const record = await getTodayRecord(req.user._id);
    res.json(record || { status: isSundayDateStr(today) ? 'on_leave' : 'absent', date: today });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── GET /api/attendance/my ───────────────────────────────────────────────────
exports.getMyAttendance = async (req, res) => {
  try {
    const { month, year, from, to } = req.query;

    let startDate, endDate;

    if (from && to) {
      startDate = from;
      endDate   = to;
    } else {
      const m = parseInt(month) || new Date().getMonth() + 1;
      const y = parseInt(year)  || new Date().getFullYear();
      startDate = `${y}-${String(m).padStart(2, '0')}-01`;
      endDate   = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;
    }

    if (req.user?.role !== 'admin' && req.user?.role !== 'superadmin') {
      await ensureSundayLeaveForEmployee(req.user._id, req.user.employeeId, startDate, endDate);
    }

    const [records, config] = await Promise.all([
      Attendance.find({
        employee: req.user._id,
        date: { $gte: startDate, $lte: endDate },
      }).sort({ date: 1 }).lean(),
      WorkingHours.findOne().lean().catch(() => null),
    ]);
    const cutoffMinutes = getLateCutoffMinutes(config);
    const normalized = records.map((r) => ({
      ...r,
      isLate: resolveRecordLate(r, cutoffMinutes),
      lateCutoffMinutes: cutoffMinutes,
    }));

    res.json({ records: normalized, startDate, endDate });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── GET /api/attendance/all  (admin/manager) ─────────────────────────────────
exports.getAllAttendance = async (req, res) => {
  try {
    const { date, from, to, department, employeeId } = req.query;
    const filter = {};
    let rangeStart, rangeEnd;

    if (date) {
      filter.date = date;
      rangeStart = rangeEnd = date;
    } else if (from && to) {
      filter.date = { $gte: from, $lte: to };
      rangeStart = from;
      rangeEnd = to;
    } else {
      const today = todayStr();
      filter.date = today;
      rangeStart = rangeEnd = today;
    }

    await ensureSundayLeaveForAllEmployees(rangeStart, rangeEnd);

    const [records, config] = await Promise.all([
      Attendance.find(filter)
        .populate('employee', 'name employeeId department designation avatar role status')
        .sort({ checkIn: -1 })
        .lean(),
      WorkingHours.findOne().lean().catch(() => null),
    ]);
    const cutoffMinutes = getLateCutoffMinutes(config);

    // Strictly filter out admins/superadmins — attendance is only for employees
    const filtered = records
      .filter((r) => {
        if (!r.employee) return false;
        if (r.employee.role === 'admin' || r.employee.role === 'superadmin') return false;
        if (department && r.employee.department !== department) return false;
        if (
          employeeId &&
          r.employee.employeeId !== employeeId &&
          String(r.employee._id) !== String(employeeId)
        ) {
          return false;
        }
        return true;
      })
      .map((r) => ({
        ...r,
        isLate: resolveRecordLate(r, cutoffMinutes),
        lateCutoffMinutes: cutoffMinutes,
      }));

    res.json(filtered);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── GET /api/attendance/report ───────────────────────────────────────────────
exports.getReport = async (req, res) => {
  try {
    const { month, year, employeeId } = req.query;
    const m = parseInt(month) || new Date().getMonth() + 1;
    const y = parseInt(year)  || new Date().getFullYear();

    const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
    const endDate   = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;

    const filter = {
      date: { $gte: startDate, $lte: endDate },
    };

    // Employee can only see their own; admin can specify
    if (req.user.role === 'employee') {
      filter.employee = req.user._id;
      await ensureSundayLeaveForEmployee(req.user._id, req.user.employeeId, startDate, endDate);
    } else if (employeeId) {
      filter.employee = employeeId;
      await ensureSundayLeaveForEmployee(employeeId, null, startDate, endDate);
    } else {
      await ensureSundayLeaveForAllEmployees(startDate, endDate);
    }

    const [records, config] = await Promise.all([
      Attendance.find(filter).sort({ date: 1 }).lean(),
      WorkingHours.findOne().lean().catch(() => null),
    ]);
    const cutoffMinutes = getLateCutoffMinutes(config);

    const present  = records.filter((r) => r.checkIn && r.status !== 'absent' && r.status !== 'on_leave').length;
    const absent   = records.filter((r) => r.status === 'absent' || (!r.checkIn && r.status !== 'on_leave')).length;
    const onLeave  = records.filter((r) => r.status === 'on_leave').length;
    const late     = records.filter((r) => resolveRecordLate(r, cutoffMinutes)).length;
    const totalHrs = records.reduce((s, r) => s + r.totalHours, 0);

    res.json({
      month: m, year: y, startDate, endDate,
      totalDays: records.length,
      presentDays: present,
      absentDays: absent,
      onLeaveDays: onLeave,
      lateDays: late,
      totalHours: Math.round(totalHrs * 10) / 10,
      avgHours: present > 0 ? Math.round((totalHrs / present) * 10) / 10 : 0,
      attendancePercent: records.length > 0 ? Math.round((present / records.length) * 100) : 0,
      records,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── PATCH /api/attendance/:id  (admin/manager update) ────────────────────────
exports.updateAttendance = async (req, res) => {
  try {
    const record = await Attendance.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Attendance record not found.' });

    const { status, checkIn, checkOut, isLate, totalHours, notes } = req.body;
    if (status !== undefined) {
      const map = {
        present: 'working',
        working: 'working',
        late: 'working',
        on_break: 'on_break',
        break: 'on_break',
        checked_out: 'checked_out',
        absent: 'absent',
        on_leave: 'on_leave',
        leave: 'on_leave',
      };
      const norm = String(status).toLowerCase().trim().replace(/[-\s]+/g, '_');
      if ((norm === 'present' || norm === 'late') && record.checkOut) {
        record.status = 'checked_out';
      } else {
        record.status = map[norm] || record.status;
      }
      if (norm === 'late') {
        record.isLate = true;
      } else if (norm === 'present' || norm === 'working' || norm === 'absent' || norm === 'on_leave') {
        record.isLate = false;
      }
      record.statusOverridden = true;
    }
    if (checkIn !== undefined) record.checkIn = checkIn ? new Date(checkIn) : null;
    if (checkOut !== undefined) record.checkOut = checkOut ? new Date(checkOut) : null;
    if (isLate !== undefined) {
      record.isLate = Boolean(isLate);
      record.statusOverridden = true;
    }
    if (totalHours !== undefined) record.totalHours = Number(totalHours);
    if (notes !== undefined) record.notes = String(notes);

    if (record.status === 'working' && !record.checkIn) {
      record.checkIn = new Date();
    }

    await record.save();
    const updated = await Attendance.findById(record._id)
      .populate('employee', 'name employeeId department designation avatar role status');
    res.json(updated);
  } catch (err) {
    console.error('Update attendance error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const { getSundaysInRange, todayStr } = require('./dateHelpers');

const SUNDAY_LEAVE_NOTE = 'Sunday Weekly Leave';

/**
 * Ensure all Sundays in [startDate, min(endDate, today)] have an `on_leave`
 * Attendance record for a single employee (unless already checked in or set).
 */
async function ensureSundayLeaveForEmployee(employeeObjectId, employeeId, startDate, endDate) {
  if (!employeeObjectId) return;
  const sundays = getSundaysInRange(startDate, endDate, todayStr());
  if (sundays.length === 0) return;

  const ops = sundays.map((date) => ({
    updateOne: {
      filter: { employee: employeeObjectId, date },
      update: {
        $setOnInsert: {
          employee: employeeObjectId,
          employeeId: employeeId || undefined,
          date,
          status: 'on_leave',
          isLate: false,
          notes: SUNDAY_LEAVE_NOTE,
        },
      },
      upsert: true,
    },
  }));

  await Attendance.bulkWrite(ops, { ordered: false });

  // Upgrade any auto-created 'absent' Sunday records (without checkIn) to 'on_leave'
  await Attendance.updateMany(
    {
      employee: employeeObjectId,
      date: { $in: sundays },
      status: 'absent',
      checkIn: null,
    },
    {
      $set: {
        status: 'on_leave',
        notes: SUNDAY_LEAVE_NOTE,
      },
    }
  );
}

/**
 * Ensure all Sundays in [startDate, min(endDate, today)] have an `on_leave`
 * Attendance record for all active non-admin employees.
 */
async function ensureSundayLeaveForAllEmployees(startDate, endDate) {
  const sundays = getSundaysInRange(startDate, endDate, todayStr());
  if (sundays.length === 0) return;

  const employees = await User.find({
    role: { $nin: ['admin', 'superadmin'] },
    status: 'active',
  })
    .select('_id employeeId')
    .lean();

  if (!employees.length) return;

  const ops = [];
  for (const emp of employees) {
    for (const date of sundays) {
      ops.push({
        updateOne: {
          filter: { employee: emp._id, date },
          update: {
            $setOnInsert: {
              employee: emp._id,
              employeeId: emp.employeeId || undefined,
              date,
              status: 'on_leave',
              isLate: false,
              notes: SUNDAY_LEAVE_NOTE,
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (ops.length > 0) {
    await Attendance.bulkWrite(ops, { ordered: false });
  }

  await Attendance.updateMany(
    {
      employee: { $in: employees.map((e) => e._id) },
      date: { $in: sundays },
      status: 'absent',
      checkIn: null,
    },
    {
      $set: {
        status: 'on_leave',
        notes: SUNDAY_LEAVE_NOTE,
      },
    }
  );
}

module.exports = {
  SUNDAY_LEAVE_NOTE,
  ensureSundayLeaveForEmployee,
  ensureSundayLeaveForAllEmployees,
};

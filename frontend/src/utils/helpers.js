export const formatTime = (seconds) => {
  const total = Math.floor(Math.max(0, Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
};

export const formatHours = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

export const formatTimeFromDate = (date) => {
  if (!date) return '--:--';
  const d = new Date(date);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
};

export const formatDate = (date) => {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

export const formatFullDate = (date) => {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
};

export const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

export const getInitials = (name) => {
  if (!name) return 'U';
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
};

export const getAvatarColor = (name, colors) => {
  if (!name || !colors) return colors?.[0] || '';
  const idx = name.charCodeAt(0) % colors.length;
  return colors[idx];
};

export const getAvatarUrl = (avatarUrl) => {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  const trimmed = avatarUrl.trim();
  if (
    !trimmed ||
    trimmed === 'null' ||
    trimmed === 'undefined' ||
    trimmed === '""' ||
    /^\d+$/.test(trimmed)
  ) {
    return null;
  }
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
    const rawApiUrl =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
      'https://hexa-staff-portal-backend.onrender.com/api';
    const backendOrigin = rawApiUrl.replace(/\/api\/?$/, '');
    const cleanPath = trimmed.startsWith('/') ? trimmed : '/' + trimmed;
    return `${backendOrigin}${cleanPath}`;
  }
  return trimmed;
};

export const calculatePercentage = (value, total) => {
  if (!total) return 0;
  return Math.round((value / total) * 100);
};

export const isLateArrival = (checkInTime, expectedTime = '09:00') => {
  if (!checkInTime) return false;
  const [eh, em] = expectedTime.split(':').map(Number);
  const d = new Date(checkInTime);
  const checkInMinutes = d.getHours() * 60 + d.getMinutes();
  const expectedMinutes = eh * 60 + em;
  return checkInMinutes > expectedMinutes + 10;
};

export const getDaysBetween = (start, end) => {
  const s = new Date(start);
  const e = new Date(end);
  const diff = Math.abs(e - s);
  return Math.ceil(diff / (1000 * 60 * 60 * 24)) + 1;
};

export const getWeekDates = (date = new Date()) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  const week = [];
  for (let i = 0; i < 7; i++) {
    const current = new Date(monday);
    current.setDate(monday.getDate() + i);
    week.push(current);
  }
  return week;
};

export const getMonthDates = (year, month) => {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1));
};

export const truncate = (str, n = 30) => {
  if (!str) return '';
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
};

export const classNames = (...classes) => classes.filter(Boolean).join(' ');

export const generateId = () => Math.random().toString(36).slice(2, 10);

export const mockDelay = (ms = 800) => new Promise((res) => setTimeout(res, ms));

export const WORKING_HOURS_TARGET = 8 * 3600; // 8 hours in seconds

export const getProductivityScore = (workedSeconds) => {
  const ratio = workedSeconds / WORKING_HOURS_TARGET;
  if (ratio >= 1) return 100;
  return Math.round(ratio * 100);
};

export const getStatusLabel = (status) => {
  const labels = {
    idle: 'Not Started',
    working: 'Working',
    on_break: 'On Break',
    checked_out: 'Checked Out',
    present: 'Present',
    absent: 'Absent',
    late: 'Late',
    on_leave: 'On Leave',
    half_day: 'Half Day',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    urgent: 'Urgent',
    in_progress: 'In Progress',
    completed: 'Completed',
    on_hold: 'On Hold',
  };
  return labels[status] || status;
};

/**
 * Escape a single CSV cell value (RFC 4180) and wrap in double quotes.
 */
export const csvCell = (val) => {
  const str = val === null || val === undefined ? '' : String(val);
  return `"${str.replace(/"/g, '""')}"`;
};

/**
 * Convert an array of cell values into a properly escaped CSV row.
 */
export const toCsvRow = (cells = []) => cells.map(csvCell).join(',');

const STATUS_EXCEL_STYLE = {
  'sunday leave':     { fill: 'FFFEE2E2', font: 'FFB91C1C', border: 'FFFECACA' },
  'on leave':         { fill: 'FFDBEAFE', font: 'FF1E40AF', border: 'FFBFDBFE' },
  'leave':            { fill: 'FFDBEAFE', font: 'FF1E40AF', border: 'FFBFDBFE' },
  'present':          { fill: 'FFD1FAE5', font: 'FF065F46', border: 'FFA7F3D0' },
  'completed':        { fill: 'FFD1FAE5', font: 'FF065F46', border: 'FFA7F3D0' },
  'working':          { fill: 'FFDCFCE7', font: 'FF166534', border: 'FFBBF7D0' },
  'late':             { fill: 'FFFEF3C7', font: 'FF92400E', border: 'FFFDE68A' },
  'completed (late)': { fill: 'FFFEF3C7', font: 'FF92400E', border: 'FFFDE68A' },
  'working (late)':   { fill: 'FFFEF3C7', font: 'FF92400E', border: 'FFFDE68A' },
  'on break':         { fill: 'FFFEF9C3', font: 'FF854D0E', border: 'FFFEF08A' },
  'break':            { fill: 'FFFEF9C3', font: 'FF854D0E', border: 'FFFEF08A' },
  'absent':           { fill: 'FFFFE4E6', font: 'FF9F1239', border: 'FFFECDD3' },
};

const THIN_BORDER = {
  top:    { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left:   { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right:  { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

/**
 * Build a colorful, styled Excel (.xlsx) workbook buffer from structured report rows.
 */
export const buildStyledWorkbookBuffer = async (rows = [], sheetTitle = 'Report') => {
  const mod = await import('exceljs');
  const ExcelJS = mod.default || mod;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hexa Staff Portal';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetTitle.slice(0, 31), {
    views: [{ showGridLines: true }],
  });

  const normalizedRows = rows.map((r) => (Array.isArray(r) ? r : [String(r ?? '')]));
  const maxCols = Math.max(
    6,
    ...normalizedRows.map((r) => (r.length > 1 ? r.length : 1))
  );

  // Add top brand banner if the first row isn't already a single-cell title
  const firstIsTitle =
    normalizedRows.length > 0 &&
    normalizedRows[0].length === 1 &&
    String(normalizedRows[0][0] || '').trim().length > 0;

  const finalRows = firstIsTitle
    ? normalizedRows
    : [['HEXA STAFF PORTAL - ATTENDANCE REPORT'], ...normalizedRows];

  const colMaxLens = Array(maxCols).fill(12);
  let activeTableCols = null; // tracks header indices for current table

  finalRows.forEach((cells, idx) => {
    const isBlank = cells.length === 0 || (cells.length === 1 && String(cells[0] ?? '').trim() === '');
    if (isBlank) {
      activeTableCols = null;
      const blankRow = sheet.addRow([]);
      blankRow.height = 10;
      return;
    }

    const isSingleBanner = cells.length === 1 && String(cells[0] ?? '').trim().length > 0;
    if (isSingleBanner) {
      activeTableCols = null;
      const row = sheet.addRow([String(cells[0])]);
      const rowNum = row.number;
      sheet.mergeCells(rowNum, 1, rowNum, maxCols);
      const cell = row.getCell(1);
      const isTopBanner = idx === 0;
      row.height = isTopBanner ? 32 : 24;
      cell.font = {
        name: 'Calibri',
        size: isTopBanner ? 14 : 11,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isTopBanner ? 'FF111827' : 'FF312E81' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: isTopBanner ? 'center' : 'left',
        indent: isTopBanner ? 0 : 1,
      };
      return;
    }

    // Check if this row is a table header row
    const headerKeywords = new Set([
      'date', 'day', 'status', 'punch in', 'punch out', 'check in', 'check out',
      'work hours', 'hours', 'hours worked', 'break', 'break hours',
      'employee id', 'employee name', 'name', 'department',
    ]);
    const isTableHeader =
      cells.length >= 3 &&
      cells.some((c) => headerKeywords.has(String(c ?? '').trim().toLowerCase()));

    if (isTableHeader) {
      activeTableCols = cells.map((c) => String(c ?? '').trim().toLowerCase());
      const row = sheet.addRow(cells.map((c) => (c === null || c === undefined ? '' : c)));
      row.height = 26;
      row.eachCell((cell, colNumber) => {
        const text = String(cell.value ?? '');
        colMaxLens[colNumber - 1] = Math.max(colMaxLens[colNumber - 1] || 12, text.length + 2);
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = {
          top:    { style: 'thin', color: { argb: 'FF1F2937' } },
          left:   { style: 'thin', color: { argb: 'FF374151' } },
          bottom: { style: 'medium', color: { argb: 'FF4F46E5' } },
          right:  { style: 'thin', color: { argb: 'FF374151' } },
        };
      });
      return;
    }

    // Metadata key-value row (not inside a multi-col table)
    if (!activeTableCols && cells.length <= 4) {
      const row = sheet.addRow(cells.map((c) => (c === null || c === undefined ? '' : c)));
      row.height = 21;
      row.eachCell((cell, colNumber) => {
        const text = String(cell.value ?? '');
        colMaxLens[colNumber - 1] = Math.max(colMaxLens[colNumber - 1] || 12, text.length);
        const isKeyCol = colNumber % 2 === 1;
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: isKeyCol,
          color: { argb: isKeyCol ? 'FF334155' : 'FF0F172A' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isKeyCol ? 'FFEEF2FF' : 'FFF8FAFC' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        cell.border = THIN_BORDER;
      });
      return;
    }

    // Regular table data row
    const row = sheet.addRow(cells.map((c) => (c === null || c === undefined ? '' : c)));
    row.height = 22;
    const isEven = row.number % 2 === 0;
    const zebraFill = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const text = String(cell.value ?? '');
      colMaxLens[colNumber - 1] = Math.max(colMaxLens[colNumber - 1] || 12, text.length);

      const headerName = activeTableCols ? activeTableCols[colNumber - 1] || '' : '';
      const lowerVal = text.trim().toLowerCase();
      const statusTheme = headerName === 'status' ? STATUS_EXCEL_STYLE[lowerVal] : null;

      if (statusTheme) {
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: statusTheme.font } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusTheme.fill } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = {
          top:    { style: 'thin', color: { argb: statusTheme.border } },
          left:   { style: 'thin', color: { argb: statusTheme.border } },
          bottom: { style: 'thin', color: { argb: statusTheme.border } },
          right:  { style: 'thin', color: { argb: statusTheme.border } },
        };
      } else {
        const isHoursCol =
          headerName === 'work hours' ||
          headerName === 'hours' ||
          headerName === 'hours worked';
        const isCenteredCol =
          headerName === 'date' ||
          headerName === 'day' ||
          headerName === 'employee id' ||
          headerName === 'punch in' ||
          headerName === 'punch out' ||
          headerName === 'check in' ||
          headerName === 'check out' ||
          headerName === 'break' ||
          isHoursCol;

        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: isHoursCol,
          color: { argb: isHoursCol ? 'FF4338CA' : 'FF1E293B' },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraFill } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: isCenteredCol ? 'center' : 'left',
          indent: isCenteredCol ? 0 : 1,
        };
        cell.border = THIN_BORDER;
      }
    });
  });

  // Auto-fit column widths cleanly
  for (let i = 0; i < maxCols; i++) {
    sheet.getColumn(i + 1).width = Math.min(44, Math.max(14, (colMaxLens[i] || 12) + 5));
  }

  return workbook.xlsx.writeBuffer();
};

/**
 * Download report rows as a colorful, formatted Excel (.xlsx) workbook
 * (falls back to UTF-8 BOM CSV if workbook generation fails).
 */
export const downloadCsv = async (rows, filename) => {
  try {
    const buffer = await buildStyledWorkbookBuffer(rows);
    const xlsxName = String(filename || 'report.xlsx').replace(/\.csv$/i, '.xlsx');
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = xlsxName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.warn('Excel export fallback to CSV:', err);
    const content = rows
      .map((r) => (Array.isArray(r) ? toCsvRow(r) : String(r)))
      .join('\r\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
};

/**
 * Returns true if a date string ("YYYY-MM-DD") or Date falls on a Sunday (IST).
 */
export const isSundayDate = (dateVal) => {
  if (!dateVal) return false;
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateVal)) {
    const d = new Date(`${dateVal.slice(0, 10)}T12:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.getUTCDay() === 0;
  }
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return false;
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  return ist.getUTCDay() === 0;
};

/**
 * Group raw punch events into one clean summary row per (employeeId, date)
 * with Punch In, Punch Out, Break, Work Hours, and Status on the same line.
 */
export const buildDailyPunchReportRows = (punches = [], { includeEmployee = true } = {}) => {
  const fmtIstTime = (iso) =>
    iso
      ? new Date(iso).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        }).toUpperCase()
      : '--';

  const fmtIstDate = (dateStr) => {
    if (!dateStr) return '--';
    const d = new Date(`${dateStr}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  };

  const isLate = (iso) => {
    if (!iso) return false;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const ist = new Date(d.getTime() + 330 * 60 * 1000);
    return ist.getUTCHours() * 60 + ist.getUTCMinutes() > 10 * 60;
  };

  const groups = new Map();
  for (const p of punches) {
    const dateKey =
      p.date ||
      (p.timestamp
        ? new Date(p.timestamp).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        : '');
    const empId = p.employeeId || '--';
    const empName = p.employeeName || '--';
    const key = `${empId}|${dateKey}`;
    if (!groups.has(key)) {
      groups.set(key, {
        dateKey,
        empId,
        empName,
        events: [],
      });
    }
    groups.get(key).events.push(p);
  }

  const summaries = [];
  for (const g of groups.values()) {
    const sorted = [...g.events].sort(
      (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
    );

    const firstIn = sorted.find((e) => e.action === 'Punch In') || null;
    const lastOut = [...sorted].reverse().find((e) => e.action === 'Punch Out') || null;
    const lastEvent = sorted[sorted.length - 1] || null;

    let breakSeconds = 0;
    let openBreakStart = null;
    for (const ev of sorted) {
      if (ev.action === 'Break Start' && ev.timestamp && !openBreakStart) {
        openBreakStart = new Date(ev.timestamp).getTime();
      } else if (ev.action === 'Break End' && ev.timestamp && openBreakStart) {
        const endMs = new Date(ev.timestamp).getTime();
        if (!Number.isNaN(endMs) && endMs > openBreakStart) {
          breakSeconds += Math.floor((endMs - openBreakStart) / 1000);
        }
        openBreakStart = null;
      }
    }

    let workText = '--';
    if (firstIn?.timestamp && lastOut?.timestamp) {
      const startMs = new Date(firstIn.timestamp).getTime();
      const endMs = new Date(lastOut.timestamp).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        const netSec = Math.max(0, Math.floor((endMs - startMs) / 1000) - breakSeconds);
        const h = Math.floor(netSec / 3600);
        const m = Math.floor((netSec % 3600) / 60);
        workText = `${h}h ${m}m`;
      }
    }

    const breakText =
      breakSeconds > 0
        ? breakSeconds >= 3600
          ? `${Math.floor(breakSeconds / 3600)}h ${Math.floor((breakSeconds % 3600) / 60)}m`
          : `${Math.floor(breakSeconds / 60)}m`
        : '0m';

    let statusText = 'Recorded';
    if (isSundayDate(g.dateKey) && !firstIn) {
      statusText = 'Sunday Leave';
    } else if (firstIn && lastOut) {
      statusText = isLate(firstIn.timestamp) ? 'Completed (Late)' : 'Completed';
    } else if (firstIn && !lastOut) {
      if (lastEvent?.action === 'Break Start') {
        statusText = 'On Break';
      } else {
        statusText = isLate(firstIn.timestamp) ? 'Working (Late)' : 'Working';
      }
    } else if (lastOut) {
      statusText = 'Completed';
    } else if (lastEvent?.status) {
      statusText = lastEvent.status;
    }

    summaries.push({
      dateKey: g.dateKey,
      empName: g.empName,
      row: includeEmployee
        ? [
            fmtIstDate(g.dateKey),
            g.empId,
            g.empName,
            firstIn ? fmtIstTime(firstIn.timestamp) : '--',
            lastOut ? fmtIstTime(lastOut.timestamp) : '--',
            breakText,
            workText,
            statusText,
          ]
        : [
            fmtIstDate(g.dateKey),
            firstIn ? fmtIstTime(firstIn.timestamp) : '--',
            lastOut ? fmtIstTime(lastOut.timestamp) : '--',
            breakText,
            workText,
            statusText,
          ],
    });
  }

  summaries.sort((a, b) => {
    if (b.dateKey !== a.dateKey) return b.dateKey.localeCompare(a.dateKey);
    return a.empName.localeCompare(b.empName);
  });

  return summaries.map((s) => s.row);
};
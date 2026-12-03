import dayjs from "dayjs";
import "dayjs/locale/th";
import buddhistEra from "dayjs/plugin/buddhistEra";

dayjs.extend(buddhistEra);

type D = string | Date | null | undefined;

/** 3 ธ.ค. 2569 */
export function fmtDate(d: D) {
  return d ? dayjs(d).locale("th").format("D MMM BBBB") : "—";
}

/** 3 ธ.ค. 2569 14:05 */
export function fmtDateTime(d: D) {
  return d ? dayjs(d).locale("th").format("D MMM BBBB HH:mm") : "—";
}

export function isOverdue(due: D, now = new Date()) {
  return !!due && dayjs(due).isBefore(now, "day");
}

export function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

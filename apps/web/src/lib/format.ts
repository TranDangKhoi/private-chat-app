import { format, isToday, isYesterday } from "date-fns";

/** "Jane Doe" -> "JD" (used as the avatar fallback). */
export const getInitials = (fullName: string) =>
  fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((namePart) => namePart[0]?.toUpperCase())
    .join("");

/** Short timestamp for the conversation list: "14:05", "Yesterday" or "21/11/26". */
export function formatConversationListTime(isoDate: string | null | undefined) {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (isToday(date)) return format(date, "HH:mm");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "dd/MM/yy");
}

export const formatMessageTime = (isoDate: string) => format(new Date(isoDate), "HH:mm");

const FILE_SIZE_UNITS = ["B", "KB", "MB", "GB"];

/** 1536 -> "1.5 KB" */
export function formatFileSize(sizeBytes: number) {
  let size = sizeBytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < FILE_SIZE_UNITS.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  const rounded = unitIndex === 0 || size >= 10 ? Math.round(size) : Math.round(size * 10) / 10;
  return `${rounded} ${FILE_SIZE_UNITS[unitIndex]}`;
}

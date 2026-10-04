/**
 * A short time label for a message, like a phone's messages app:
 * - today: "3:45 PM"
 * - the last week: "Tue"
 * - older: "Sep 28"
 *
 * @param isoTime - An ISO time string, like `Message.sentAt`.
 */
export function formatMessageTime(isoTime: string) {
  const time = new Date(isoTime);
  const now = new Date();

  if (time.toDateString() === now.toDateString()) {
    return time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const sixDaysMs = 6 * 24 * 60 * 60 * 1000;
  if (now.getTime() - time.getTime() < sixDaysMs) {
    return time.toLocaleDateString([], { weekday: 'short' });
  }

  return time.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

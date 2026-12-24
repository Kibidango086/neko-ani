import type { BangumiSubject } from './types.js';
import { toHttpsUrl } from './video.js';

export const WEEKDAYS = [
  { id: 1, label: '周一', en: 'Mon' },
  { id: 2, label: '周二', en: 'Tue' },
  { id: 3, label: '周三', en: 'Wed' },
  { id: 4, label: '周四', en: 'Thu' },
  { id: 5, label: '周五', en: 'Fri' },
  { id: 6, label: '周六', en: 'Sat' },
  { id: 7, label: '周日', en: 'Sun' },
] as const;

/** Bangumi weekday id：1=周一 ... 7=周日。 */
export function todayWeekdayId(date = new Date()): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export function subjectTitle(subject: BangumiSubject): string {
  return subject.name_cn?.trim() || subject.name?.trim() || `条目 ${subject.id}`;
}

export function subjectSubtitle(subject: BangumiSubject): string | undefined {
  const cn = subject.name_cn?.trim();
  const original = subject.name?.trim();
  if (!original || !cn || cn === original) return undefined;
  return original;
}

export function subjectImage(subject: BangumiSubject, prefer: 'large' | 'common' = 'large'): string | undefined {
  const images = subject.images;
  const candidate =
    (prefer === 'large'
      ? images?.large || images?.common || images?.medium || images?.small || images?.grid
      : images?.common || images?.medium || images?.large || images?.small || images?.grid) ||
    subject.image;
  return toHttpsUrl(candidate);
}

export function subjectScore(subject: BangumiSubject): number | null {
  const score = subject.rating?.score ?? subject.score;
  return typeof score === 'number' && score > 0 ? score : null;
}

export function subjectTotalEpisodes(subject: BangumiSubject): number {
  const value = subject.eps ?? subject.total_episodes ?? 0;
  return typeof value === 'number' && value > 0 ? value : 0;
}

export function subjectDate(subject: BangumiSubject): string | undefined {
  return subject.date || subject.air_date || undefined;
}

export function subjectSummary(subject: BangumiSubject): string {
  return (subject.summary || subject.short_summary || '').trim();
}

export function formatDate(value: string | undefined): string {
  if (!value) return '';
  return value.slice(0, 10);
}

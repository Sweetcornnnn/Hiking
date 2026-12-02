// utils/colors.ts

const AVATAR_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#FFEAA7', '#DDA0DD', '#FF8C94', '#FF9FF3',
  '#54A0FF', '#5F27CD', '#FF6B81', '#2ED573',
];

// Simple string hash. The old version used parseInt(id), which returns NaN for
// UUIDs that start with a letter (so the avatar got no color) and only looked
// at the leading digits otherwise.
const hashString = (value: string): number => {
  let h = 0;
  for (let i = 0; i < value.length; i++) {
    h = (h * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
};

export const getAvatarColor = (id: string | number | null | undefined): string => {
  const key = id === null || id === undefined ? '' : String(id);
  return AVATAR_COLORS[hashString(key) % AVATAR_COLORS.length];
};

export const getInitials = (name: string | null | undefined): string => {
  if (!name) return '?';
  const initials = name
    .trim()
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return initials || '?';
};
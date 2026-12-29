// Line icons for the menu (24 × 24, drawn with the text colour).
const PATHS = {
  today: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
  cases: "M3 7h7l2 2h9v11H3z",
  plus: "M12 5v14M5 12h14",
  more: "M4 7h16M4 12h16M4 17h16",
  log: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  activity: "M5 21V4h11l-1.5 4L16 12H5",
  money: "M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  admin: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  person: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6",
  out: "M14 4h6v16h-6M10 8l-4 4 4 4M6 12h9",
  phone: "M6 3h4l2 5-3 2c1 2.5 2.5 4 5 5l2-3 5 2v4c0 1-1 2-2 2C11 20 4 13 4 5c0-1 1-2 2-2z",
  chat: "M4 5h16v11H10l-5 4v-4H4z",
  dots: "M5 11.5v1M12 11.5v1M19 11.5v1",
  next: "M9 5l7 7-7 7",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="flex-none"><path d={PATHS[name]} /></svg>
  );
}

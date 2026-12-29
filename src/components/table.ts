// Wide tables on a phone: the name on the left and the buttons on the right stay in sight while the rest scrolls (owner, 30 Dec 2026).
// The row needs a solid background, or the cells shine through: give every <tr> a bg.
export const stickyName = "sticky left-0 z-[1] bg-inherit max-w-40 break-words sm:max-w-none";
export const stickyEdit = "sticky right-0 z-[1] bg-inherit";
// Around a form that opens under a row, so it is as wide as the phone and not as wide as the table.
export const rowForm = "sticky left-3 max-w-[calc(100vw-3.5rem)]";

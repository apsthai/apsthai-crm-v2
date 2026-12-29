// What went wrong, in a red box right above the save button of a form.
export function ErrorBox({ children }: { children?: React.ReactNode }) {
  return children ? <p role="alert" className="w-full rounded-lg bg-red-50 px-4 py-3 text-left text-sm text-brand-red">{children}</p> : null;
}

// The line in a list that has nothing in it. In a table: the same colour, left aligned, in a cell.
export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-slate-500">{children}</p>;
}

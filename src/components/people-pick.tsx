"use client";

// Choose people: one box for each person, and the whole box can be pressed.
export function PeoplePick({ people, value, onChange, name }: { people: { id: string; codename: string }[]; value: string[]; onChange: (ids: string[]) => void; name?: string }) {
  return people.map((p) => {
    const on = value.includes(p.id);
    return (
      <label key={p.id} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm hover:border-navy ${on ? "border-navy bg-navy-50 font-medium" : "border-slate-300 bg-white"}`}>
        <input type="checkbox" name={name} value={p.id} checked={on} onChange={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])} className="size-4 accent-navy" />{p.codename}
      </label>
    );
  });
}

import { inputCls } from "@/components/fields";

export const WITH: [string, string][] = [["student", "Student"], ["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"], ["school", "School"], ["other", "Other"]];

export function WithSelect({ value }: { value?: string | null }) {
  return (
    <select name="talked_with" aria-label="Talked with" defaultValue={value ?? ""} className={`${inputCls} !w-auto`}>
      <option value="">Talked with (optional)</option>
      {WITH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

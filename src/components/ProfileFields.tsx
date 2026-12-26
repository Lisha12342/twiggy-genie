"use client";
/** Shared form fields for sign-up and profile editing. */
export interface ProfileForm {
  name: string;
  diet: string;
  allergens: string[];
  city: string;
  address: string;
  budget: number;
}

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export default function ProfileFields({ value, onChange }: { value: ProfileForm; onChange: (v: ProfileForm) => void }) {
  const set = (patch: Partial<ProfileForm>) => onChange({ ...value, ...patch });
  const toggle = (a: string) => set({ allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });
  return (
    <>
      <label>Name</label>
      <input value={value.name} onChange={(e) => set({ name: e.target.value })} />
      <label>Diet</label>
      <select value={value.diet} onChange={(e) => set({ diet: e.target.value })}>
        <option value="veg">Vegetarian</option>
        <option value="jain">Jain</option>
        <option value="eggetarian">Eggetarian</option>
        <option value="nonveg">Non-vegetarian</option>
      </select>
      <label>Allergies</label>
      <div className="chips">
        {ALLERGENS.map((a) => (
          <button type="button" key={a} className="chip" onClick={() => toggle(a)} style={value.allergens.includes(a) ? { background: "#1f7a4d", color: "#fff" } : undefined}>
            {a.replace("_", " ")}
          </button>
        ))}
      </div>
      <label>City</label>
      <select value={value.city} onChange={(e) => set({ city: e.target.value })}>
        {CITIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <label>Delivery address</label>
      <input value={value.address} onChange={(e) => set({ address: e.target.value })} placeholder="Flat, street, area" />
      <label>Default budget (₹)</label>
      <input type="number" min={50} value={value.budget} onChange={(e) => set({ budget: Number(e.target.value) })} />
    </>
  );
}

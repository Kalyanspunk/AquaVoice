import { farmDay, shiftDay } from "@/lib/farm/dates";
import type { Activity, Workspace } from "@/types/farm";

export function createDemoFarm(today = farmDay()): Workspace {
  const seededAt = Date.now();
  const ponds: Workspace["ponds"] = [
    { id: "pond-1", name: "Pond 1", acres: 1.25, crop: { species: "vannamei", stockedOn: shiftDay(today, -48) } },
    { id: "pond-2", name: "Pond 2", acres: 1.5, crop: { species: "vannamei", stockedOn: shiftDay(today, -41) } },
    { id: "pond-3", name: "Pond 3", acres: 1, crop: { species: "vannamei", stockedOn: shiftDay(today, -34) } },
  ];

  const base = (id: string, offset: number, pondId: string | null, time = "06:00:00") => {
    const date = shiftDay(today, offset);
    const createdAt = new Date(Math.min(Date.parse(`${date}T${time}.000Z`), seededAt)).toISOString();
    return { id, pondId, date, createdAt, notes: "" };
  };
  const activities: Activity[] = [];
  for (let offset = -8; offset <= 0; offset++) {
    ponds.forEach((pond, index) => {
      activities.push({
        ...base(`sample-feed-${offset}-${index}`, offset, pond.id, "02:30:00"),
        type: "feed", kg: 22 + index * 4 + offset + ((offset + 8) % 3),
      });
      if ((offset + index) % 2 === 0 || offset === 0) {
        activities.push({
          ...base(`sample-water-${offset}-${index}`, offset, pond.id, "03:00:00"),
          type: "water", ph: 7.6 + ((offset + 8 + index) % 5) / 10,
          ...(index === 2 && offset === 0 ? {} : { oxygen: 4.8 + index / 2 }),
          temperature: 28 + ((offset + 8 + index) % 4) / 2, salinity: 15 + index * 2,
        });
      }
    });
  }
  activities.push(
    { ...base("sample-diesel", 0, null), type: "expense", category: "fuel", inr: 950 },
    { ...base("sample-power", -3, null), type: "expense", category: "power", inr: 2_400 },
    { ...base("sample-feed-buy", -6, "pond-1"), type: "expense", category: "feed", inr: 9_200 },
    { ...base("sample-mortality-1", -5, "pond-3"), type: "mortality", count: 5 },
    { ...base("sample-mortality-2", -2, "pond-1"), type: "mortality", count: 0 },
    { ...base("sample-treatment", -4, "pond-2"), type: "medicine", product: "Pond probiotic", dose: "200 g" },
    { ...base("sample-sale", -8, "pond-1"), type: "sales", inr: 34_200, kg: 95 },
    { ...base("sample-note", -1, "pond-3"), type: "note", notes: "Checked the aerator belt after the evening feed." },
  );
  return {
    profile: { name: "Rama Rao" },
    farm: { name: "Sri Lakshmi Aqua Farm", location: "Bhimavaram, Andhra Pradesh" },
    ponds,
    activities,
  };
}

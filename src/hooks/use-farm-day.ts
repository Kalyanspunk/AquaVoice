"use client";

import { useEffect, useState } from "react";

import { farmDay } from "@/lib/farm/dates";

export function useFarmDay() {
  const [day, setDay] = useState(() => farmDay());
  useEffect(() => {
    const refresh = () => setDay(farmDay());
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, []);
  return day;
}

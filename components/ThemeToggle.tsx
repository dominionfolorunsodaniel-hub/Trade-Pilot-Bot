"use client";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => { try { setLight(localStorage.getItem("theme") === "light"); } catch {} }, []);
  useEffect(() => { document.documentElement.dataset.theme = light ? "light" : "dark"; }, [light]);
  return <button type="button" className="ghost-button" onClick={() => { setLight(!light); try { localStorage.setItem("theme", light ? "dark" : "light"); } catch {} }}>{light ? "Dark mode" : "Light mode"}</button>;
}

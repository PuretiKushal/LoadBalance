"use client";

import { useEffect, useState } from "react";

export function BackgroundEffects() {
  useEffect(() => {
    function handleMouseMove(e: MouseEvent) {
      document.documentElement.style.setProperty("--mx", `${(e.clientX / window.innerWidth) * 100}%`);
      document.documentElement.style.setProperty("--my", `${(e.clientY / window.innerHeight) * 100}%`);
    }
    document.addEventListener("mousemove", handleMouseMove);
    return () => document.removeEventListener("mousemove", handleMouseMove);
  }, []);

  return (
    <>
      <div className="bg-field" />
      <div className="bg-orb one" />
      <div className="bg-orb two" />
      <div className="spotlight" />
    </>
  );
}

export function ThemeToggle() {
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    // Reflects whatever the <html> tag already has (set by the pre-hydration
    // script in layout.tsx from localStorage) so the button's label matches
    // on first paint without a flash.
    setIsLight(document.documentElement.getAttribute("data-theme") === "light");
  }, []);

  function toggle() {
    const next = !isLight;
    setIsLight(next);
    const theme = next ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {
      /* localStorage unavailable (e.g. private browsing) — theme just won't persist */
    }
  }

  return (
    <button className="theme-toggle" onClick={toggle} type="button">
      <span className="dot" />
      <span>{isLight ? "LIGHT" : "DARK"}</span>
    </button>
  );
}

import React from "react";
import { createRoot } from "react-dom/client";
import { StatusIcon } from "../../../packages/ui/src/StatusIcon";
import "../../../packages/ui/src/tokens.css";
import "./window.css";

const theme = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() { document.documentElement.dataset.theme = theme.matches ? "dark" : "light"; }
theme.addEventListener("change", applyTheme);
applyTheme();
createRoot(document.getElementById("activity")!).render(<>
  <span className="working"><StatusIcon status="working" size={35} label="Encelium is working" /></span>
  <span className="searching"><StatusIcon status="searching" label="Searching the web" /></span>
</>);

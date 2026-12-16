import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "../index.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

const Entry =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has("ui")
    ? (await import("./Playground")).Playground
    : App;

createRoot(root).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);

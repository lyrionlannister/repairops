import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import { bootPreload } from "./app/boot-preload";
import { registerServiceWorker } from "./app/service-worker";
import "./index.css";

registerServiceWorker();

void bootPreload().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

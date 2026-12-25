import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { Route } from "./routes";
import "./styles.css";

const router = createRouter({ routeTree: createRootRoute({ component: Route }) });
createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);

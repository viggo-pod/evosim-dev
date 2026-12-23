import { createFileRoute } from "@tanstack/react-router";
import { Workbench } from "@/components/evosim/Workbench";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Workbench />;
}

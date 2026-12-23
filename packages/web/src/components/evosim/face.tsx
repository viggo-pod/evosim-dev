import { Boxes, Clock, Code2, CreditCard, FileText, Package, Share2, ShoppingCart, Truck, Webhook } from "lucide-react";
import type { NodeGroup, NodeIcon } from "@/lib/evosim/types";

export const GROUP_LABEL: Record<NodeGroup, string> = {
  design: "设计",
  code: "代码",
  document: "文档",
};

export const GROUP_ICON = {
  design: Boxes,
  code: Code2,
  document: FileText,
} as const;

const ICONS = {
  doc: FileText,
  cart: ShoppingCart,
  api: Webhook,
  clock: Clock,
  hub: Boxes,
  flow: Share2,
  pay: CreditCard,
  box: Package,
  truck: Truck,
} as const;

export function FaceIcon({ icon, className = "size-4" }: { icon: NodeIcon; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon className={className} strokeWidth={2} aria-hidden />;
}

export function NodeGlyph({
  icon,
  group,
  selected = false,
}: {
  icon: NodeIcon;
  group: NodeGroup;
  selected?: boolean;
}) {
  const Icon = ICONS[icon];
  const tone = selected
    ? "bg-primary text-white"
    : group === "document"
      ? "bg-[#fff4e5] text-[#f5a524]"
      : group === "code"
        ? "bg-[#f3eeff] text-[#7c5cbf]"
        : "bg-[#eef3ff] text-primary";
  return (
    <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
      <Icon className="size-4" strokeWidth={2} aria-hidden />
    </span>
  );
}

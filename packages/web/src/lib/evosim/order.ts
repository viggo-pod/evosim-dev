import type { NodeFace, OntologyObject } from "@/lib/evosim/types";

export const ORDER_TAGS: Record<string, string[]> = {
  "settle-spec": ["结算", "规范"],
  "settle-page": ["结算", "页面"],
  "order-api": ["下单"],
  "timeout-policy": ["超时"],
  "order-service": ["订单", "履约"],
  "order-state": ["订单", "状态"],
  "pay-gateway": ["支付"],
  "stock-hold": ["库存"],
  "ship-flow": ["发货"],
};

const face = (value: NodeFace) => value;

function card(
  objectId: string,
  title: string,
  summary: string,
  nodeFace: NodeFace,
  relations: OntologyObject["relations"] = [],
): OntologyObject {
  return {
    objectId,
    objectType: "Module",
    title,
    properties: { status: objectId === "order-service" ? "in_progress" : "done", summary },
    relations,
    sources: [],
    governance: { schemaVersion: "5.0.0", status: "committed", accessLevel: "public" },
    face: face(nodeFace),
    x: 0,
    y: 0,
  };
}

export const ORDER_OBJECTS: OntologyObject[] = [
  card(
    "settle-spec",
    "结算规范",
    "约定结算页要收集的金额、优惠和发票字段。",
    { group: "document", subtitle: "文档节点", slug: "spec", icon: "doc", source: "design/settlement-spec.md" },
    [{ id: "e-spec", kind: "dependsOn", targetId: "settle-page", label: "规范" }],
  ),
  card(
    "settle-page",
    "结算页面",
    "用户确认商品、地址和支付方式的结账界面。",
    { group: "design", subtitle: "设计节点", slug: "checkout", icon: "cart", source: "design/checkout-page.md" },
    [
      { id: "e-submit", kind: "dependsOn", targetId: "order-api", label: "提交" },
      { id: "e-query", kind: "dependsOn", targetId: "order-service", label: "查询" },
    ],
  ),
  card(
    "order-api",
    "下单接口",
    "接收结算页提交，创建订单并返回订单号。",
    { group: "code", subtitle: "代码节点", slug: "api", icon: "api", source: "code/order-api.ts" },
    [{ id: "e-create", kind: "dependsOn", targetId: "order-service", label: "创建" }],
  ),
  card(
    "timeout-policy",
    "超时策略",
    "未支付订单超时后释放库存并关闭订单。",
    { group: "document", subtitle: "文档节点", slug: "timeout", icon: "clock", source: "design/timeout-policy.md" },
    [{ id: "e-bound", kind: "dependsOn", targetId: "order-service", label: "约束" }],
  ),
  card(
    "order-service",
    "订单服务",
    "统一管理订单的创建、支付与履约。下单后锁定库存，收到支付结果后更新订单状态。",
    { group: "design", subtitle: "设计节点", slug: "order", icon: "hub", source: "design/order-service.md" },
    [
      { id: "e-update", kind: "dependsOn", targetId: "order-state", label: "更新" },
      { id: "e-call", kind: "dependsOn", targetId: "pay-gateway", label: "调用" },
      { id: "e-lock", kind: "dependsOn", targetId: "stock-hold", label: "锁定" },
    ],
  ),
  card(
    "order-state",
    "订单状态机",
    "描述待支付、已支付、履约中和已关闭的迁移。",
    { group: "design", subtitle: "设计节点", slug: "state", icon: "flow", source: "design/order-state.md" },
  ),
  card(
    "pay-gateway",
    "支付网关",
    "发起扣款并回写支付结果。",
    { group: "code", subtitle: "代码节点", slug: "pay", icon: "pay", source: "code/payment-gateway.ts" },
    [{ id: "e-charge", kind: "dependsOn", targetId: "stock-hold", label: "扣减" }],
  ),
  card(
    "stock-hold",
    "库存预占",
    "下单时锁定可售库存，支付成功后扣减。",
    { group: "code", subtitle: "代码节点", slug: "stock", icon: "box", source: "code/inventory-hold.ts" },
    [{ id: "e-ship", kind: "dependsOn", targetId: "ship-flow", label: "触发" }],
  ),
  card(
    "ship-flow",
    "发货流程",
    "库存扣减完成后创建发货单并交给仓储。",
    { group: "document", subtitle: "文档节点", slug: "ship", icon: "truck", source: "design/fulfillment.md" },
  ),
];

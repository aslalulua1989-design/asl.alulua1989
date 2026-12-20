import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { MENU, MENU_EXTRAS } from "../shared/menu";
import { createOrder } from "./db";

const orderInput = z.object({
  customerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(40),
  fulfillment: z.enum(["pickup", "car", "delivery"]),
  vehicleDetails: z.string().trim().max(160).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(z.object({ id: z.string().min(1).max(80), quantity: z.number().int().min(1).max(20), extras: z.array(z.string().min(1).max(80)).max(10).optional() })).min(1).max(30),
});

export const orderRouter = Router();

orderRouter.post("/api/orders", async (req, res) => {
  const parsed = orderInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "تحقق من بيانات الطلب وأعد المحاولة." });
  }

  const input = parsed.data;
  if (input.fulfillment === "car" && !input.vehicleDetails?.trim()) {
    return res.status(400).json({ error: "أدخل بيانات السيارة حتى نتمكن من تسليم الطلب إليها." });
  }
  if (input.fulfillment === "delivery" && !input.deliveryAddress?.trim()) {
    return res.status(400).json({ error: "أدخل عنوان التوصيل للمنزل." });
  }

  const selections = input.items.map((selection) => {
    const item = MENU.find((candidate) => candidate.id === selection.id);
    if (!item) return null;
    const options = MENU_EXTRAS[item.id as keyof typeof MENU_EXTRAS] ?? [];
    const selectedExtras = selection.extras ?? [];
    if (new Set(selectedExtras).size !== selectedExtras.length || selectedExtras.some((id) => !options.some((option) => option.id === id))) return null;
    const selectedOptions = options.filter((option) => selectedExtras.includes(option.id));
    return { id: item.id, name: item.name, unitPrice: item.price, quantity: selection.quantity, extras: selectedOptions.map(({ id, name, price }) => ({ id, name, price })) };
  });
  if (selections.some((item) => item === null)) {
    return res.status(400).json({ error: "توجد وجبة غير متاحة ضمن الطلب. حدّث القائمة ثم أعد المحاولة." });
  }

  const items = selections.filter((item): item is NonNullable<typeof item> => item !== null);
  const total = items.reduce((sum, item) => sum + (item.unitPrice + item.extras.reduce((extraSum, extra) => extraSum + extra.price, 0)) * item.quantity, 0);
  const orderNumber = `PL-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;

  try {
    await createOrder({
      orderNumber,
      customerName: input.customerName,
      phone: input.phone,
      fulfillment: input.fulfillment,
      vehicleDetails: input.fulfillment === "car" ? input.vehicleDetails?.trim() ?? null : null,
      deliveryAddress: input.fulfillment === "delivery" ? input.deliveryAddress?.trim() ?? null : null,
      notes: input.notes?.trim() || null,
      items: JSON.stringify(items),
      total,
    });
    return res.status(201).json({ orderNumber, total });
  } catch (error) {
    console.error("Could not save restaurant order:", error);
    return res.status(503).json({ error: "تعذر تسجيل الطلب الآن. يرجى المحاولة مرة أخرى بعد قليل." });
  }
});

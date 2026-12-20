import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { BadgeCheck, Banknote, Bell, CalendarDays, Check, ChevronDown, CircleHelp, Clock3, CreditCard, LayoutDashboard, Minus, PackagePlus, Pencil, Plus, Printer, Search, Settings2, ShoppingBag, ShoppingCart, Soup, Trash2, X, Wallet, Users, Boxes, PackageOpen } from "lucide-react";
import { MENU, CURRENCY_LABEL } from "@shared/menu";
import { addModifiersToCartLine, addProductToCart, cartLineTotal, includedVatAmount, subtotalBeforeIncludedVat, changeCartLineQuantity, changeCartModifierQuantity, type PosSelectedModifier } from "@shared/pos-cart";
import "../pos.css";

type Modifier = { id: string; name: string; price: number; group?: string };
type Product = { id: string; name: string; category: string; price: number; description: string; modifiers: Modifier[]; modifierGroupIds?: string[]; available: boolean; imageDataUrl?: string };
type ModifierGroup = { id: string; name: string; modifiers: Modifier[] };
type ProductGroup = { key: string; name: string; category: string; variants: Product[] };
type CartLine = { productId: string; quantity: number; modifiers: string[]; productName?: string; basePrice?: number; selectedModifiers?: PosSelectedModifier[] };
type Order = { id: string; createdAt: string; lines: CartLine[]; total: number; payment: string; customer: string; cashierName?: string };
type InvoiceSettings = { restaurantName: string; vatNumber: string; cashierName: string; logoDataUrl: string; thankYouMessage: string; instagram: string; snapchat: string; tiktok: string; x: string; whatsapp: string };
type View = "pos" | "menu" | "orders" | "accounting" | "employees" | "cashiers" | "warehouse" | "printers";
type PrinterRouteId = "takeaway" | "local" | "phone";
type PrinterSettings = Record<PrinterRouteId, { name: string; ip: string }>;
type Expense = { id: string; title: string; amount: number; createdAt: string };
type Employee = { id: string; name: string; role: string; phone: string; present: boolean };
type CashierAccount = { id: string; name: string; pinSalt: string; pinHash: string; canDiscount: boolean; canApproveDay: boolean; active: boolean };
type StockItem = { id: string; name: string; unit: string; quantity: number; minimum: number };
type StockMove = { id: string; item: string; kind: string; amount: number; createdAt: string };
const PRODUCTS_KEY = "asl-pos-products-v1";
const MODIFIER_GROUPS_KEY = "asl-pos-modifier-groups-v1";
const ORDERS_KEY = "asl-pos-orders-v1";
const EXPENSES_KEY = "asl-pos-expenses-v1";
const EMPLOYEES_KEY = "asl-pos-employees-v1";
const CASHIER_ACCOUNTS_KEY = "asl-pos-cashier-accounts-v1";
const STOCK_KEY = "asl-pos-stock-v1";
const STOCK_MOVES_KEY = "asl-pos-stock-moves-v1";
const INVOICE_SETTINGS_KEY = "asl-pos-invoice-settings-v1";
const PRINTER_SETTINGS_KEY = "asl-pos-printer-settings-v1";
const defaultPrinterSettings: PrinterSettings = { takeaway: { name: "", ip: "" }, local: { name: "", ip: "" }, phone: { name: "", ip: "" } };
const printerRoutes: Array<{ id: PrinterRouteId; label: string; description: string }> = [
  { id: "takeaway", label: "السفري", description: "طلبات الاستلام الخارجي" },
  { id: "local", label: "محلي", description: "طلبات تناول الطعام في المطعم" },
  { id: "phone", label: "طلبات الهاتف", description: "الطلبات الواردة عبر الهاتف" },
];
const defaultInvoiceSettings: InvoiceSettings = { restaurantName: "أصل اللؤلؤة", vatNumber: "", cashierName: "مدير المطعم", logoDataUrl: "", thankYouMessage: "شكراً لزيارتكم، نسعد بخدمتكم دائماً", instagram: "", snapchat: "", tiktok: "", x: "", whatsapp: "" };
const starterProducts: Product[] = MENU.map((item) => ({ ...item, modifiers: [], available: true }));
const money = (value: number) => `${Number(value || 0).toLocaleString("ar-SA", { maximumFractionDigits: 2 })} ${CURRENCY_LABEL}`;
const readStored = <T,>(key: string, fallback: T): T => { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; } };
const makeId = () => `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
async function deriveCashierPin(pin: string): Promise<{ pinSalt: string; pinHash: string }> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is unavailable");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" }, key, 256);
  const hex = (bytes: Uint8Array) => Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return { pinSalt: hex(salt), pinHash: hex(new Uint8Array(bits)) };
}
function loadPosCatalog(): { products: Product[]; modifierGroups: ModifierGroup[] } {
  const products = readStored<Product[]>(PRODUCTS_KEY, starterProducts);
  let savedGroups: ModifierGroup[] | null = null;
  try {
    const raw = localStorage.getItem(MODIFIER_GROUPS_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) savedGroups = parsed as ModifierGroup[];
    }
  } catch { /* Recover by migrating legacy product modifiers below. */ }
  const groups = savedGroups ?? [];
  const legacyGroupIds = new Map<string, string>();
  for (const product of products) {
    const legacyModifiers = product.modifiers ?? [];
    const legacyNames = Array.from(new Set(legacyModifiers.map((modifier) => modifier.group?.trim() || "إضافات")));
    for (const name of legacyNames) {
      const key = `${product.id}::${name.toLocaleLowerCase()}`;
      const migratedName = `${name} · ${product.name}`;
      const existingGroup = groups.find((group) => group.id === key || group.name === migratedName);
      if (existingGroup) {
        legacyGroupIds.set(key, existingGroup.id);
        for (const modifier of legacyModifiers.filter((item) => (item.group?.trim() || "إضافات") === name)) {
          if (!existingGroup.modifiers.some((item) => item.id === modifier.id || (item.name === modifier.name && item.price === modifier.price))) existingGroup.modifiers.push({ ...modifier, group: existingGroup.name });
        }
        continue;
      }
      const id = makeId();
      legacyGroupIds.set(key, id);
      groups.push({ id, name: migratedName, modifiers: legacyModifiers.filter((modifier) => (modifier.group?.trim() || "إضافات") === name).map((modifier) => ({ ...modifier, group: migratedName })) });
    }
  }
  const migratedProducts = products.map((product) => {
    const legacyIds = (product.modifiers ?? []).map((modifier) => legacyGroupIds.get(`${product.id}::${(modifier.group?.trim() || "إضافات").toLocaleLowerCase()}`)).filter((id): id is string => Boolean(id));
    const ids = Array.from(new Set([...(Array.isArray(product.modifierGroupIds) ? product.modifierGroupIds : []), ...legacyIds]));
    return { ...product, modifiers: [], modifierGroupIds: ids };
  });
  return { products: migratedProducts, modifierGroups: groups };
}
const baseProductName = (name: string) => name
  .replace(/\s*[—–-]\s*(صغير|كبير|وسط|جامبو|جالون|عائلي|نصف كيلو|كيلو|صحن)\s*$/u, "")
  .replace(/\s+(?:بالحمص|بالتبولة|بالجبن|بالعسل|بالزيتون|بالزعتر|بالقشقوان|سادة|عادي|حراق|دايت|لايت)\s*$/u, "")
  .trim();
const productVariantLabel = (product: Product) => product.name;

type InterfaceMode = "pos" | "admin";

export default function Home({ mode = "pos" }: { mode?: InterfaceMode }) {
  const [initialCatalog] = useState(loadPosCatalog);
  const [products, setProducts] = useState<Product[]>(initialCatalog.products);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>(initialCatalog.modifierGroups);
  const [orders, setOrders] = useState<Order[]>(() => readStored<Order[]>(ORDERS_KEY, []).map((order) => ({ ...order, lines: (order.lines ?? []).map((line) => ({ ...line, selectedModifiers: line.selectedModifiers?.map((modifier) => ({ ...modifier, quantity: Number.isFinite(modifier.quantity) ? modifier.quantity : line.quantity, quantityTracksItem: modifier.quantityTracksItem ?? true })) })) })));
  const [expenses, setExpenses] = useState<Expense[]>(() => readStored(EXPENSES_KEY, []));
  const [employees, setEmployees] = useState<Employee[]>(() => readStored(EMPLOYEES_KEY, []));
  const [cashierAccounts, setCashierAccounts] = useState<CashierAccount[]>(() => readStored(CASHIER_ACCOUNTS_KEY, []));
  const [cashierNameDraft, setCashierNameDraft] = useState("");
  const [cashierPinDraft, setCashierPinDraft] = useState("");
  const [resetPinAccountId, setResetPinAccountId] = useState<string | null>(null);
  const [resetPinDraft, setResetPinDraft] = useState("");
  const [stock, setStock] = useState<StockItem[]>(() => readStored(STOCK_KEY, []));
  const [stockMoves, setStockMoves] = useState<StockMove[]>(() => readStored(STOCK_MOVES_KEY, []));
  const [stockName, setStockName] = useState("");
  const [stockUnit, setStockUnit] = useState("حبة");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockMinimum, setStockMinimum] = useState("5");
  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [employeeRole, setEmployeeRole] = useState("");
  const [view, setView] = useState<View>(() => mode === "pos" ? "pos" : "menu");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("الكل");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState("نقدي");
  const [customer, setCustomer] = useState("");
  const [customize, setCustomize] = useState<Product | null>(null);
  const [selectedSizeId, setSelectedSizeId] = useState("");
  const [selectedPosModifierGroupId, setSelectedPosModifierGroupId] = useState("");
  const [showPosModifierOptions, setShowPosModifierOptions] = useState(false);
  const [modifierTargetIndex, setModifierTargetIndex] = useState<number | null>(null);
  const [productEditor, setProductEditor] = useState<Product | null>(null);
  const [productImageDraft, setProductImageDraft] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [adminSearch, setAdminSearch] = useState("");
  const [selectedManageProductId, setSelectedManageProductId] = useState("");
  const [modifierGroupName, setModifierGroupName] = useState("");
  const [newModifierGroupName, setNewModifierGroupName] = useState("");
  const [selectedModifierGroup, setSelectedModifierGroup] = useState("");
  const [modifierName, setModifierName] = useState("");
  const [modifierPriceInput, setModifierPrice] = useState("0");
  const [notice, setNotice] = useState("");
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings>(() => ({ ...defaultInvoiceSettings, ...readStored<Partial<InvoiceSettings>>(INVOICE_SETTINGS_KEY, {}) }));
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>(() => ({ ...defaultPrinterSettings, ...readStored<Partial<PrinterSettings>>(PRINTER_SETTINGS_KEY, {}) }));
  const [invoiceSettingsOpen, setInvoiceSettingsOpen] = useState(false);
  const [logoDraft, setLogoDraft] = useState("");
  useEffect(() => { localStorage.setItem(PRODUCTS_KEY, JSON.stringify(products)); }, [products]);
  useEffect(() => { localStorage.setItem(MODIFIER_GROUPS_KEY, JSON.stringify(modifierGroups)); }, [modifierGroups]);
  useEffect(() => { localStorage.setItem(ORDERS_KEY, JSON.stringify(orders)); }, [orders]);
  useEffect(() => { localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses)); }, [expenses]);
  useEffect(() => { localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(employees)); }, [employees]);
  useEffect(() => { localStorage.setItem(CASHIER_ACCOUNTS_KEY, JSON.stringify(cashierAccounts)); }, [cashierAccounts]);
  useEffect(() => { localStorage.setItem(STOCK_KEY, JSON.stringify(stock)); }, [stock]);
  useEffect(() => { localStorage.setItem(STOCK_MOVES_KEY, JSON.stringify(stockMoves)); }, [stockMoves]);
  useEffect(() => { localStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(printerSettings)); }, [printerSettings]);
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(""), 2800); return () => window.clearTimeout(t); }, [notice]);
  const invoiceSocialAccounts = [
    { platform: "إنستغرام", value: invoiceSettings.instagram },
    { platform: "سناب شات", value: invoiceSettings.snapchat },
    { platform: "تيك توك", value: invoiceSettings.tiktok },
    { platform: "X", value: invoiceSettings.x },
    { platform: "واتساب", value: invoiceSettings.whatsapp },
  ].filter((account) => account.value.trim());
  const categories = useMemo(() => ["الكل", ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))], [products]);
  const posCategories = useMemo(() => categories.filter((item) => item !== "الكل" && !/(?:ال)?ساندويشات\s+(?:بالتبولة|بالجبن|بالحمص)/u.test(item)), [categories]);
  const productGroups = useMemo(() => {
    const groups = new Map<string, ProductGroup>();
    products.filter((product) => product.available).forEach((product) => {
      const baseName = baseProductName(product.name);
      const key = baseName;
      const group = groups.get(key) ?? { key, name: baseName, category: product.category, variants: [] };
      group.variants.push(product); groups.set(key, group);
    });
    const query = search.trim();
    return Array.from(groups.values()).filter((group) => {
      const matchesCategory = category === "الكل" || group.variants.some((product) => product.category === category);
      const matchesSearch = !query || group.name.includes(query) || group.variants.some((product) => product.name.includes(query) || product.category.includes(query));
      return matchesCategory && matchesSearch;
    }).map((group) => ({ ...group, category: new Set(group.variants.map((product) => product.category)).size > 1 ? "أنواع وأحجام متعددة" : group.category }));
  }, [products, category, search]);
  const manageableProducts = useMemo(() => products.filter((p) => p.name.includes(adminSearch.trim()) || p.category.includes(adminSearch.trim())), [products, adminSearch]);
  const getProduct = (id: string) => products.find((p) => p.id === id);
  const getAllModifierOptions = () => modifierGroups.flatMap((group) => group.modifiers.map((modifier) => ({ ...modifier, group: group.name })));
  const activeCustomize = products.find((p) => p.id === selectedSizeId) ?? customize;
  const posModifierGroups = modifierGroups;
  const activePosModifierGroup = posModifierGroups.find((group) => group.id === selectedPosModifierGroupId) ?? posModifierGroups[0];
  const isModifierMode = showPosModifierOptions && modifierTargetIndex !== null;
  const modifierTargetLine = modifierTargetIndex === null ? undefined : cart[modifierTargetIndex];
  const modifierTargetName = modifierTargetLine ? getProduct(modifierTargetLine.productId)?.name ?? modifierTargetLine.productName ?? "الصنف" : "";
  const lineTotal = (line: CartLine) => cartLineTotal({ ...line, basePrice: line.basePrice ?? getProduct(line.productId)?.price ?? 0 }, getAllModifierOptions());
  const cartTotal = cart.reduce((sum, line) => sum + lineTotal(line), 0);
  const cartVat = includedVatAmount(cartTotal);
  const cartSubtotalBeforeVat = subtotalBeforeIncludedVat(cartTotal);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const todayKey = new Date().toDateString();
  const todaysOrders = orders.filter((order) => new Date(order.createdAt).toDateString() === todayKey);
  const todayRevenue = todaysOrders.reduce((sum, order) => sum + order.total, 0);
  function addToCart(product: Product) {
    setCart((current) => addProductToCart(current, product, [], getAllModifierOptions()));
    setNotice(`أضيف ${product.name} إلى الطلب`);
  }
  function closeModifierPicker() { setShowPosModifierOptions(false); setModifierTargetIndex(null); }
  function openModifierPicker(index: number) { setModifierTargetIndex(index); setSelectedPosModifierGroupId(modifierGroups[0]?.id ?? ""); setShowPosModifierOptions(true); }
  function changeQty(index: number, delta: number) {
    const removesLine = (cart[index]?.quantity ?? 0) + delta <= 0;
    if (removesLine && modifierTargetIndex !== null) {
      if (modifierTargetIndex === index) closeModifierPicker();
      else if (modifierTargetIndex > index) setModifierTargetIndex(modifierTargetIndex - 1);
    }
    setCart((old) => old.flatMap((line, i) => i !== index ? [line] : line.quantity + delta <= 0 ? [] : [changeCartLineQuantity(line, line.quantity + delta, getAllModifierOptions())]));
  }
  function removeCartLine(index: number) {
    if (modifierTargetIndex !== null) {
      if (modifierTargetIndex === index) closeModifierPicker();
      else if (modifierTargetIndex > index) setModifierTargetIndex(modifierTargetIndex - 1);
    }
    setCart((lines) => lines.filter((_, i) => i !== index));
  }
  function clearCart() { setCart([]); closeModifierPicker(); }
  function changeModifierQty(lineIndex: number, modifierId: string, delta: number) { setCart((current) => current.map((line, index) => index === lineIndex ? changeCartModifierQuantity(line, modifierId, delta, getAllModifierOptions()) : line)); }
  function addModifierToOrder(lineIndex: number, modifierId: string) {
    const catalog = getAllModifierOptions();
    setCart((current) => current.map((line, index) => {
      if (index !== lineIndex) return line;
      const currentSelections = line.selectedModifiers ?? catalog.filter((modifier) => line.modifiers.includes(modifier.id)).map((modifier) => ({ ...modifier, quantity: line.quantity, quantityTracksItem: true }));
      const existing = currentSelections.find((modifier) => modifier.id === modifierId);
      if (!existing) return addModifiersToCartLine(line, [modifierId], catalog);
      if (existing.quantity >= line.quantity) return line;
      return changeCartModifierQuantity(line, modifierId, 1, catalog);
    }));
  }
  function openCustomize(product: Product) { closeModifierPicker(); setCustomize(product); setSelectedSizeId(product.id); }
  function confirmCustomize() { const product = products.find((item) => item.id === selectedSizeId); if (!product) return; addToCart(product); setCustomize(null); }
  function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim(); const cat = String(data.get("category") || "الوجبات").trim();
    const price = Math.max(0, Number(data.get("price") || 0)); const description = String(data.get("description") || "").trim();
    const available = data.get("available") === "on";
    const record: Product = { id: productEditor?.id ?? makeId(), name, category: cat, price, description, modifiers: [], modifierGroupIds: productEditor?.modifierGroupIds ?? [], available, imageDataUrl: productImageDraft || undefined };
    setProducts((current) => isNew ? [record, ...current] : current.map((p) => p.id === record.id ? record : p));
    setProductEditor(null); setProductImageDraft(""); setNotice(isNew ? "تمت إضافة الوجبة للقائمة" : "تم حفظ تعديلات الوجبة");
  }
  async function selectProductImage(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
      setNotice("اختر صورة صنف لا يتجاوز حجمها 8 ميغابايت");
      input.value = "";
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 520 / bitmap.width, 520 / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      setProductImageDraft(canvas.toDataURL("image/jpeg", 0.76));
    } catch {
      setNotice("تعذر قراءة الصورة؛ جرّب صورة بصيغة PNG أو JPG");
    } finally {
      input.value = "";
    }
  }
  async function createCashierAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = cashierNameDraft.trim();
    if (!name || !/^\d{4,8}$/.test(cashierPinDraft)) {
      setNotice("أدخل اسم الكاشير ورقم PIN من 4 إلى 8 أرقام");
      return;
    }
    if (cashierAccounts.some((account) => account.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setNotice("يوجد حساب كاشير بهذا الاسم بالفعل");
      return;
    }
    try {
      const credential = await deriveCashierPin(cashierPinDraft);
      setCashierAccounts((current) => [{ id: makeId(), name, ...credential, canDiscount: false, canApproveDay: false, active: true }, ...current]);
      setCashierNameDraft("");
      setCashierPinDraft("");
      setNotice("تم إنشاء حساب الكاشير؛ PIN غير محفوظ كنص واضح");
    } catch {
      setNotice("تعذر إنشاء الحساب بأمان في هذا المتصفح");
    }
  }
  async function resetCashierPin(event: FormEvent<HTMLFormElement>, accountId: string) {
    event.preventDefault();
    if (!/^\d{4,8}$/.test(resetPinDraft)) {
      setNotice("يجب أن يتكون PIN من 4 إلى 8 أرقام");
      return;
    }
    try {
      const credential = await deriveCashierPin(resetPinDraft);
      setCashierAccounts((current) => current.map((account) => account.id === accountId ? { ...account, ...credential } : account));
      setResetPinAccountId(null);
      setResetPinDraft("");
      setNotice("تم تحديث PIN الحساب");
    } catch {
      setNotice("تعذر تحديث PIN في هذا المتصفح");
    }
  }
  function checkout() {
    if (!cart.length) return;
    const order: Order = { id: `#${String(orders.length + 1).padStart(4, "0")}`, createdAt: new Date().toISOString(), lines: cart, total: cartTotal, payment, customer: customer.trim() || "عميل نقدي", cashierName: invoiceSettings.cashierName.trim() || "غير محدد" };
    setOrders((current) => [order, ...current]); setCart([]); closeModifierPicker(); setCustomer(""); setLastOrder(order); setView("pos"); setNotice(`تم تسجيل الطلب ${order.id} بنجاح`);
  }
  async function selectInvoiceLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setNotice("اختر صورة شعار لا يتجاوز حجمها 5 ميغابايت");
      event.currentTarget.value = "";
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 560 / bitmap.width, 180 / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      setLogoDraft(canvas.toDataURL("image/png"));
    } catch {
      setNotice("تعذر قراءة صورة الشعار؛ جرّب صورة بصيغة PNG أو JPG");
    }
  }
  function saveInvoiceSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next: InvoiceSettings = {
      restaurantName: String(data.get("restaurantName") || "").trim() || "أصل اللؤلؤة",
      vatNumber: String(data.get("vatNumber") || "").trim(),
      cashierName: String(data.get("cashierName") || "").trim() || "مدير المطعم",
      logoDataUrl: logoDraft,
      thankYouMessage: String(data.get("thankYouMessage") || "").trim(),
      instagram: String(data.get("instagram") || "").trim(),
      snapchat: String(data.get("snapchat") || "").trim(),
      tiktok: String(data.get("tiktok") || "").trim(),
      x: String(data.get("x") || "").trim(),
      whatsapp: String(data.get("whatsapp") || "").trim(),
    };
    try {
      localStorage.setItem(INVOICE_SETTINGS_KEY, JSON.stringify(next));
      setInvoiceSettings(next);
      setInvoiceSettingsOpen(false);
      setNotice("تم حفظ بيانات الفاتورة");
    } catch {
      setNotice("تعذر الحفظ؛ قد تكون مساحة التخزين ممتلئة. اختر صورة شعار أصغر");
    }
  }
  function toggleAvailability(product: Product) { setProducts((items) => items.map((p) => p.id === product.id ? { ...p, available: !p.available } : p)); }
  function deleteProduct(product: Product) { if (!window.confirm(`حذف «${product.name}» من القائمة؟`)) return; setProducts((items) => items.filter((p) => p.id !== product.id)); setNotice("تم حذف الصنف"); }
  return <div className={`pos-app pos-app-${mode}`} dir="rtl">
    {mode === "admin" && <aside className="sidebar"><div className="brand"><div className="brand-mark"><Soup size={25}/></div><div><b>أصل اللؤلؤة</b><small>نقطة البيع</small></div></div>
      <div className="branch-status"><span className="live-dot"/><span>فرع العليا</span><span className="open-tag">مفتوح</span></div><div className="side-label">القائمة الرئيسية</div>
      <nav className="side-nav" aria-label="التنقل بين أنظمة المطعم"><button className="side-link" onClick={() => window.location.assign("/pos")}><LayoutDashboard size={19}/><span>نقطة البيع</span></button><button className={view === "menu" ? "side-link active" : "side-link"} onClick={() => setView("menu")}><Soup size={19}/><span>إدارة القائمة</span></button><button className={view === "orders" ? "side-link active" : "side-link"} onClick={() => setView("orders")}><ShoppingBag size={19}/><span>الطلبات</span><span className="side-count">{orders.length}</span></button><button className={view === "accounting" ? "side-link active" : "side-link"} onClick={() => setView("accounting")}><Wallet size={19}/><span>المحاسبة</span></button><button className={view === "employees" ? "side-link active" : "side-link"} onClick={() => setView("employees")}><Users size={19}/><span>الموظفون</span></button><button className={view === "cashiers" ? "side-link active" : "side-link"} onClick={() => setView("cashiers")}><Users size={19}/><span>حسابات الكاشير</span></button><button className={view === "warehouse" ? "side-link active" : "side-link"} onClick={() => setView("warehouse")}><Boxes size={19}/><span>المستودع</span></button><button className={view === "printers" ? "side-link active" : "side-link"} onClick={() => setView("printers")}><Printer size={19}/><span>الطابعات</span></button></nav>
      <div className="sidebar-bottom"><div className="user-card"><div className="user-avatar">م</div><div><b>مدير المطعم</b><small>حساب الإدارة</small></div><button title="إعدادات الفاتورة" aria-label="إعدادات الفاتورة" onClick={() => { setLogoDraft(invoiceSettings.logoDataUrl); setInvoiceSettingsOpen(true); }}><Settings2 size={17}/></button></div><div className="help-link"><CircleHelp size={16}/> مركز المساعدة</div></div>
    </aside>}
    <main className="main-area"><header className="topbar"><div className="top-title"><div className="crumb">أصل اللؤلؤة <span>/</span> {view === "pos" ? "نقطة البيع" : view === "menu" ? "إدارة القائمة" : view === "orders" ? "الطلبات" : view === "accounting" ? "المحاسبة" : view === "employees" ? "الموظفون" : view === "cashiers" ? "حسابات الكاشير" : view === "printers" ? "الطابعات" : "المستودع"}</div><h1>{view === "pos" ? "نقطة البيع" : view === "menu" ? "إدارة القائمة" : view === "orders" ? "سجل الطلبات" : view === "accounting" ? "المحاسبة" : view === "employees" ? "إدارة الموظفين" : view === "cashiers" ? "حسابات الكاشير" : view === "printers" ? "إدارة الطابعات" : "إدارة المستودع"}</h1></div><div className="top-actions"><div className="date-chip"><CalendarDays size={16}/>{new Date().toLocaleDateString("ar-SA", { weekday: "long", day: "numeric", month: "long" })}</div><button className="icon-button" aria-label="الإشعارات"><Bell size={18}/><i/></button><div className="top-user"><div className="user-avatar small">م</div><div><b>مدير المطعم</b><small>{mode === "pos" ? "كاشير" : "مشرف"}</small></div><ChevronDown size={15}/></div></div></header>
      {view === "pos" && <div className="pos-layout"><section className="catalog-panel"><div className="welcome-row"><div><p className="muted-caption">نقطة البيع جاهزة لاستقبال الطلبات</p><h2>أهلاً بك، جاهز لاستقبال الطلبات؟</h2></div><div className="catalog-summary"><span className="summary-icon"><Clock3 size={17}/></span><div><small>طلبات اليوم</small><b>{todaysOrders.length} <small>طلب</small></b></div><span className="summary-divider"/><div><small>إيراد اليوم</small><b>{money(todayRevenue)}</b></div></div></div>
        <div className="search-row"><label className="search-box"><Search size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث عن وجبة أو صنف..."/><kbd>⌘ K</kbd></label><button className="filter-button" title="خيارات التصفية"><Settings2 size={18}/></button></div>
        <div className={`catalog-browser ${isModifierMode ? "modifier-mode" : ""}`}>
          {isModifierMode && <div className="pos-category-browser"><div className="pos-group-rail-title">مجموعات الأصناف</div><nav className="category-row pos-catalog-category-nav" role="tablist" aria-label="مجموعات الأصناف">{posCategories.map((item) => <button key={item} role="tab" aria-selected={category === item} className={category === item ? "category-tab active" : "category-tab"} onClick={() => setCategory(item)}><Soup size={16}/><span>{item}</span></button>)}</nav></div>}
          {!isModifierMode && <nav className="category-row" role="tablist" aria-label="فئات الطعام">{posCategories.map((item) => <button key={item} role="tab" aria-selected={category === item} className={category === item ? "category-tab active" : "category-tab"} onClick={() => setCategory(item)}>{item === "الكل" ? <ShoppingBag size={16}/> : <Soup size={16}/>}<span>{item}</span></button>)}</nav>}
          {isModifierMode && <div className="pos-modifier-browser"><div className="pos-group-rail-title">مجموعات التعديلات</div><nav className="modifier-category-nav pos-catalog-modifier-nav" role="tablist" aria-label="مجموعات التعديلات العامة">{modifierGroups.length ? modifierGroups.map((group) => <button type="button" role="tab" key={group.id} aria-selected={activePosModifierGroup?.id === group.id} className={activePosModifierGroup?.id === group.id ? "modifier-category-tab active" : "modifier-category-tab"} onClick={() => setSelectedPosModifierGroupId(group.id)} title="اختر المجموعة لعرض خياراتها"><span>{group.name}</span><small>{group.modifiers.length}</small></button>) : <button type="button" className="modifier-category-tab" onClick={() => { closeModifierPicker(); window.location.assign("/admin"); }}><span>إضافة مجموعة تعديل</span><Plus size={14}/></button>}</nav></div>}
          <section className="pos-products-area"><div className="product-heading"><div><h3>{isModifierMode ? `اختر التعديلات لـ ${modifierTargetName}` : "الأصناف المتاحة"}</h3><span>{isModifierMode ? `${activePosModifierGroup?.modifiers.length ?? 0} خيار · اختر ما تريد إضافته لهذا الصنف` : `${productGroups.length} وجبة في القائمة`}</span></div>{isModifierMode ? <div className="modifier-picker-actions"><button type="button" className="secondary-action" onClick={closeModifierPicker}>إغلاق</button></div> : <button className="text-action" onClick={() => window.location.assign("/admin")}>إدارة القائمة <ChevronDown size={15}/></button>}</div>
          {isModifierMode ? activePosModifierGroup ? <div className="product-grid modifier-product-grid">{activePosModifierGroup.modifiers.map((modifier) => <button type="button" className="modifier-option-tile" key={modifier.id} onClick={() => modifierTargetIndex !== null && addModifierToOrder(modifierTargetIndex, modifier.id)}><span className="modifier-option-tile-group">{activePosModifierGroup.name}</span><b>{modifier.name}</b><small>{modifier.price ? `+ ${money(modifier.price)}` : "بدون زيادة"}</small></button>)}{!activePosModifierGroup.modifiers.length && <div className="empty-products"><Settings2 size={32}/><b>لا توجد خيارات في هذه المجموعة</b></div>}</div> : <div className="modifier-empty"><Settings2 size={24}/><b>مكتبة التعديلات فارغة</b><span>أضف مجموعة وخيارات من إدارة القائمة، ثم عد إلى الصنف.</span><button className="text-action" onClick={() => { closeModifierPicker(); window.location.assign("/admin"); }}>إدارة مكتبة التعديلات</button></div> : <><div className="product-grid">{productGroups.map((group) => { const first = group.variants[0]; const groupImage = group.variants.find((variant) => variant.imageDataUrl)?.imageDataUrl; const prices = group.variants.map((v) => v.price); const priceLabel = prices.length > 1 ? `من ${money(Math.min(...prices))}` : money(first.price); return <article className="product-card" key={group.key}>
            <button type="button" className={`product-picture ${groupImage ? "has-image" : ""}`} onClick={() => openCustomize(first)} aria-label={`اختر ${group.name}${group.variants.length > 1 ? `، ${group.variants.length} خيارات` : ""} — ${priceLabel}`}>
              {groupImage ? <img className="product-card-photo" src={groupImage} alt=""/> : <span className="plate-icon"><Soup size={44} strokeWidth={1.7}/></span>}
              <span className="product-price-badge">{priceLabel}</span>
            </button>
            <div className="product-card-caption"><b className="product-name" title={group.name}>{group.name}</b>{group.variants.length > 1 && <small className="product-option-count">{group.variants.length} خيارات</small>}</div>
          </article>; })}</div>{!productGroups.length && <div className="empty-products"><Soup size={32}/><b>لا توجد أصناف مطابقة</b><span>جرّب البحث باسم مختلف أو اختر فئة أخرى.</span></div>}</>}</section>
        </div></section>
        <aside className="order-panel"><div className="order-header"><div><div className="order-title"><h2>الطلب الحالي</h2><span className="new-order-tag">طلب جديد</span></div><p>رقم الطلب <b>#{String(orders.length + 1).padStart(4, "0")}</b></p></div><button className="dots-button" title="إفراغ الطلب" onClick={() => cart.length && window.confirm("هل تريد إفراغ الطلب الحالي؟") && clearCart()}><Trash2 size={17}/></button></div>
          <label className="customer-field"><span>اسم العميل</span><input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="أضف اسم العميل (اختياري)"/></label><div className="order-items-heading"><b>الأصناف</b><span>{cartCount} صنف</span></div>
          <div className="cart-list">{cart.map((line, i) => { const product = getProduct(line.productId); const displayName = product?.name ?? line.productName; if (!displayName) return null; const selected = line.selectedModifiers ?? getAllModifierOptions().filter((m) => line.modifiers.includes(m.id)).map((modifier) => ({ ...modifier, quantity: line.quantity })); return <div className="cart-item" key={`${line.productId}-${line.modifiers.join("-")}-${i}`}><div className="cart-item-details"><div className="cart-product-grid"><div className="cart-product-cell cart-product-name"><small>الصنف</small><b>{displayName}</b></div><div className="cart-product-cell cart-product-quantity"><small>العدد</small><div className="qty-control" aria-label={`الكمية ${line.quantity}`}><button onClick={() => changeQty(i, -1)} aria-label={`تقليل كمية ${displayName}`}><Minus size={12}/></button><b>{line.quantity}</b><button onClick={() => changeQty(i, 1)} aria-label={`زيادة كمية ${displayName}`}><Plus size={12}/></button></div></div><div className="cart-product-cell"><small>السعر الفردي</small><b>{money(lineTotal(line) / line.quantity)}</b></div><div className="cart-product-cell"><small>الإجمالي</small><b>{money(lineTotal(line))}</b></div></div>{selected.length > 0 && <div className="cart-modifiers">{selected.map((modifier) => <div className="cart-modifier-row" key={modifier.id}><span className="cart-modifier-name"><small>التعديل</small><b>{modifier.name}</b><small>{modifier.price ? `+ ${money(modifier.price)} لكل صنف` : "بدون زيادة"}</small></span><span className="cart-modifier-quantity-wrap"><small>العدد المعدل</small><span className="cart-modifier-quantity"><button type="button" aria-label={`تقليل كمية ${modifier.name}`} onClick={() => changeModifierQty(i, modifier.id, -1)}><Minus size={11}/></button><b>{modifier.quantity} / {line.quantity}</b><button type="button" aria-label={`زيادة كمية ${modifier.name}`} disabled={modifier.quantity >= line.quantity} onClick={() => changeModifierQty(i, modifier.id, 1)}><Plus size={11}/></button></span></span></div>)}</div>}<button type="button" className="add-modifier-button" onClick={() => openModifierPicker(i)}><Settings2 size={12}/> {selected.length ? "إضافة تعديل آخر" : "إضافة تعديل"}</button></div><button className="remove-item" onClick={() => removeCartLine(i)} aria-label="حذف الصنف"><X size={15}/></button></div>; })}
            {!cart.length && <div className="cart-empty"><div className="empty-bag"><ShoppingCart size={24}/></div><b>الطلب فارغ</b><span>اختر الأصناف من القائمة لإضافتها هنا</span></div>}</div>
          <div className="order-footer"><div className="subtotal-line"><span>المجموع الفرعي قبل الضريبة</span><b>{money(cartSubtotalBeforeVat)}</b></div><div className="tax-line"><span>ضريبة القيمة المضافة (15%)</span><b>{money(cartVat)}</b></div><div className="total-line"><span>الإجمالي</span><b>{money(cartTotal)}</b></div><div className="payment-label">طريقة الدفع</div><div className="payment-options"><button className={payment === "نقدي" ? "payment-choice chosen" : "payment-choice"} onClick={() => setPayment("نقدي")}><Banknote size={17}/> نقدي</button><button className={payment === "بطاقة" ? "payment-choice chosen" : "payment-choice"} onClick={() => setPayment("بطاقة")}><CreditCard size={17}/> بطاقة</button><button className={payment === "مدى" ? "payment-choice chosen" : "payment-choice"} onClick={() => setPayment("مدى")}><BadgeCheck size={17}/> مدى</button></div><button className="checkout-button" disabled={!cart.length} onClick={checkout}><Check size={18}/> إتمام الدفع <span>{money(cartTotal)}</span></button><div className="safe-note"><BadgeCheck size={14}/> سيتم تسجيل الطلب بعد إتمام الدفع</div></div>
        </aside></div>}
      {view === "printers" && mode === "admin" && <section className="management-page printer-settings-page"><div className="page-intro"><div><span className="eyebrow">إعدادات الإدارة</span><h2>الطابعات وتوجيه الفواتير</h2><p>أدخل اسم وعنوان IP للطابعة المخصصة لكل نوع من الطلبات.</p></div></div><div className="printer-settings-notice"><Printer size={18}/><span>تُحفظ هذه الإعدادات على هذا الجهاز والمتصفح، وتظهر في الإدارة فقط. الإرسال التلقائي يحتاج إلى تشغيل QZ Tray على جهاز نقطة البيع وإعداد الربط لاحقاً.</span></div><div className="printer-route-grid">{printerRoutes.map((route, index) => <article className="printer-route-card" key={route.id}><div className="printer-route-heading"><span className="printer-number">{index + 1}</span><div><h3>{route.label}</h3><p>{route.description}</p></div></div><label className="form-label">اسم الطابعة<input value={printerSettings[route.id].name} maxLength={100} onChange={(event) => setPrinterSettings((current) => ({ ...current, [route.id]: { ...current[route.id], name: event.target.value } }))} placeholder={`مثال: طابعة ${route.label}`}/></label><label className="form-label">عنوان IP<input value={printerSettings[route.id].ip} maxLength={45} inputMode="decimal" dir="ltr" onChange={(event) => setPrinterSettings((current) => ({ ...current, [route.id]: { ...current[route.id], ip: event.target.value } }))} placeholder="مثال: 192.168.1.120"/></label><div className="printer-route-status">{printerSettings[route.id].name && printerSettings[route.id].ip ? "تم إدخال بيانات الطابعة" : "بيانات الطابعة غير مكتملة"}</div></article>)}</div></section>}
      {view === "menu" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">إعدادات المطعم</span><h2>وجباتك وإضافاتك في مكان واحد</h2><p>أضف أصنافاً جديدة، عدّل الأسعار، أو أوقف توفر صنف مؤقتاً.</p></div><button className="primary-action" onClick={() => { setIsNew(true); setProductImageDraft(""); setProductEditor({ id: "", name: "", category: "الوجبات", price: 0, description: "", modifiers: [], modifierGroupIds: [], available: true }); }}><PackagePlus size={18}/> إضافة وجبة جديدة</button></div>
        <div className="management-stats"><div><span className="stat-icon purple"><Soup size={19}/></span><div><small>إجمالي الأصناف</small><b>{products.length}</b></div></div><div><span className="stat-icon green"><Check size={19}/></span><div><small>متاحة للبيع</small><b>{products.filter((p) => p.available).length}</b></div></div><div><span className="stat-icon amber"><Settings2 size={19}/></span><div><small>مجموعات تعديل عامة</small><b>{modifierGroups.length}</b></div></div></div>
        <div className="management-toolbar"><h3>المنتجات ومكتبة التعديلات المشتركة</h3><label className="search-box compact"><Search size={17}/><input value={adminSearch} onChange={(e) => setAdminSearch(e.target.value)} placeholder="ابحث في الأصناف..."/></label></div>
        <div className="menu-editor-layout"><aside className="menu-product-list" aria-label="قائمة المنتجات">{manageableProducts.slice(0, 200).map((product) => <button type="button" key={product.id} className={`menu-product-row ${selectedManageProductId === product.id || (!selectedManageProductId && product.id === manageableProducts[0]?.id) ? "selected" : ""}`} onClick={() => setSelectedManageProductId(product.id)}><span className="table-icon">{product.imageDataUrl ? <img className="menu-product-photo" src={product.imageDataUrl} alt=""/> : <Soup size={13}/>}</span><span className="menu-product-copy"><b>{product.name}</b><small>{product.category} · {money(product.price)}</small></span><span className={product.available ? "menu-status on" : "menu-status"}>{product.available ? "متاح" : "متوقف"}</span><span className="row-actions"><span role="button" tabIndex={0} title="تعديل المنتج" onClick={(e) => { e.stopPropagation(); setIsNew(false); setProductImageDraft(product.imageDataUrl ?? ""); setProductEditor(product); }}><Pencil size={15}/></span><span role="button" tabIndex={0} title="حذف المنتج" onClick={(e) => { e.stopPropagation(); deleteProduct(product); }}><Trash2 size={15}/></span></span></button>)}{!manageableProducts.length && <div className="menu-empty">لا توجد منتجات مطابقة للبحث.</div>}</aside>
        {(() => {
          const activeGroup = modifierGroups.find((group) => group.id === selectedModifierGroup) ?? modifierGroups[0];
          return <section className="modifier-groups-panel">
            <div className="modifier-panel-head"><div><span className="eyebrow">مكتبة عامة مستقلة عن المنتجات</span><h3>مجموعات التعديلات</h3><p>كل مجموعة هنا متاحة لأي صنف في نقطة البيع دون ربط مسبق.</p></div><span className="modifier-total">{modifierGroups.length} مجموعة</span></div>
            <form className="modifier-add-form modifier-create-group-form" onSubmit={(event) => { event.preventDefault(); const name = newModifierGroupName.trim(); if (!name) return; if (modifierGroups.some((group) => group.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) { setNotice("هذه المجموعة موجودة بالفعل؛ اخترها من القائمة لإضافة الخيارات"); return; } const group = { id: makeId(), name, modifiers: [] as Modifier[] }; setModifierGroups((current) => [...current, group]); setSelectedModifierGroup(group.id); setModifierGroupName(group.name); setNewModifierGroupName(""); setModifierName(""); setNotice(`تم إنشاء مجموعة التعديلات ${name}؛ أضف خياراتها الآن`); }}><label>اسم مجموعة التعديلات<input value={newModifierGroupName} onChange={(event) => setNewModifierGroupName(event.target.value)} placeholder="مثال: إضافات الشاورما" required/></label><button className="primary-action small-action" type="submit"><Plus size={15}/> إنشاء مجموعة</button></form>
            {activeGroup && <form className="modifier-add-form modifier-option-form" onSubmit={(event) => { event.preventDefault(); const name = modifierName.trim(); if (!name) return; if (activeGroup.modifiers.some((modifier) => modifier.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) { setNotice("هذا الخيار موجود بالفعل في المجموعة"); return; } const option: Modifier = { id: makeId(), name, price: Math.max(0, Number(modifierPriceInput) || 0), group: activeGroup.name }; setModifierGroups((current) => current.map((group) => group.id === activeGroup.id ? { ...group, modifiers: [...group.modifiers, option] } : group)); setModifierGroupName(activeGroup.name); setModifierName(""); setModifierPrice("0"); setNotice(`أضيف الخيار إلى المجموعة: ${activeGroup.name}`); }}><label className="modifier-option-group-label">المجموعة المحددة<input readOnly value={activeGroup.name}/></label><label>اسم الخيار<input required value={modifierName} onChange={(event) => setModifierName(event.target.value)} placeholder="مثال: بدون بصل، جبنة إضافية"/></label><label>السعر الإضافي<input type="number" min="0" step="0.5" value={modifierPriceInput} onChange={(event) => setModifierPrice(event.target.value)}/></label><button className="primary-action small-action" type="submit"><Plus size={15}/> إضافة خيار للمجموعة</button></form>}
            <div className="modifier-group-browser">{modifierGroups.length > 0 && <nav className="modifier-category-nav" aria-label="مكتبة مجموعات التعديلات">{modifierGroups.map((group) => <button type="button" key={group.id} aria-pressed={activeGroup?.id === group.id} className={activeGroup?.id === group.id ? "modifier-category-tab active" : "modifier-category-tab"} onClick={() => { setSelectedModifierGroup(group.id); setModifierGroupName(group.name); }}><span>{group.name}</span><small>{group.modifiers.length}</small></button>)}</nav>}<div className="modifier-groups-list">{activeGroup ? <div className="modifier-group-card"><div className="modifier-group-title"><b>{activeGroup.name}</b><span>{activeGroup.modifiers.length} خيارات · مشتركة</span><button type="button" className="row-delete" aria-label={`حذف مجموعة ${activeGroup.name}`} title="حذف المجموعة من المكتبة" onClick={() => { if (!window.confirm(`حذف مجموعة «${activeGroup.name}» من المكتبة؟ لن تظهر في الطلبات الجديدة.`)) return; setModifierGroups((current) => current.filter((group) => group.id !== activeGroup.id)); setSelectedModifierGroup(""); setNotice("تم حذف مجموعة التعديلات المشتركة"); }}><Trash2 size={14}/></button></div>{activeGroup.modifiers.map((modifier) => <div className="modifier-option-row" key={modifier.id}><span>{modifier.name}</span><b>{modifier.price ? `+ ${money(modifier.price)}` : "بدون زيادة"}</b><button type="button" className="row-delete" aria-label={`حذف ${modifier.name} من المجموعة`} title="إزالة الخيار من المجموعة المشتركة" onClick={() => { if (!window.confirm(`إزالة «${modifier.name}» من المجموعة المشتركة؟ سيختفي من المنتجات المرتبطة بها.`)) return; setModifierGroups((current) => current.map((group) => group.id === activeGroup.id ? { ...group, modifiers: group.modifiers.filter((item) => item.id !== modifier.id) } : group)); }}><Trash2 size={14}/></button></div>)}</div> : <div className="modifier-empty"><Settings2 size={24}/><b>مكتبة التعديلات فارغة</b><span>أنشئ مجموعة وخياراً؛ ستظهر تلقائياً عند تخصيص أي صنف.</span></div>}</div></div>
          </section>;
        })()}</div>
      </section>}
      {view === "orders" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">متابعة المبيعات</span><h2>كل طلبات الفرع</h2><p>سجل الطلبات التي أُغلقت من نقطة البيع على هذا الجهاز.</p></div><div className="orders-total-card"><small>مبيعات اليوم</small><b>{money(todayRevenue)}</b></div></div><div className="table-wrap orders-table"><table><thead><tr><th>رقم الطلب</th><th>العميل</th><th>التاريخ والوقت</th><th>تفاصيل الأصناف والتعديلات</th><th>عدد الأصناف</th><th>طريقة الدفع</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><b className="order-id">{order.id}</b></td><td>{order.customer}</td><td>{new Date(order.createdAt).toLocaleString("ar-SA", { dateStyle: "medium", timeStyle: "short" })}</td><td><div className="order-history-lines">{order.lines.map((line, index) => { const productName = getProduct(line.productId)?.name ?? line.productName ?? line.productId; const modifiers = line.selectedModifiers ?? getAllModifierOptions().filter((modifier) => line.modifiers.includes(modifier.id)).map((modifier) => ({ ...modifier, quantity: line.quantity })); return <div className="order-history-item" key={`${line.productId}-${index}`}><b>{productName}</b><span>العدد: {line.quantity}</span>{modifiers.map((modifier) => <small className="order-history-modifier" key={modifier.id}>التعديل: {modifier.name} · العدد: {modifier.quantity}/{line.quantity}</small>)}</div>; })}</div></td><td>{order.lines.reduce((sum, line) => sum + line.quantity, 0)}</td><td>{order.payment}</td><td><b>{money(order.total)}</b></td><td><span className="completed-status"><Check size={13}/> مكتمل</span></td></tr>)}</tbody></table>{orders.length === 0 && <div className="empty-products"><ShoppingBag size={30}/><b>لا توجد طلبات بعد</b><span>ستظهر هنا الطلبات بعد إتمام الدفع.</span><button className="primary-action" onClick={() => setView("pos")}>العودة لنقطة البيع</button></div>}</div></section>}
      {view === "accounting" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">ملخص الحسابات</span><h2>حركة اليوم المالية</h2><p>ملخص مبسط للمبيعات والمصروفات المسجلة على هذا الجهاز.</p></div></div><div className="management-stats"><div><span className="stat-icon green"><ShoppingBag size={19}/></span><div><small>إجمالي المبيعات اليوم</small><b>{money(todayRevenue)}</b></div></div><div><span className="stat-icon amber"><Wallet size={19}/></span><div><small>مصروفات اليوم</small><b>{money(expenses.filter(e => new Date(e.createdAt).toDateString() === todayKey).reduce((s,e) => s + e.amount, 0))}</b></div></div><div><span className="stat-icon purple"><Check size={19}/></span><div><small>الصافي التقديري</small><b>{money(todayRevenue - expenses.filter(e => new Date(e.createdAt).toDateString() === todayKey).reduce((s,e) => s + e.amount, 0))}</b></div></div></div><form className="management-toolbar" onSubmit={e => { e.preventDefault(); const amount = Number(expenseAmount); if (!expenseTitle.trim() || amount <= 0) return; setExpenses(old => [{id: makeId(), title: expenseTitle.trim(), amount, createdAt: new Date().toISOString()}, ...old]); setExpenseTitle(""); setExpenseAmount(""); }}><h3>تسجيل مصروف</h3><input className="inline-field" value={expenseTitle} onChange={e => setExpenseTitle(e.target.value)} placeholder="وصف المصروف" required/><input className="inline-field amount-field" type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e => setExpenseAmount(e.target.value)} placeholder="المبلغ" required/><button className="primary-action" type="submit"><Plus size={16}/> إضافة</button></form><div className="table-wrap"><table><thead><tr><th>المصروف</th><th>التاريخ</th><th>القيمة</th><th></th></tr></thead><tbody>{expenses.map(e => <tr key={e.id}><td>{e.title}</td><td>{new Date(e.createdAt).toLocaleString("ar-SA")}</td><td><b>{money(e.amount)}</b></td><td><button className="row-delete" onClick={() => setExpenses(old => old.filter(x => x.id !== e.id))}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!expenses.length && <div className="empty-products"><Wallet size={28}/><b>لا توجد مصروفات مسجلة</b></div>}</div></section>}
      {view === "cashiers" && mode === "admin" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">إدارة الوصول إلى نقطة البيع</span><h2>حسابات الكاشير والصلاحيات</h2><p>أنشئ حسابًا لكل كاشير واضبط صلاحيات الخصم واعتماد مبيعات اليوم كلًّا على حدة.</p></div></div><div className="cashier-security-note"><BadgeCheck size={18}/><span>PIN يُحفظ كقيمة مشتقة ومملّحة على هذا المتصفح، لا كنص واضح. هذه شاشة إدارة محلية فقط؛ تسجيل الدخول والتحقق من الصلاحيات على الخادم وربطها بالطلبات واعتماد اليوم لم يُفعّل بعد.</span></div><form className="cashier-add-form" onSubmit={createCashierAccount}><h3>إضافة حساب كاشير</h3><label>اسم الكاشير<input className="inline-field" value={cashierNameDraft} onChange={(event) => setCashierNameDraft(event.target.value)} maxLength={80} placeholder="الاسم الذي سيظهر في الطلب" required/></label><label>رقم PIN <span>4–8 أرقام</span><input className="inline-field" value={cashierPinDraft} onChange={(event) => setCashierPinDraft(event.target.value.replace(/\D/g, "").slice(0, 8))} type="password" inputMode="numeric" autoComplete="new-password" minLength={4} maxLength={8} pattern="[0-9]{4,8}" placeholder="••••" required/></label><button className="primary-action" type="submit"><Plus size={16}/> إنشاء الحساب</button></form><div className="management-toolbar cashier-table-heading"><h3>المستخدمون ({cashierAccounts.length})</h3><span>غيّر الصلاحيات لكل كاشير بشكل مستقل</span></div><div className="table-wrap cashier-table-wrap"><table><thead><tr><th>الكاشير</th><th>الخصم</th><th>اعتماد مبيعات اليوم</th><th>الحساب</th><th>إدارة PIN</th></tr></thead><tbody>{cashierAccounts.map((account) => <tr key={account.id}><td><b>{account.name}</b><small className="cashier-pin-note">PIN محفوظ بشكل مشتق</small></td><td><label className="cashier-permission"><input type="checkbox" checked={account.canDiscount} onChange={(event) => setCashierAccounts((current) => current.map((item) => item.id === account.id ? { ...item, canDiscount: event.target.checked } : item))}/><span>{account.canDiscount ? "مسموح" : "غير مسموح"}</span></label></td><td><label className="cashier-permission"><input type="checkbox" checked={account.canApproveDay} onChange={(event) => setCashierAccounts((current) => current.map((item) => item.id === account.id ? { ...item, canApproveDay: event.target.checked } : item))}/><span>{account.canApproveDay ? "مسموح" : "غير مسموح"}</span></label></td><td><label className="cashier-permission"><input type="checkbox" checked={account.active} onChange={(event) => setCashierAccounts((current) => current.map((item) => item.id === account.id ? { ...item, active: event.target.checked } : item))}/><span>{account.active ? "نشط" : "موقوف"}</span></label></td><td><div className="cashier-row-actions"><button type="button" className="secondary-action" onClick={() => { setResetPinAccountId((current) => current === account.id ? null : account.id); setResetPinDraft(""); }}>تغيير PIN</button><button type="button" className="row-delete" aria-label={`حذف حساب ${account.name}`} onClick={() => setCashierAccounts((current) => current.filter((item) => item.id !== account.id))}><Trash2 size={15}/></button></div>{resetPinAccountId === account.id && <form className="cashier-pin-reset" onSubmit={(event) => void resetCashierPin(event, account.id)}><input className="inline-field" value={resetPinDraft} onChange={(event) => setResetPinDraft(event.target.value.replace(/\D/g, "").slice(0, 8))} type="password" inputMode="numeric" autoComplete="new-password" minLength={4} maxLength={8} pattern="[0-9]{4,8}" placeholder="PIN جديد" required/><button className="primary-action small-action" type="submit">حفظ</button></form>}</td></tr>)}</tbody></table>{!cashierAccounts.length && <div className="empty-products"><Users size={26}/><b>لا توجد حسابات كاشير</b><span>أضف أول حساب أعلاه، ثم فعّل له الصلاحيات اللازمة.</span></div>}</div></section>}
      {view === "employees" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">فريق العمل</span><h2>إدارة الموظفين والحضور</h2><p>أضف الموظفين وسجّل حالة الحضور اليومية.</p></div></div><form className="management-toolbar" onSubmit={e => { e.preventDefault(); if (!employeeName.trim() || !employeeRole.trim()) return; setEmployees(old => [{id: makeId(), name: employeeName.trim(), role: employeeRole.trim(), phone: "", present: false}, ...old]); setEmployeeName(""); setEmployeeRole(""); }}><h3>إضافة موظف</h3><input className="inline-field" value={employeeName} onChange={e => setEmployeeName(e.target.value)} placeholder="اسم الموظف" required/><input className="inline-field" value={employeeRole} onChange={e => setEmployeeRole(e.target.value)} placeholder="المسمى الوظيفي" required/><button className="primary-action" type="submit"><Plus size={16}/> إضافة</button></form><div className="table-wrap"><table><thead><tr><th>الموظف</th><th>المسمى الوظيفي</th><th>الحضور اليوم</th><th>الإجراء</th></tr></thead><tbody>{employees.map(emp => <tr key={emp.id}><td><b>{emp.name}</b></td><td>{emp.role}</td><td><span className={emp.present ? "completed-status" : "modifier-count"}>{emp.present ? "حاضر" : "لم يسجل"}</span></td><td><button className="primary-action small-action" onClick={() => setEmployees(old => old.map(x => x.id === emp.id ? {...x, present: !x.present} : x))}>{emp.present ? "تسجيل انصراف" : "تسجيل حضور"}</button> <button className="row-delete" onClick={() => setEmployees(old => old.filter(x => x.id !== emp.id))}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!employees.length && <div className="empty-products"><Users size={28}/><b>أضف أول موظف لبدء سجل الحضور</b></div>}</div></section>}
      {view === "warehouse" && <section className="management-page"><div className="page-intro"><div><span className="eyebrow">مراقبة المخزون</span><h2>المستودع والمخزون</h2><p>سجّل المواد وكمياتها وحد إعادة الطلب، ثم حدّث الرصيد عند الاستلام أو الصرف.</p></div></div><div className="management-stats"><div><span className="stat-icon purple"><Boxes size={19}/></span><div><small>أصناف المخزون</small><b>{stock.length}</b></div></div><div><span className="stat-icon amber"><PackageOpen size={19}/></span><div><small>أصناف تحت الحد الأدنى</small><b>{stock.filter(i => i.quantity <= i.minimum).length}</b></div></div><div><span className="stat-icon green"><Check size={19}/></span><div><small>حركات اليوم</small><b>{stockMoves.filter(m => new Date(m.createdAt).toDateString() === todayKey).length}</b></div></div></div><form className="management-toolbar" onSubmit={e => { e.preventDefault(); const quantity = Number(stockQuantity), minimum = Number(stockMinimum); if (!stockName.trim() || quantity < 0) return; const item = {id: makeId(), name: stockName.trim(), unit: stockUnit, quantity, minimum}; setStock(old => [item, ...old]); if (quantity > 0) setStockMoves(old => [{id: makeId(), item: item.name, kind: "رصيد افتتاحي", amount: quantity, createdAt: new Date().toISOString()}, ...old]); setStockName(""); setStockQuantity(""); }}><h3>إضافة صنف للمخزون</h3><input className="inline-field" value={stockName} onChange={e => setStockName(e.target.value)} placeholder="اسم المادة أو الصنف" required/><select className="inline-field" value={stockUnit} onChange={e => setStockUnit(e.target.value)}><option>حبة</option><option>كرتون</option><option>كيلو</option><option>جرام</option><option>لتر</option><option>عبوة</option></select><input className="inline-field amount-field" type="number" min="0" step="0.01" value={stockQuantity} onChange={e => setStockQuantity(e.target.value)} placeholder="الكمية الحالية" required/><input className="inline-field amount-field" type="number" min="0" step="0.01" value={stockMinimum} onChange={e => setStockMinimum(e.target.value)} placeholder="حد التنبيه"/><button className="primary-action" type="submit"><Plus size={16}/> إضافة للمستودع</button></form><div className="table-wrap"><table><thead><tr><th>الصنف</th><th>الرصيد الحالي</th><th>حد إعادة الطلب</th><th>الحالة</th><th>تحديث الرصيد</th></tr></thead><tbody>{stock.map(item => <tr key={item.id}><td><b>{item.name}</b></td><td><b>{item.quantity} {item.unit}</b></td><td>{item.minimum} {item.unit}</td><td><span className={item.quantity <= item.minimum ? "availability unavailable" : "availability available"}><i/>{item.quantity <= item.minimum ? "بحاجة لإعادة طلب" : "متوفر"}</span></td><td><div className="stock-actions"><button onClick={() => { if (item.quantity <= 0) return; setStock(old => old.map(x => x.id === item.id ? {...x, quantity: Math.max(0, x.quantity - 1)} : x)); setStockMoves(old => [{id: makeId(), item: item.name, kind: "صرف", amount: 1, createdAt: new Date().toISOString()}, ...old]); }}>− صرف</button><button onClick={() => { setStock(old => old.map(x => x.id === item.id ? {...x, quantity: x.quantity + 1} : x)); setStockMoves(old => [{id: makeId(), item: item.name, kind: "استلام", amount: 1, createdAt: new Date().toISOString()}, ...old]); }}>+ استلام</button><button className="row-delete" onClick={() => setStock(old => old.filter(x => x.id !== item.id))} title="حذف"><Trash2 size={14}/></button></div></td></tr>)}</tbody></table>{!stock.length && <div className="empty-products"><Boxes size={28}/><b>المستودع فارغ</b><span>أضف أول مادة لتبدأ متابعة الكميات.</span></div>}</div><h3 className="stock-history-title">آخر حركات المخزون</h3><div className="table-wrap"><table><thead><tr><th>الصنف</th><th>الحركة</th><th>الكمية</th><th>الوقت</th></tr></thead><tbody>{stockMoves.slice(0, 20).map(move => <tr key={move.id}><td>{move.item}</td><td>{move.kind}</td><td>{move.amount}</td><td>{new Date(move.createdAt).toLocaleString("ar-SA")}</td></tr>)}</tbody></table>{!stockMoves.length && <p className="table-footnote">لا توجد حركات مسجلة بعد.</p>}</div></section>}
      <footer className="main-footer"><span>أصل اللؤلؤة <i/> فرع العليا</span><span>نظام نقطة البيع <b>نسخة تجريبية</b></span></footer>
    </main>
    {customize && <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setCustomize(null)}><section className="modal customize-modal" role="dialog" aria-modal="true"><button className="modal-close" onClick={() => setCustomize(null)} aria-label="إغلاق"><X size={20}/></button><div className="modal-icon"><Soup size={29}/></div><span className="eyebrow">{customize.category}</span><h2>{baseProductName(customize.name)}</h2><p>{customize.description || "اختر الصنف أو الحجم أولاً؛ يمكنك إضافة التعديلات بعد إضافته إلى الطلب."}</p>{products.filter((product) => product.available && baseProductName(product.name) === baseProductName(customize.name)).length > 1 && <fieldset className="modifier-field variant-choice-field"><legend>اختر الصنف والحجم</legend><div className="variant-choice-grid">{products.filter((product) => product.available && baseProductName(product.name) === baseProductName(customize.name)).map((variant) => <label key={variant.id} className={`modifier-option variant-choice-tile ${selectedSizeId === variant.id ? "selected" : ""}`}><input type="radio" name="pos-size" checked={selectedSizeId === variant.id} onChange={() => setSelectedSizeId(variant.id)}/><span>{productVariantLabel(variant)}</span><b>{money(variant.price)}</b></label>)}</div></fieldset>}<div className="customize-footer"><span>السعر الأساسي <b>{money(activeCustomize?.price ?? customize.price)}</b></span><button className="primary-action" onClick={confirmCustomize}><Plus size={17}/> أضف للطلب</button></div></section></div>}
    {productEditor && <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setProductEditor(null)}><section className="modal editor-modal" role="dialog" aria-modal="true"><div className="modal-head"><div><span className="eyebrow">قائمة الطعام</span><h2>{isNew ? "إضافة وجبة جديدة" : "تعديل بيانات الوجبة"}</h2></div><button className="modal-close static" onClick={() => setProductEditor(null)} aria-label="إغلاق"><X size={20}/></button></div><form onSubmit={saveProduct}><label className="form-label">اسم الوجبة<input name="name" required maxLength={90} defaultValue={productEditor.name} placeholder="مثال: برجر اللؤلؤة"/></label><div className="form-two"><label className="form-label">التصنيف<input name="category" required list="category-options" defaultValue={productEditor.category} placeholder="اختر أو اكتب تصنيفاً"/><datalist id="category-options">{categories.filter((c) => c !== "الكل").map((c) => <option key={c} value={c}/>)}</datalist></label><label className="form-label">السعر ({CURRENCY_LABEL})<input name="price" type="number" required min="0" step="0.25" defaultValue={productEditor.price}/></label></div><label className="form-label">وصف مختصر <span>اختياري</span><textarea name="description" rows={2} defaultValue={productEditor.description} placeholder="وصف يظهر لموظف الكاشير"/></label><label className="form-label">صورة الصنف <span>حتى 8 ميغابايت؛ تُضغط تلقائيًا لتناسب قائمة البيع</span><input type="file" accept="image/*" onChange={selectProductImage}/></label><div className="product-image-preview">{productImageDraft ? <img src={productImageDraft} alt="معاينة صورة الصنف"/> : <span>لم تتم إضافة صورة</span>}{productImageDraft && <button type="button" className="secondary-action" onClick={() => setProductImageDraft("")}>إزالة الصورة</button>}</div><p className="modifier-hint">تظهر مجموعات التعديلات العامة لأي صنف في نافذة البيع دون ربط مسبق.</p><label className="availability-check"><input type="checkbox" name="available" defaultChecked={productEditor.available}/> الوجبة متاحة للبيع الآن</label><div className="editor-actions"><button type="button" className="secondary-action" onClick={() => setProductEditor(null)}>إلغاء</button><button className="primary-action" type="submit"><Check size={17}/> {isNew ? "إضافة الوجبة" : "حفظ التعديلات"}</button></div></form></section></div>}
    {invoiceSettingsOpen && <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setInvoiceSettingsOpen(false)}><section className="modal editor-modal invoice-settings-modal" role="dialog" aria-modal="true"><div className="modal-head"><div><span className="eyebrow">بيانات تظهر في الإيصال</span><h2>إعدادات الفاتورة</h2></div><button className="modal-close static" onClick={() => setInvoiceSettingsOpen(false)} aria-label="إغلاق"><X size={20}/></button></div><form onSubmit={saveInvoiceSettings}><label className="form-label">اسم المطعم<input name="restaurantName" maxLength={100} defaultValue={invoiceSettings.restaurantName}/></label><label className="form-label">الرقم الضريبي<input name="vatNumber" maxLength={40} defaultValue={invoiceSettings.vatNumber} placeholder="أدخل رقم التسجيل الضريبي"/></label><label className="form-label">اسم الكاشير<input name="cashierName" maxLength={80} defaultValue={invoiceSettings.cashierName}/></label><label className="form-label">شعار المطعم <span>صورة حتى 5 ميغابايت؛ تحفظ نسخة مناسبة للطباعة على هذا الجهاز</span><input type="file" accept="image/*" onChange={selectInvoiceLogo}/></label><div className="invoice-logo-preview">{logoDraft ? <img src={logoDraft} alt="معاينة شعار المطعم"/> : <span>لم تتم إضافة شعار</span>}{logoDraft && <button type="button" className="secondary-action" onClick={() => setLogoDraft("")}>إزالة الشعار</button>}</div><label className="form-label">عبارة الشكر في تذييل الفاتورة<input name="thankYouMessage" maxLength={160} defaultValue={invoiceSettings.thankYouMessage} placeholder="شكراً لزيارتكم، نسعد بخدمتكم دائماً"/></label><div className="form-two"><label className="form-label">حساب إنستغرام<input name="instagram" maxLength={100} defaultValue={invoiceSettings.instagram} placeholder="اسم الحساب أو الرابط"/></label><label className="form-label">حساب سناب شات<input name="snapchat" maxLength={100} defaultValue={invoiceSettings.snapchat} placeholder="اسم الحساب أو الرابط"/></label><label className="form-label">حساب تيك توك<input name="tiktok" maxLength={100} defaultValue={invoiceSettings.tiktok} placeholder="اسم الحساب أو الرابط"/></label><label className="form-label">حساب X<input name="x" maxLength={100} defaultValue={invoiceSettings.x} placeholder="اسم الحساب أو الرابط"/></label></div><label className="form-label">واتساب أو رقم التواصل<input name="whatsapp" maxLength={40} defaultValue={invoiceSettings.whatsapp} placeholder="رقم الهاتف أو رابط واتساب"/></label><div className="editor-actions"><button type="button" className="secondary-action" onClick={() => setInvoiceSettingsOpen(false)}>إلغاء</button><button className="primary-action" type="submit"><Check size={17}/> حفظ بيانات الفاتورة</button></div></form></section></div>}
    {lastOrder && <div className="modal-backdrop invoice-print-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setLastOrder(null)}><section className="modal success-modal invoice-print-modal" role="dialog" aria-modal="true"><button className="modal-close" onClick={() => setLastOrder(null)} aria-label="إغلاق"><X size={20}/></button><div className="receipt-brand">{invoiceSettings.logoDataUrl ? <img className="receipt-logo" src={invoiceSettings.logoDataUrl} alt="شعار المطعم"/> : <div className="receipt-logo-placeholder"><Soup size={25}/></div>}<div><h2>{invoiceSettings.restaurantName || "أصل اللؤلؤة"}</h2><span>فاتورة ضريبية مبسطة</span><small className="receipt-vat">الرقم الضريبي: {invoiceSettings.vatNumber || "غير مضاف"}</small></div></div><div className="receipt-meta"><div><span>رقم الطلب</span><b>{lastOrder.id}</b></div><div><span>التاريخ والوقت</span><b>{new Date(lastOrder.createdAt).toLocaleString("ar-SA", { dateStyle: "medium", timeStyle: "short" })}</b></div><div><span>الكاشير</span><b>{lastOrder.cashierName || invoiceSettings.cashierName || "غير محدد"}</b></div></div><div className="success-mark"><Check size={26}/></div><span className="eyebrow">تمت العملية</span><h2>تم إتمام الدفع بنجاح</h2><div className="receipt-row"><span>طريقة الدفع</span><b>{lastOrder.payment}</b></div><div className="receipt-row"><span>المجموع الفرعي قبل الضريبة</span><b>{money(subtotalBeforeIncludedVat(lastOrder.total))}</b></div><div className="receipt-row"><span>ضريبة القيمة المضافة (15%)</span><b>{money(includedVatAmount(lastOrder.total))}</b></div><div className="receipt-row"><span>الإجمالي المدفوع</span><b>{money(lastOrder.total)}</b></div><footer className="invoice-footer"><p>{invoiceSettings.thankYouMessage || "شكراً لزيارتكم، نسعد بخدمتكم دائماً"}</p>{invoiceSocialAccounts.length > 0 && <div className="invoice-social-accounts">{invoiceSocialAccounts.map((account) => <span key={account.platform}>{account.platform}: {account.value}</span>)}</div>}</footer><div className="success-actions"><button className="secondary-action" onClick={() => window.print()}><Printer size={17}/> طباعة الإيصال</button><button className="primary-action" onClick={() => setLastOrder(null)}>طلب جديد</button></div></section></div>}
    {notice && <div className="toast"><Check size={17}/>{notice}<button onClick={() => setNotice("")} aria-label="إغلاق"><X size={15}/></button></div>}
  </div>;
}

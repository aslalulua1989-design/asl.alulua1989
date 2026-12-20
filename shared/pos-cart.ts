export type PosModifier = { id: string; name: string; price: number; group?: string };
export type PosSelectedModifier = PosModifier & { quantity: number; quantityTracksItem?: boolean };
export type PosProduct = { id: string; name: string; price: number };
export type PosCartLine = {
  productId: string;
  quantity: number;
  modifiers: string[];
  productName?: string;
  basePrice?: number;
  selectedModifiers?: PosSelectedModifier[];
};

export const POS_VAT_RATE = 0.15;
const roundCurrency = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function includedVatAmount(grossTotal: number): number {
  return roundCurrency(grossTotal * POS_VAT_RATE / (1 + POS_VAT_RATE));
}

export function subtotalBeforeIncludedVat(grossTotal: number): number {
  return roundCurrency(grossTotal - includedVatAmount(grossTotal));
}

function resolveSelections(line: PosCartLine, catalog: PosModifier[]): PosSelectedModifier[] {
  if (line.selectedModifiers) {
    return line.selectedModifiers.map((modifier) => ({
      ...modifier,
      quantity: Number.isFinite(modifier.quantity) ? modifier.quantity : line.quantity,
      quantityTracksItem: modifier.quantityTracksItem ?? true,
    }));
  }
  return catalog
    .filter((modifier) => line.modifiers.includes(modifier.id))
    .map((modifier) => ({ ...modifier, quantity: line.quantity, quantityTracksItem: true }));
}

export function addProductToCart<T extends PosProduct>(
  current: PosCartLine[],
  product: T,
  modifierIds: string[],
  modifierCatalog: PosModifier[],
): PosCartLine[] {
  const selectedIds = Array.from(new Set(modifierIds));
  const selectedSet = new Set(selectedIds);
  const matchingIndex = current.findIndex((line) =>
    line.productId === product.id &&
    Array.from(new Set(line.modifiers)).sort().join("|") === [...selectedIds].sort().join("|"),
  );
  if (matchingIndex >= 0) {
    return current.map((line, index) => {
      if (index !== matchingIndex) return line;
      const nextQuantity = line.quantity + 1;
      const selectedModifiers = resolveSelections(line, modifierCatalog).map((modifier) => ({
        ...modifier,
        quantity: modifier.quantityTracksItem ? nextQuantity : Math.min(modifier.quantity, nextQuantity),
      }));
      return { ...line, quantity: nextQuantity, selectedModifiers };
    });
  }

  const selectedModifiers = modifierCatalog
    .filter((modifier) => selectedSet.has(modifier.id))
    .map(({ id, name, price, group }) => ({ id, name, price, group, quantity: 1, quantityTracksItem: true }));
  return [...current, {
    productId: product.id,
    quantity: 1,
    modifiers: selectedIds,
    productName: product.name,
    basePrice: product.price,
    selectedModifiers,
  }];
}

export function addModifiersToCartLine(
  line: PosCartLine,
  modifierIds: string[],
  modifierCatalog: PosModifier[],
): PosCartLine {
  const existing = resolveSelections(line, modifierCatalog);
  const existingIds = new Set(existing.map((modifier) => modifier.id));
  const newSelections = modifierCatalog
    .filter((modifier) => modifierIds.includes(modifier.id) && !existingIds.has(modifier.id))
    .map((modifier) => ({ ...modifier, quantity: 1, quantityTracksItem: false }));
  const selectedModifiers = [...existing, ...newSelections];
  return { ...line, modifiers: selectedModifiers.map((modifier) => modifier.id), selectedModifiers };
}

export function changeCartLineQuantity(
  line: PosCartLine,
  quantity: number,
  modifierCatalog: PosModifier[],
): PosCartLine {
  const nextQuantity = Math.max(1, Math.floor(quantity));
  const selectedModifiers = resolveSelections(line, modifierCatalog).map((modifier) => ({
    ...modifier,
    quantity: modifier.quantityTracksItem ? nextQuantity : Math.min(modifier.quantity, nextQuantity),
  }));
  return { ...line, quantity: nextQuantity, selectedModifiers };
}

export function changeCartModifierQuantity(
  line: PosCartLine,
  modifierId: string,
  delta: number,
  modifierCatalog: PosModifier[],
): PosCartLine {
  const selections = resolveSelections(line, modifierCatalog).map((modifier) => {
    if (modifier.id !== modifierId) return modifier;
    const quantity = Math.max(0, Math.min(line.quantity, modifier.quantity + Math.trunc(delta)));
    return { ...modifier, quantity, quantityTracksItem: false };
  }).filter((modifier) => modifier.quantity > 0);
  return { ...line, modifiers: selections.map((modifier) => modifier.id), selectedModifiers: selections };
}

export function modifierTotal(line: PosCartLine, modifierCatalog: PosModifier[]): number {
  return resolveSelections(line, modifierCatalog)
    .reduce((total, modifier) => total + modifier.price * modifier.quantity, 0);
}

export function cartLineTotal(line: PosCartLine, modifierCatalog: PosModifier[]): number {
  return (line.basePrice ?? 0) * line.quantity + modifierTotal(line, modifierCatalog);
}

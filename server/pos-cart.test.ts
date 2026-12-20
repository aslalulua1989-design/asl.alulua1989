import { describe, expect, it } from "vitest";
import {
  addModifiersToCartLine,
  addProductToCart,
  cartLineTotal,
  changeCartLineQuantity,
  changeCartModifierQuantity,
  includedVatAmount,
  subtotalBeforeIncludedVat,
  type PosCartLine,
  type PosModifier,
} from "../shared/pos-cart";

const product = { id: "shawarma-small", name: "شاورما دجاج — صغير", price: 7 };
const modifiers: PosModifier[] = [
  { id: "no-mayo", name: "بدون مايونيز", price: 0, group: "تفضيلات" },
  { id: "extra-cheese", name: "جبنة إضافية", price: 2, group: "إضافات" },
];

describe("addProductToCart modifier edge cases", () => {
  it("adds a plain product with no selected modifiers", () => {
    const result = addProductToCart([], product, [], modifiers);
    expect(result).toEqual([{
      productId: product.id,
      quantity: 1,
      modifiers: [],
      productName: product.name,
      basePrice: 7,
      selectedModifiers: [],
    }]);
  });

  it("keeps a global modifier only on the product where it was selected", () => {
    const withModifier = addProductToCart([], product, ["no-mayo"], modifiers);
    const anotherProduct = { id: "juice", name: "عصير", price: 5 };
    const result = addProductToCart(withModifier, anotherProduct, [], modifiers);
    expect(result).toHaveLength(2);
    expect(result[0].modifiers).toEqual(["no-mayo"]);
    expect(result[1].modifiers).toEqual([]);
  });

  it("removes duplicate selected IDs before storing snapshots", () => {
    const result = addProductToCart([], product, ["extra-cheese", "extra-cheese"], modifiers);
    expect(result[0].modifiers).toEqual(["extra-cheese"]);
    expect(result[0].selectedModifiers).toEqual([{ ...modifiers[1], quantity: 1, quantityTracksItem: true }]);
  });

  it("ignores stale modifier IDs absent from the shared library", () => {
    const result = addProductToCart([], product, ["deleted-option"], modifiers);
    expect(result[0].modifiers).toEqual(["deleted-option"]);
    expect(result[0].selectedModifiers).toEqual([]);
  });

  it("merges same product and modifier set regardless of selection order", () => {
    const existing: PosCartLine[] = [{ productId: product.id, quantity: 2, modifiers: ["no-mayo", "extra-cheese"] }];
    const result = addProductToCart(existing, product, ["extra-cheese", "no-mayo"], modifiers);
    expect(result).toHaveLength(1);
    expect(result[0].quantity).toBe(3);
    expect(result[0].selectedModifiers?.map((modifier) => modifier.quantity)).toEqual([3, 3]);
  });

  it("keeps separate lines when the selected modifier set differs", () => {
    const existing: PosCartLine[] = [{ productId: product.id, quantity: 1, modifiers: ["no-mayo"] }];
    const result = addProductToCart(existing, product, ["extra-cheese"], modifiers);
    expect(result).toHaveLength(2);
    expect(result.map((line) => line.modifiers)).toEqual([["no-mayo"], ["extra-cheese"]]);
  });

  it("keeps same modifiers separate for different product variants", () => {
    const otherVariant = { ...product, id: "shawarma-large", name: "شاورما دجاج — كبير", price: 10 };
    const existing: PosCartLine[] = [{ productId: product.id, quantity: 1, modifiers: ["no-mayo"] }];
    const result = addProductToCart(existing, otherVariant, ["no-mayo"], modifiers);
    expect(result).toHaveLength(2);
    expect(result.map((line) => line.productId)).toEqual([product.id, otherVariant.id]);
  });

  it("snapshots modifier data so later library edits do not rewrite the cart line", () => {
    const result = addProductToCart([], product, ["extra-cheese"], modifiers);
    modifiers[1].name = "تسمية معدلة";
    expect(result[0].selectedModifiers?.[0].name).toBe("جبنة إضافية");
    modifiers[1].name = "جبنة إضافية";
  });
});

describe("independent modifier quantities and pricing", () => {
  it("adds a modifier after the product is already in the cart without changing product quantity", () => {
    let [line] = addProductToCart([], product, [], modifiers);
    line = changeCartLineQuantity(line, 10, modifiers);
    line = addModifiersToCartLine(line, ["no-mayo"], modifiers);
    expect(line.quantity).toBe(10);
    expect(line.modifiers).toEqual(["no-mayo"]);
    expect(line.selectedModifiers?.[0]).toMatchObject({ id: "no-mayo", quantity: 1, quantityTracksItem: false });
    line = changeCartModifierQuantity(line, "no-mayo", 4, modifiers);
    expect(line.selectedModifiers?.[0].quantity).toBe(5);
  });

  it("does not add the same modifier twice to a cart line", () => {
    let [line] = addProductToCart([], product, [], modifiers);
    line = addModifiersToCartLine(line, ["extra-cheese"], modifiers);
    line = addModifiersToCartLine(line, ["extra-cheese"], modifiers);
    expect(line.selectedModifiers).toHaveLength(1);
    expect(line.selectedModifiers?.[0].quantity).toBe(1);
  });

  it("tracks all portions by default, then permits a partial modifier count", () => {
    let [line] = addProductToCart([], product, ["no-mayo"], modifiers);
    line = changeCartLineQuantity(line, 10, modifiers);
    line = changeCartModifierQuantity(line, "no-mayo", -5, modifiers);
    expect(line.quantity).toBe(10);
    expect(line.selectedModifiers?.[0].quantity).toBe(5);
    expect(line.selectedModifiers?.[0].quantityTracksItem).toBe(false);
    expect(line.modifiers).toEqual(["no-mayo"]);
  });

  it("prices only the portions with a paid modifier", () => {
    let [line] = addProductToCart([], product, ["extra-cheese"], modifiers);
    line = changeCartLineQuantity(line, 10, modifiers);
    line = changeCartModifierQuantity(line, "extra-cheese", -5, modifiers);
    expect(cartLineTotal(line, modifiers)).toBe(80);
    expect(cartLineTotal(line, modifiers) / line.quantity).toBe(8);
  });

  it("increases a still-linked modifier with its product quantity", () => {
    let [line] = addProductToCart([], product, ["extra-cheese"], modifiers);
    line = changeCartLineQuantity(line, 3, modifiers);
    line = changeCartLineQuantity(line, 4, modifiers);
    expect(line.selectedModifiers?.[0].quantity).toBe(4);
    expect(cartLineTotal(line, modifiers)).toBe(36);
  });

  it("does not change a manually adjusted modifier when the product count grows", () => {
    let [line] = addProductToCart([], product, ["no-mayo"], modifiers);
    line = changeCartLineQuantity(line, 5, modifiers);
    line = changeCartModifierQuantity(line, "no-mayo", -2, modifiers);
    line = changeCartLineQuantity(line, 8, modifiers);
    expect(line.selectedModifiers?.[0].quantity).toBe(3);
  });

  it("clamps modifier quantity when the product count is reduced", () => {
    let [line] = addProductToCart([], product, ["no-mayo"], modifiers);
    line = changeCartLineQuantity(line, 8, modifiers);
    line = changeCartModifierQuantity(line, "no-mayo", -2, modifiers);
    line = changeCartLineQuantity(line, 4, modifiers);
    expect(line.selectedModifiers?.[0].quantity).toBe(4);
  });

  it("removes a modifier when its independent count reaches zero", () => {
    let [line] = addProductToCart([], product, ["no-mayo"], modifiers);
    line = changeCartModifierQuantity(line, "no-mayo", -1, modifiers);
    expect(line.modifiers).toEqual([]);
    expect(line.selectedModifiers).toEqual([]);
  });

  it("treats legacy saved modifier snapshots as applying to the full product quantity", () => {
    const legacyLine = {
      productId: product.id,
      quantity: 10,
      modifiers: ["extra-cheese"],
      basePrice: product.price,
      selectedModifiers: [{ ...modifiers[1] }],
    } as unknown as PosCartLine;
    expect(cartLineTotal(legacyLine, modifiers)).toBe(90);
    const changed = changeCartLineQuantity(legacyLine, 8, modifiers);
    expect(changed.selectedModifiers?.[0].quantity).toBe(8);
  });
});


describe("VAT included in POS prices", () => {
  it("extracts 15% VAT without increasing the gross total", () => {
    const gross = 115;
    const tax = includedVatAmount(gross);
    const subtotal = subtotalBeforeIncludedVat(gross);
    expect(subtotal).toBe(100);
    expect(tax).toBe(15);
    expect(subtotal + tax).toBe(gross);
  });

  it("rounds the extracted tax and subtotal to cents while preserving the total", () => {
    const gross = 10;
    const tax = includedVatAmount(gross);
    const subtotal = subtotalBeforeIncludedVat(gross);
    expect(tax).toBe(1.3);
    expect(subtotal).toBe(8.7);
    expect(subtotal + tax).toBe(gross);
  });
});

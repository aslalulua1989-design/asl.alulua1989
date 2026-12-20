import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Beef, Check, ChevronLeft, Clock3, CupSoda, Drumstick, MapPin, Minus, Navigation, Plus, ShoppingBag, Store, Sandwich, Trash2, UsersRound, X } from "lucide-react";
import { CURRENCY_LABEL, MENU, PRICES_ARE_SAMPLE, type MenuItem } from "@shared/menu";
import { BranchLocationMap } from "@/components/BranchLocationMap";
import { CAMPAIGNS } from "@shared/campaigns";

type Fulfillment = "pickup" | "car" | "delivery";
type Extra = { id: string; label: string; price: number };
type CartLine = { id: string; quantity: number; extras: string[] };

const extras: Extra[] = [
  { id: "extra-cheese", label: "جبنة إضافية", price: 4 },
  { id: "house-sauce", label: "صوص اللؤلؤة", price: 2 },
  { id: "crispy-onion", label: "بصل مقرمش", price: 3 },
];
const heroPhoto = "/assets/restaurant-exterior.jpeg";
const categories = ["الكل", ...Array.from(new Set(MENU.map((item) => item.category)))];
const fulfillmentChoices: { id: Fulfillment; title: string; description: string; Icon: typeof Store }[] = [
  { id: "pickup", title: "استلام من المطعم", description: "نجهز طلبك للاستلام", Icon: Store },
  { id: "car", title: "تسليم إلى السيارة", description: "نلتقيك عند وصولك", Icon: ShoppingBag },
  { id: "delivery", title: "توصيل للمنزل", description: "أرسل لنا عنوانك", Icon: MapPin },
];

function price(value: number) {
  return `${value.toLocaleString("ar-SA")} ${CURRENCY_LABEL}`;
}
function lineExtras(line: CartLine) {
  return extras.filter((extra) => line.extras.includes(extra.id));
}
function lineTotal(line: CartLine) {
  const item = MENU.find((entry) => entry.id === line.id);
  return ((item?.price ?? 0) + lineExtras(line).reduce((sum, extra) => sum + extra.price, 0)) * line.quantity;
}
function FoodMark({ item }: { item: MenuItem }) {
  const label = `${item.name} ${item.category}`;
  const Icon = /برجر/.test(label) ? Beef : /دجاج|برستد|فيليه/.test(label) ? Drumstick : /عصيرات|مشروبات/.test(item.category) ? CupSoda : /الوجبات/.test(item.category) ? UsersRound : Sandwich;
  return <div className={`food-mark food-mark-${item.id}`} aria-hidden="true"><Icon size={50} strokeWidth={1.35} /></div>;
}

export default function Home() {
  const mainRef = useRef<HTMLElement>(null);
  const [activeCategory, setActiveCategory] = useState("الكل");
  const [activeCampaign, setActiveCampaign] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [detailQuantity, setDetailQuantity] = useState(1);
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [fulfillment, setFulfillment] = useState<Fulfillment>("pickup");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicleDetails, setVehicleDetails] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [orderNumber, setOrderNumber] = useState("");

  const shownMenu = useMemo(() => activeCategory === "الكل" ? MENU : MENU.filter((item) => item.category === activeCategory), [activeCategory]);
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cart.reduce((sum, line) => sum + lineTotal(line), 0);

  useEffect(() => {
    const sections = mainRef.current?.querySelectorAll<HTMLElement>(":scope > section");
    if (!sections?.length) return;
    if (!("IntersectionObserver" in window)) {
      sections.forEach((section) => section.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });
    sections.forEach((section) => {
      section.classList.add("motion-reveal");
      observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);

  function addLine(id: string, quantity = 1, extraIds: string[] = []) {
    const keyExtras = [...extraIds].sort();
    setCart((current) => {
      const index = current.findIndex((line) => line.id === id && [...line.extras].sort().join(",") === keyExtras.join(","));
      if (index < 0) return [...current, { id, quantity, extras: keyExtras }];
      return current.map((line, i) => i === index ? { ...line, quantity: line.quantity + quantity } : line);
    });
  }
  function changeQuantity(index: number, delta: number) {
    setCart((current) => current.flatMap((line, i) => i !== index ? [line] : line.quantity + delta < 1 ? [] : [{ ...line, quantity: line.quantity + delta }]));
  }
  function openDetails(item: MenuItem) {
    setDetailItem(item);
    setDetailQuantity(1);
    setSelectedExtras([]);
  }
  function confirmDetails() {
    if (!detailItem) return;
    addLine(detailItem.id, detailQuantity, selectedExtras);
    setDetailItem(null);
    setCartOpen(true);
  }
  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName, phone, fulfillment,
          vehicleDetails: fulfillment === "car" ? vehicleDetails : undefined,
          deliveryAddress: fulfillment === "delivery" ? deliveryAddress : undefined,
          notes,
          items: cart.map(({ id, quantity, extras: lineExtraIds }) => ({ id, quantity, extras: lineExtraIds })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر تسجيل الطلب.");
      setOrderNumber(result.orderNumber);
      setCart([]);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "حدث خطأ غير متوقع.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="site-shell" dir="rtl">
      <div className="topline"><span>الرياض · نكهة أصيلة منذ 1989</span><span className="topline-dot" /><span>ضيافة على أصولها</span></div>
      <header className="site-header">
        <a className="brand-lockup" href="#home" aria-label="أصل اللؤلؤة - الرئيسية">
          <img src="/assets/logo-asl-lulu.png" alt="شعار مطعم أصل اللؤلؤة" />
          <span className="brand-name">أصل اللؤلؤة<small>طعم له حكاية</small></span>
        </a>
        <nav className="main-nav" aria-label="التنقل الرئيسي"><a href="#story">حكايتنا</a><a href="#campaigns">حملاتنا</a><a href="#menu">قائمة الطعام</a><a href="#location">موقعنا</a><a href="#how">كيف تطلب؟</a></nav>
        <button className="cart-trigger" type="button" onClick={() => { setCheckout(false); setOrderNumber(""); setCartOpen(true); }} aria-label={`فتح السلة (${itemCount})`}><ShoppingBag size={18} /><span>سلتك</span><b>{itemCount}</b></button>
      </header>

      <main id="home" ref={mainRef}>
        <section className="hero section-wrap">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-line" /> أصالة من 1989</span>
            <h1>نكهة من<br /><em>أصل الرياض.</em></h1>
            <p>منذ 1989 نحتفي بالمذاق الأصيل والضيافة الكريمة. اختر وجبتك واستلمها من المطعم أو عند سيارتك، أو اطلبها إلى المنزل.</p>
            <div className="hero-actions"><a className="button button-gold" href="#menu">تصفح قائمة الطعام <ArrowLeft size={18} /></a><span className="hero-note"><span className="tiny-seal">89</span> إرث عريق · ضيافة اليوم</span></div>
            <div className="hero-stamp" aria-label="مؤسسة منذ عام 1989"><b>1989</b><span>نكهة من<br />الرياض</span></div>
          </div>
          <div className="hero-visual"><img src={heroPhoto} alt="واجهة مطعم أصل اللؤلؤة ليلًا" /><div className="hero-caption"><span className="caption-dot" /> واجهة أصل اللؤلؤة</div><div className="visual-corner" /></div>
          <span className="hero-side-label">منذ ١٩٨٩ — إلى اليوم</span>
        </section>

        <section className="promise-row section-wrap" id="how">
          <div className="promise-intro"><span className="eyebrow">الطلب صار أسهل</span><h2>اختر طريقتك،<br />والباقي علينا.</h2></div>
          {fulfillmentChoices.map(({ id, title, description, Icon }, index) => <div className="promise-card" key={id}><span className="promise-number">0{index + 1}</span><Icon size={25} strokeWidth={1.5} /><h3>{title}</h3><p>{description}</p></div>)}
        </section>

        <section className="story-section" id="story"><div className="story-inner section-wrap"><div className="story-seal"><span className="story-seal-years">منذ ١٩٨٩</span></div><div><span className="eyebrow">حكايتنا من عام 1989 · الرياض</span><h2>الإرث في النكهة،<br /><em>والضيافة في كل يوم.</em></h2><p>من قلب الرياض، بدأت حكاية أصل اللؤلؤة عام 1989. نعتز بالأصالة ونواصل تقديم تجربة تجمع طعمًا نعرفه وخدمة تناسب يومكم.</p><a className="text-link" href="#campaigns">تعرّف على حكاية حملاتنا <ChevronLeft size={17} /></a></div><div className="story-aside"><span className="big-year">1989</span><span className="year-caption">بداية الحكاية<br />ولا تزال مستمرة</span></div></div></section>

        <section className="campaign-section" id="campaigns"><div className="section-wrap campaign-inner"><div className="section-heading"><div><span className="eyebrow">من ذاكرة العلامة</span><h2>حملات بطعم <em>الأصل.</em></h2></div><p>مختارات من صور الهوية والحملات<br />التي أرفقتموها.</p></div><div className="campaign-tabs" role="tablist" aria-label="مجموعات الحملات"><button type="button" className={!activeCampaign ? "campaign-tab active" : "campaign-tab"} onClick={() => setActiveCampaign(null)}>كل الحكايات</button>{CAMPAIGNS.map((campaign) => <button type="button" key={campaign.id} className={activeCampaign === campaign.id ? "campaign-tab active" : "campaign-tab"} onClick={() => setActiveCampaign(campaign.id)}>{campaign.title}</button>)}</div><div className="campaign-groups">{CAMPAIGNS.filter((campaign) => !activeCampaign || campaign.id === activeCampaign).map((campaign) => <article className="campaign-group" key={campaign.id}><div className="campaign-copy"><span className="eyebrow">{campaign.eyebrow}</span><h3>{campaign.title}</h3><p>{campaign.description}</p><span className={campaign.status.includes("أرشيف") || campaign.status.includes("موسمي") ? "campaign-status archive" : "campaign-status"}>{campaign.status}</span></div><div className="campaign-art-grid">{campaign.images.map((image) => <button type="button" className="campaign-art" key={image.src} onClick={() => window.open(image.src, "_blank", "noopener,noreferrer")} aria-label={`عرض بالحجم الكامل: ${image.alt}`}><img src={image.src} alt={image.alt} loading="lazy" /></button>)}</div></article>)}</div><p className="campaign-disclaimer">ملاحظة: تصاميم اليوم الوطني ومباريات 2026 معروضة كأرشيف إبداعي فقط. لا تمثل عروضًا أو مواعيد حالية، والأسعار الظاهرة داخلها ليست أسعارًا حالية مؤكدة. سعر 96 ريالًا في تصميم باقة العائلة موسمي وأرشيفي وليس سعرًا جاريًا.</p></div></section>

        <section className="location-section section-wrap" id="location" aria-labelledby="location-title">
          <div className="section-heading location-heading"><div><span className="eyebrow">ننتظركم في العليا</span><h2 id="location-title">زورونا <em>على أصولنا.</em></h2></div><p>فرع أصل اللؤلؤة<br />طريق الأمير سلطان بن عبدالعزيز</p></div>
          <div className="location-layout">
            <div className="location-details">
              <article className="location-card">
                <span className="location-icon"><MapPin size={21} /></span>
                <div><h3>فرع العليا</h3><p>طريق الأمير سلطان بن عبدالعزيز، حي العليا، الرياض</p></div>
              </article>
              <article className="location-card hours-card">
                <span className="location-icon"><Clock3 size={21} /></span>
                <div><h3>ساعات العمل</h3><p>يوميًا</p><strong>١٢:٣٠ ظهرًا — ٤:٠٠ فجرًا</strong></div>
              </article>
              <a className="button button-gold directions-button" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent("مطعم أصل اللؤلؤة، طريق الأمير سلطان بن عبدالعزيز، حي العليا، الرياض، المملكة العربية السعودية")}`} target="_blank" rel="noreferrer"><Navigation size={17} /> افتح الاتجاهات <ArrowLeft size={17} /></a>
            </div>
            <BranchLocationMap />
          </div>
        </section>

        <section className="menu-section section-wrap" id="menu">
          <div className="section-heading"><div><span className="eyebrow">من قائمتنا إلى مائدتك</span><h2>اختيارات <em>على مزاجك.</em></h2></div><p>نكهات شهية وخيارات تحبها<br />— اطلبها بطريقتك.</p></div>
          {PRICES_ARE_SAMPLE && <div className="sample-notice">تنويه: الأسعار المعروضة مؤقتة للتجربة، وسيتم تحديثها بعد اعتماد قائمة المطعم الرسمية.</div>}
          <div className="category-list" role="tablist" aria-label="تصنيف قائمة الطعام">{categories.map((category) => <button type="button" role="tab" aria-selected={activeCategory === category} className={activeCategory === category ? "category-chip active" : "category-chip"} onClick={() => setActiveCategory(category)} key={category}>{category}</button>)}</div>
          <div className="menu-grid">{shownMenu.map((item, index) => <article className="menu-card" key={item.id}><button type="button" className="menu-card-open" onClick={() => openDetails(item)} aria-label={`تفاصيل ${item.name}`}><div className="menu-card-art">{item.badge !== item.category && <span className="menu-badge">{item.badge}</span>}<FoodMark item={item} /></div><div className="menu-card-info"><span className="menu-category">{item.category}</span><h3>{item.name}</h3><p>{item.description}</p><span className="menu-price">{price(item.price)}</span></div></button><button type="button" className="quick-add" onClick={() => { addLine(item.id); setCartOpen(true); }} aria-label={`أضف ${item.name} للسلة`}><Plus size={18} /></button><span className="card-index">0{index + 1}</span></article>)}</div>
        </section>

        <section className="closing-cta section-wrap"><div><span className="eyebrow">جاهز للوجبة؟</span><h2>خلّ الطعم يحكي.</h2><p>ابدأ طلبك الآن واختر طريقة الاستلام المناسبة لك.</p></div><a className="button button-dark" href="#menu">اطلب وجبتك <ArrowLeft size={18} /></a><span className="cta-orbit" aria-hidden="true">✳</span></section>
      </main>

      <footer className="site-footer"><div className="footer-main section-wrap"><a className="brand-lockup footer-brand" href="#home"><img src="/assets/logo-asl-lulu.png" alt="شعار أصل اللؤلؤة" /><span className="brand-name">أصل اللؤلؤة<small>طعم له حكاية</small></span></a><p>وجبات سريعة بنكهة أصيلة<br />منذ عام 1989.</p><a className="footer-link" href="#menu">قائمة الطعام <ArrowLeft size={16} /></a></div><div className="footer-bottom section-wrap"><span>© أصل اللؤلؤة — مؤسسة منذ 1989</span><span>صُنع بمحبة، ويُقدّم بمحبة.</span></div></footer>

      {detailItem && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailItem(null); }}><section className="detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title"><button className="close-button" type="button" onClick={() => setDetailItem(null)} aria-label="إغلاق"><X size={21} /></button><div className="detail-top-art"><FoodMark item={detailItem} /></div><span className="eyebrow">{detailItem.category} · {detailItem.badge}</span><h2 id="detail-title">{detailItem.name}</h2><p>{detailItem.description}</p>{["pearl-burger", "grilled-sandwich"].includes(detailItem.id) && <fieldset className="extras-field"><legend>أضف لمستك</legend>{extras.map((extra) => <label className="extra-option" key={extra.id}><input type="checkbox" checked={selectedExtras.includes(extra.id)} onChange={(event) => setSelectedExtras((current) => event.target.checked ? [...current, extra.id] : current.filter((id) => id !== extra.id))} /><span>{extra.label}</span><small>+{price(extra.price)}</small></label>)}</fieldset>}<div className="detail-bottom"><div className="quantity-control"><button type="button" onClick={() => setDetailQuantity((n) => Math.max(1, n - 1))} aria-label="تقليل الكمية"><Minus size={17} /></button><b>{detailQuantity}</b><button type="button" onClick={() => setDetailQuantity((n) => Math.min(20, n + 1))} aria-label="زيادة الكمية"><Plus size={17} /></button></div><button type="button" className="button button-gold" onClick={confirmDetails}>أضف إلى السلة · {price((detailItem.price + extras.filter((extra) => selectedExtras.includes(extra.id)).reduce((sum, extra) => sum + extra.price, 0)) * detailQuantity)} <Plus size={17} /></button></div></section></div>}

      {cartOpen && <div className="overlay cart-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false); }}><aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-heading"><div className="drawer-heading"><div><span className="eyebrow">طلبك الشهي</span><h2 id="cart-heading">{orderNumber ? "تم تسجيل طلبك" : checkout ? "إتمام الطلب" : "سلتك"}</h2></div><button type="button" className="close-button" onClick={() => setCartOpen(false)} aria-label="إغلاق السلة"><X size={21} /></button></div>
        {orderNumber ? <div className="success-state"><span className="success-check"><Check size={28} /></span><h3>شكرًا لاختيارك أصل اللؤلؤة</h3><p>تم تسجيل طلبك برقم</p><strong className="order-number">{orderNumber}</strong><p className="success-note">تم حفظ الطلب في الموقع؛ لا يبدأ التجهيز قبل تأكيده من المطعم.</p><button type="button" className="button button-dark full-button" onClick={() => { setCartOpen(false); setCheckout(false); }}>العودة إلى الموقع</button></div> : cart.length === 0 ? <div className="empty-cart"><ShoppingBag size={38} strokeWidth={1.3} /><h3>سلتك تنتظر اختياراتك</h3><p>أضف وجبتك المفضلة وابدأ طلبك.</p><button type="button" className="button button-gold" onClick={() => setCartOpen(false)}>تصفح القائمة <ArrowLeft size={17} /></button></div> : <>
          {!checkout ? <><div className="cart-lines">{cart.map((line, index) => { const item = MENU.find((entry) => entry.id === line.id)!; return <div className="cart-line" key={`${line.id}-${line.extras.join("-")}-${index}`}><div className="cart-line-mark"><Sandwich size={21} /></div><div className="cart-line-body"><h3>{item.name}</h3>{lineExtras(line).length > 0 && <small>{lineExtras(line).map((extra) => extra.label).join("، ")}</small>}<b>{price(lineTotal(line))}</b><div className="quantity-control mini"><button type="button" onClick={() => changeQuantity(index, -1)} aria-label="تقليل الكمية"><Minus size={14} /></button><b>{line.quantity}</b><button type="button" onClick={() => changeQuantity(index, 1)} aria-label="زيادة الكمية"><Plus size={14} /></button></div></div><button type="button" className="remove-line" onClick={() => setCart((current) => current.filter((_, i) => i !== index))} aria-label={`حذف ${item.name}`}><Trash2 size={17} /></button></div>; })}</div><div className="drawer-total"><span>المجموع التقديري</span><b>{price(cartTotal)}</b></div><p className="drawer-fineprint">المجموع قبل أي رسوم توصيل — تُحدد عند تأكيد الطلب.</p><button type="button" className="button button-gold full-button" onClick={() => { setCheckout(true); setFormError(""); }}>متابعة لإتمام الطلب <ArrowLeft size={18} /></button><button type="button" className="back-to-menu" onClick={() => setCartOpen(false)}>العودة إلى القائمة</button></> : <form className="checkout-form" onSubmit={submitOrder}>
            <div className="form-progress"><span className="progress-number">02</span><div><b>تفاصيل التوصيل</b><small>أكمل بياناتك لتسجيل الطلب</small></div></div>
            <label className="field-label">الاسم الكامل<input autoComplete="name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="الاسم الذي نناديك به" required minLength={2} maxLength={120} /></label>
            <label className="field-label">رقم الهاتف<input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="رقم للتواصل معك" required minLength={7} maxLength={40} /></label>
            <fieldset className="fulfillment-field"><legend>كيف تحب تستلم طلبك؟</legend><div className="fulfillment-options">{fulfillmentChoices.map(({ id, title, Icon }) => <button type="button" key={id} className={fulfillment === id ? "fulfillment-choice selected" : "fulfillment-choice"} onClick={() => setFulfillment(id)}><Icon size={20} /><span>{title}</span>{fulfillment === id && <Check className="fulfillment-check" size={15} />}</button>)}</div></fieldset>
            {fulfillment === "car" && <label className="field-label">بيانات السيارة<input value={vehicleDetails} onChange={(event) => setVehicleDetails(event.target.value)} placeholder="اللون، النوع أو رقم اللوحة" required maxLength={160} /></label>}
            {fulfillment === "delivery" && <label className="field-label">عنوان التوصيل<textarea value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} placeholder="الحي، الشارع، وأقرب علامة مميزة" required minLength={5} maxLength={1000} rows={3} /></label>}
            <label className="field-label">ملاحظات على الطلب <span className="optional">اختياري</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="أي ملاحظة تحب نعرفها؟" maxLength={1000} rows={2} /></label>
            <div className="checkout-summary"><span>مجموع {itemCount} من الأصناف</span><b>{price(cartTotal)}</b><div className="checkout-method"><span>طريقة الاستلام</span><span>{fulfillmentChoices.find((choice) => choice.id === fulfillment)?.title}</span></div></div>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <button className="button button-gold full-button" type="submit" disabled={submitting}>{submitting ? "جارٍ تسجيل الطلب…" : "تأكيد وتسجيل الطلب"}<ArrowLeft size={18} /></button>
            <button type="button" className="back-to-menu" onClick={() => setCheckout(false)}>العودة إلى السلة</button>
          </form>}
        </>}
      </aside></div>}
      <div className="mobile-order-bar"><span>{itemCount > 0 ? `${itemCount} أصناف · ${price(cartTotal)}` : "وجبتك المفضلة بانتظارك"}</span><button type="button" onClick={() => { setCheckout(false); setOrderNumber(""); setCartOpen(true); }}><ShoppingBag size={17} /> {itemCount > 0 ? "افتح السلة" : "ابدأ الطلب"}</button></div>
    </div>
  );
}

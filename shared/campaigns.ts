export type Campaign = { id: string; title: string; eyebrow: string; description: string; status: string; images: { src: string; alt: string }[] };

const asset = (name: string) => `/assets/campaigns/${name}`;

export const CAMPAIGNS: Campaign[] = [
  {
    id: "heritage", title: "حكاية نكهة من 1989", eyebrow: "أصل الحكاية", description: "أصالة تتجدد كل يوم، ونكهة نعتز بتقديمها جيلًا بعد جيل.", status: "هوية العلامة", images: [
      { src: asset("resource_80yufZTT_2MfG-LlipR_lo.png"), alt: "ملصق حملة عراقة تتجدد كل يوم من 1989" },
      { src: asset("resource_9zdcgp9hsV50DtpM_Ob4u_.png"), alt: "ملصق عراقة المذاق منذ 1989 أمام واجهة المطعم" },
    ],
  },
  {
    id: "family", title: "لمة العائلة", eyebrow: "مائدة تجمعنا", description: "مجموعة تصاميم لباقة اليوم الوطني والوجبة العائلية، محفوظة هنا ضمن أرشيف الحملات.", status: "أرشيف موسمي — ليس عرضًا ساريًا", images: [
      { src: asset("resource_at8UdUVZtRoce4aN7rqOTD.png"), alt: "حملة اليوم الوطني وباقة العائلة" },
      { src: asset("resource_aCoA1YbtveA9aVMypsKOfB.png"), alt: "تصميم اليوم الوطني لمشويات وشاورما العائلة" },
      { src: asset("resource_aDkmxD-sXph5Y9smayX_6x.png"), alt: "تصميم أرشيفي للسفرة العائلية بسعر الحملة وقتها" },
      { src: asset("resource_aKbW84n2k-g1iBobN6B_D9.png"), alt: "بيتزا ومقبلات تجمع العائلة في تصميم اليوم الوطني" },
    ],
  },
  {
    id: "shawarma", title: "أصل الشاورما", eyebrow: "نكهة تُعرف من أول لقمة", description: "تصاميم تبرز شاورما الخبز الصغير وصوص المطعم الخاص.", status: "من أرشيف العلامة", images: [
      { src: asset("resource_by2z-ltUk4p8syqnfdek-h.png"), alt: "حملة أصل الشاورما بخبزنا الصغير" },
      { src: asset("resource_8G0I0NBF4tf4XPVlN3hO30.png"), alt: "حملة صوصنا الخاص للشاورما" },
      { src: asset("resource_bISrStczKz1d1id0hFM_kR.png"), alt: "وجبة الشاورما خيار أمثل للمشاركة" },
    ],
  },
  {
    id: "experience", title: "الضيافة على أصولها", eyebrow: "تجربة اللؤلؤة", description: "خدمة السيارة وأجواء الضيافة والمباريات كما ظهرت في التصاميم المرفقة.", status: "أرشيف إبداعي 2026", images: [
      { src: asset("resource_bhWCyCCIbUwbGL03V8g__n.png"), alt: "حملة سهولة الطلب وسرعة الخدمة عند السيارة" },
      { src: asset("resource_aVXCyJA11zM8FI8pGpw_WN.png"), alt: "حملة خدمة سريعة تلبي شغفك عند السيارة" },
      { src: asset("resource_9RCMjJrH5CC7NS7zIAIOXq.png"), alt: "تصميم حملة تغطية شاملة لمباريات 2026" },
      { src: asset("resource_aFxYZK5PEVC48w5T3WS4Fg.png"), alt: "تصميم حماس 2026 بنكهة الأصالة أمام واجهة الفرع" },
      { src: asset("resource_awgjA8Tdj6gfNB-z7oy48N.png"), alt: "تصميم شاشات ضخمة لكل هدف" },
      { src: asset("resource_bQAjyQVtPDQcQsbS34jkcA.png"), alt: "تصميم حماس 2026 بطعم الأصالة" },
    ],
  },
];

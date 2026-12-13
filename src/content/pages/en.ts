/**
 * English copy of the content pages. Facts come from the code (see content/facts.ts and the
 * notes in content/meta.ts); nothing here may promise more than the site does today.
 * Not stated on purpose (owner to confirm first): leather type, fibre content, unisex fit,
 * returns/refunds/cancellation, delivery coverage per governorate, courier name, phone/e-mail.
 */
import type { PageCopy } from "@/content/types";
import type { PageId } from "@/seo/routes";

type ContentId = Exclude<PageId, "home" | "design">;

export const EN: Record<ContentId, PageCopy> = {
  senior: {
    h1: "Custom senior jackets, designed by you",
    lead:
      "A senior jacket is the jacket a graduating class wears in its final year. At JACKETEK you design yours online on a 3D jacket: pick the colours, add your name, your class year and your school's crest in embroidery, and we make it to order. One jacket is {individual} IQD; in a group order of {groupMin} or more it is {group} IQD each.",
    sections: [
      {
        id: "what",
        h2: "What is a senior jacket?",
        blocks: [
          { p: "Students in their last year, the sixth preparatory year of secondary school or the final year at university, often mark it with a matching jacket. Most senior jackets are cut like a varsity jacket: a wool body, leather sleeves, a striped rib collar and cuffs, and embroidery that says who you are and which class you belong to." },
          { p: "Each jacket is personal, but a class can still look like one class: the same colours and the same class year, with each person's own name. Read more about the style on the [varsity jackets](/varsity-jackets) page." },
        ],
      },
      {
        id: "jacket",
        h2: "The JACKETEK senior jacket",
        blocks: [
          {
            dl: [
              ["Body", "Wool melton: dense and felted with a smooth matte finish."],
              ["Sleeves", "Leather with a soft, natural sheen."],
              ["Collar, cuffs, waistband", "Rib knit, striped."],
              ["Closure", "Pressed snaps, in black or silver."],
              ["Colours", "{colours} colours (Burgundy, Dark Navy, Black, Gray, Soya Milk), chosen separately for the body, the sleeves and the rib trim."],
              ["Fit", "One roomy, relaxed varsity cut with a dropped shoulder, in sizes {sizes}."],
            ],
          },
          { p: "The details of each material are on the [materials](/materials) page." },
        ],
      },
      {
        id: "personalise",
        h2: "What to put on a senior jacket",
        blocks: [
          { p: "The jacket has {zones} embroidery areas: left and right chest, the main back, a line of text on the lower back, and three positions on each sleeve. Popular choices for a senior jacket:" },
          {
            ul: [
              "**Your name** on the chest, in Arabic or English lettering.",
              "**The class year** (for example {year}) on the sleeve or back.",
              "**Your school or university crest**, uploaded as an image and stitched.",
              "**Your initials** as front letters in a varsity lettering style.",
              "**A line on the lower back**: the class name, a motto, or a short phrase.",
            ],
          },
          { p: "Everything is embroidered thread by thread, not printed. See how each option works on the [embroidery](/embroidery) page." },
        ],
      },
      {
        id: "order",
        h2: "Ordering one jacket or a whole class",
        blocks: [
          { p: "You can order a single senior jacket for {individual} IQD. When {groupMin} or more jackets are ordered together in one [group order](/group-orders), every jacket in the group is {group} IQD. Some sleeve positions add an embroidery charge, shown in the designer before you add the jacket to the cart." },
          { p: "To order, you pay a {deposit}% deposit and the rest on delivery. Production takes about 1–1.5 months from your order (an estimate, not a fixed date), and delivery costs {delivery} IQD per order. The full steps are on [how it works](/how-it-works)." },
        ],
      },
      {
        id: "size",
        h2: "Choosing your size",
        blocks: [
          { p: "The jacket comes in {sizes}. The fit is relaxed: the jacket's chest is about 20 cm larger than the body's. The [size guide](/size-guide) has every measurement and shows how to measure yourself, and the designer can suggest a size from your height and weight." },
        ],
      },
    ],
    faqTitle: "Senior jacket questions",
    faq: [
      { q: "Can I design every part of the jacket?", a: "You choose the colour of the body, the sleeves and the rib trim, the snap finish, and what is embroidered in each of the {zones} areas. The cut and the materials are the same for every jacket." },
      { q: "Can I write my name in Arabic?", a: "Yes. Text can be stitched in Arabic or English, and the designer includes Arabic fonts." },
      { q: "Do we all need the same design?", a: "No. In a group order everyone designs their own jacket. Many classes agree on colours and the class year, and each person adds their own name." },
    ],
    cta: { label: "Design your senior jacket", to: "/design", note: "From {individual} IQD · {group} IQD each for {groupMin}+ in a group" },
    relatedTitle: "Keep reading",
    related: [
      { label: "Group orders for your class", to: "/group-orders" },
      { label: "Embroidery: names, logos and patches", to: "/embroidery" },
      { label: "Size guide", to: "/size-guide" },
    ],
  },

  varsity: {
    h1: "Custom varsity jackets",
    lead:
      "A varsity jacket is a jacket with a wool body, contrasting leather sleeves, a striped rib-knit collar, cuffs and waistband, and snap buttons, usually decorated with letters, names and crests. JACKETEK makes custom varsity jackets to order for graduating students: you design yours online and we stitch your embroidery.",
    sections: [
      {
        id: "style",
        h2: "Where the varsity jacket comes from",
        blocks: [
          { p: "The style comes from American school and college sport, where athletes on the main (varsity) team received a jacket with the school's letter. It has since become a general graduation and campus jacket, worn for a class year, a school or simply for the look." },
        ],
      },
      {
        id: "names",
        h2: "Varsity, letterman or baseball jacket?",
        blocks: [
          {
            table: {
              caption: "The names people use for the same family of jackets",
              head: ["Name", "What it usually means"],
              rows: [
                ["Varsity jacket", "Wool body, leather sleeves, rib trim and snaps; the classic school and graduation jacket."],
                ["Letterman jacket", "The same jacket, named after the large letter (the school's initial) sewn on the chest."],
                ["Baseball jacket", "In everyday Arabic and English, often the same style. Strictly, it can also mean a lighter jacket in one fabric with rib trim."],
                ["Senior / graduation jacket", "A varsity-style jacket made for a graduating class, with names and the class year. See [senior jackets](/senior-jackets)."],
              ],
            },
          },
        ],
      },
      {
        id: "made",
        h2: "How a JACKETEK varsity jacket is made",
        blocks: [
          {
            ul: [
              "**Body:** wool melton, dense and felted with a smooth matte finish.",
              "**Sleeves:** leather with a soft, natural sheen.",
              "**Trim:** striped rib-knit collar, cuffs and waistband.",
              "**Closure:** pressed snaps in black or silver.",
              "**Cut:** one relaxed, roomy varsity fit with a dropped shoulder, sizes {sizes}.",
            ],
          },
          { p: "More detail, including how each material looks and feels, is on the [materials](/materials) page." },
        ],
      },
      {
        id: "design",
        h2: "Designing your own varsity jacket",
        blocks: [
          {
            ol: [
              "Open the [3D designer](/design) and choose the body, sleeve and trim colours from {colours} colours.",
              "Pick black or silver snaps.",
              "Add embroidery in any of the {zones} areas: text, your own logo or a ready-made design.",
              "Choose your size, add the jacket to your cart and check out with a {deposit}% deposit.",
            ],
          },
          { p: "A single jacket is {individual} IQD. When {groupMin}+ jackets are ordered together in a [group order](/group-orders), each is {group} IQD." },
        ],
      },
    ],
    faqTitle: "Varsity jacket questions",
    faq: [
      { q: "Is a letterman jacket the same as a varsity jacket?", a: "In practice, yes: \"letterman\" refers to the letter on the chest. You can add front letters (two initials in a varsity lettering style) to a JACKETEK jacket." },
      { q: "Can I choose different colours for the sleeves?", a: "Yes. The body, the sleeves and the rib trim each take their own colour." },
    ],
    cta: { label: "Design your varsity jacket", to: "/design" },
    relatedTitle: "Related",
    related: [
      { label: "Senior jackets", to: "/senior-jackets" },
      { label: "Materials", to: "/materials" },
      { label: "Embroidery", to: "/embroidery" },
    ],
  },

  groupOrders: {
    h1: "Senior jacket group orders for your class",
    lead:
      "A group order lets a class order its jackets together: one person starts the group and shares a link, and everyone designs their own jacket. When the group has {groupMin} or more jackets, every jacket in it is {group} IQD instead of {individual} IQD.",
    sections: [
      {
        id: "steps",
        h2: "How a group order works",
        blocks: [
          {
            ol: [
              "**Start the group.** Log in, open [group orders](/groups) and create a group with a name your classmates will recognise, for example \"Class of {year}\".",
              "**Share the invite link.** Anyone with the link can join while the group is open. Each member logs in or creates an account to join.",
              "**Everyone designs their own jacket.** Each member chooses their colours, size and embroidery in the [designer](/design). Only you can change your own jackets; everyone in the group can see what is being ordered.",
              "**Watch the price.** The group page counts the jackets (not the invites). From {groupMin} jackets, the group price applies to every jacket.",
              "**Lock and confirm.** The host can lock the group so nobody joins or changes a jacket, and unlock it again. Prices are confirmed before anyone pays.",
            ],
          },
        ],
      },
      {
        id: "price",
        h2: "Group price",
        blocks: [
          {
            table: {
              head: ["Jackets in the group", "Base price per jacket"],
              rows: [
                ["Fewer than {groupMin}", "{individual} IQD"],
                ["{groupMin} or more", "{group} IQD"],
              ],
            },
          },
          { p: "Some sleeve embroidery positions add a charge per jacket; group totals include them. Delivery is {delivery} IQD per order." },
        ],
      },
      {
        id: "tips",
        h2: "Tips for organising a class",
        blocks: [
          {
            ul: [
              "Agree on the colours and the class year first, then let everyone add their own name.",
              "Ask everyone to check the [size guide](/size-guide) before choosing a size.",
              "Production takes about 1–1.5 months from the order, so start early if you want the jackets for a date.",
              "If someone wants to leave the group, they keep their designs and can copy them into their own cart.",
            ],
          },
        ],
      },
    ],
    faqTitle: "Group order questions",
    faq: [
      { q: "How many jackets do we need for the group price?", a: "{groupMin} or more jackets in the same group. Below that, jackets are priced individually ({individual} IQD)." },
      { q: "Does everyone need an account?", a: "Yes, for group orders: the host and every member log in, so each person's jackets stay theirs. A single jacket can be ordered as a guest." },
      { q: "Can we all have different designs?", a: "Yes. Every member designs their own jacket: colours, size and embroidery." },
    ],
    cta: { label: "Start a group order", to: "/groups", note: "{group} IQD per jacket from {groupMin} jackets" },
    relatedTitle: "Related",
    related: [
      { label: "How ordering, deposit and delivery work", to: "/how-it-works" },
      { label: "Senior jackets", to: "/senior-jackets" },
    ],
  },

  embroidery: {
    h1: "Embroidery on your senior jacket",
    lead:
      "Every name, number, crest and design on a JACKETEK jacket is embroidered, stitched thread by thread rather than printed. You place it yourself in the 3D designer, in any of the jacket's {zones} embroidery areas.",
    sections: [
      {
        id: "zones",
        h2: "The {zones} embroidery areas",
        blocks: [
          {
            table: {
              head: ["Where", "Areas"],
              rows: [
                ["Front", "Left chest · Right chest"],
                ["Back", "Main back · Lower back text"],
                ["Left sleeve", "Upper · Middle · Lower"],
                ["Right sleeve", "Upper · Middle · Lower"],
              ],
            },
          },
          { p: "Each area has a fixed size and place. Your design is fitted into it automatically, centred and in proportion; you can then make it smaller and move it within the area. Some sleeve positions add {surcharge} IQD each, and the designer shows it when you open that area." },
        ],
      },
      {
        id: "options",
        h2: "What you can stitch",
        blocks: [],
        sub: [
          { id: "text", h3: "Names and text", blocks: [{ p: "Type your name, your class year or a phrase, then choose a font and thread colours. Fonts include varsity, block, script and Arabic styles, so names can be stitched in Arabic or English. The designer warns you if letters would be too small to stitch cleanly." }] },
          { id: "upload", h3: "Your own logo or image", blocks: [{ p: "Upload a school crest, a logo or a drawing (PNG, JPEG, WebP, GIF, BMP or SVG, up to 15 MB). It is fitted to the area you choose. For designs on a plain white background, the designer can remove the white." }] },
          { id: "library", h3: "Ready-made designs", blocks: [{ p: "Choose from a library of ready-made embroidery designs and adjust their thread colours." }] },
          { id: "letters", h3: "Front letters", blocks: [{ p: "Two initials (A–Z) stitched in a varsity lettering style, the classic letterman look." }] },
        ],
      },
      {
        id: "ideas",
        h2: "Ideas for a graduation jacket",
        blocks: [
          {
            ul: [
              "Your name on the left chest and the class year on the right.",
              "The school or university crest large on the main back, with the class name underneath as lower-back text.",
              "Your initials as front letters.",
              "Your major, a group nickname or a short motto on a sleeve.",
            ],
          },
          { p: "For a whole class, keep one shared element (the crest or the year) the same for everyone. See [group orders](/group-orders)." },
        ],
      },
    ],
    faqTitle: "Embroidery questions",
    faq: [
      { q: "Is it printed?", a: "No. Everything is embroidered: stitched, not printed." },
      { q: "Can I see the embroidery before ordering?", a: "Yes. The [designer](/design) shows your embroidery on the 3D jacket, and the price including any sleeve charge, before you add it to the cart." },
    ],
    cta: { label: "Add embroidery to your jacket", to: "/design" },
    relatedTitle: "Related",
    related: [
      { label: "Senior jackets", to: "/senior-jackets" },
      { label: "Materials", to: "/materials" },
    ],
  },

  materials: {
    h1: "Jacket materials: wool melton and leather",
    lead:
      "A JACKETEK jacket has a wool melton body, leather sleeves, a striped rib-knit collar, cuffs and waistband, and pressed snaps. These materials are fixed: every jacket is made from them, and you choose the colours.",
    sections: [
      {
        id: "wool",
        h2: "Wool melton body",
        blocks: [{ p: "Melton is a dense, felted wool cloth with a smooth, matte surface. It holds its shape, gives the varsity jacket its structure, and makes a firm base for embroidery. In Iraq this kind of cloth is usually called jookh (جوخ)." }],
      },
      {
        id: "leather",
        h2: "Leather sleeves",
        blocks: [{ p: "The sleeves are leather with a soft, natural sheen. They contrast with the matte wool body, which is the classic varsity look, and soften with wear." }],
      },
      {
        id: "rib",
        h2: "Rib-knit collar, cuffs and waistband",
        blocks: [{ p: "The collar, the cuffs and the waistband are striped rib knit. The rib stretches, so the jacket closes neatly at the neck, the wrists and the waist. Its colour is chosen separately from the body and the sleeves." }],
      },
      {
        id: "snaps",
        h2: "Pressed snaps",
        blocks: [{ p: "The jacket closes with pressed snaps, in black or silver." }],
      },
      {
        id: "colours",
        h2: "Colours",
        blocks: [
          { p: "The body, the sleeves and the rib trim each take one of {colours} colours: **Burgundy, Dark Navy, Black, Gray and Soya Milk**. The colour of each shade is the same in wool and in leather, so a jacket can match or contrast exactly." },
        ],
      },
      {
        id: "care",
        h2: "Caring for a wool and leather jacket",
        blocks: [
          { p: "General guidance for jackets that combine wool and leather: don't machine-wash or tumble-dry them; brush the wool and spot-clean marks gently; keep the leather away from heat and long direct sun; and for a full clean, use a cleaner who works with leather. Hang the jacket on a wide hanger so the shoulders keep their shape." },
        ],
      },
    ],
    cta: { label: "Choose your colours", to: "/design" },
    relatedTitle: "Related",
    related: [
      { label: "Varsity jackets", to: "/varsity-jackets" },
      { label: "Embroidery", to: "/embroidery" },
      { label: "Size guide", to: "/size-guide" },
    ],
  },

  sizeGuide: {
    h1: "Senior jacket size guide",
    lead:
      "JACKETEK jackets come in sizes {sizes}, all in one relaxed varsity fit. The chart below gives the finished jacket's measurements. Compare them with a jacket you already own, or measure your chest and use the size finder in the designer.",
    sections: [
      {
        id: "chart",
        h2: "Size chart",
        blocks: [
          { sizeChart: { caption: "Finished jacket measurements, laid flat, in cm. Tolerance ±1–2 cm." } },
          { p: "Every size has its own pattern; size M is the base. The \"fits body chest\" row is the body chest range each size is made for." },
        ],
      },
      {
        id: "measures",
        h2: "What each measurement means",
        blocks: [
          {
            dl: [
              ["Chest", "All round the closed jacket, just below the armholes."],
              ["Shoulder", "Straight across, from shoulder point to shoulder point."],
              ["Jacket length", "From the highest point of the shoulder, next to the collar, straight down to the bottom edge."],
              ["Sleeve length", "From the shoulder point, along the sleeve, to the cuff edge."],
            ],
          },
          { p: "In the [designer](/design) you can show these measurements on the 3D jacket in your chosen size." },
        ],
      },
      {
        id: "howto",
        h2: "How to measure yourself",
        blocks: [
          {
            ol: [
              "Wear a thin T-shirt and stand relaxed.",
              "Put a tape measure round the fullest part of your chest, under the arms, with the tape level. Breathe normally and don't pull it tight.",
              "Compare your chest with the \"fits body chest\" row, or enter it with your height and weight in the size finder.",
            ],
          },
        ],
      },
      {
        id: "fit",
        h2: "Fit guidance",
        blocks: [
          {
            ul: [
              "The fit is relaxed and roomy: the jacket's chest is about 20 cm larger than the body's.",
              "Between two sizes? The bigger one gives more room; the smaller one fits closer.",
              "The size finder's suggestion is an estimate from height and weight, so check the chart before you confirm.",
              "If your measurements are above XL or below S, check the chart carefully, or [contact us](/contact) before ordering.",
            ],
          },
        ],
      },
    ],
    cta: { label: "Find your size in the designer", to: "/design" },
    relatedTitle: "Related",
    related: [
      { label: "Materials", to: "/materials" },
      { label: "FAQ", to: "/faq" },
    ],
  },

  howItWorks: {
    h1: "How ordering works: design, deposit, production and delivery",
    lead:
      "You design your jacket online, confirm your order with a {deposit}% deposit, and pay the rest on delivery. Production takes about 1–1.5 months from your order, and delivery is {delivery} IQD per order.",
    sections: [
      {
        id: "steps",
        h2: "Step by step",
        blocks: [
          {
            ol: [
              "**Design** your jacket in the [3D designer](/design): colours, snaps, embroidery and size. The price is shown as you go.",
              "**Add it to your cart.** You can order as a guest. Classes can order together in a [group order](/group-orders).",
              "**Check out:** your name, two phone numbers, your governorate/city, area and full address.",
              "**Pay the {deposit}% deposit** in cash at the payment point, or by Qi Card transfer.",
              "**Production** starts. The whole process takes about 1–1.5 months from your order. This is an estimate, not a fixed date.",
              "**Delivery:** we call your number to arrange it. You pay the remaining balance when the jacket is delivered.",
            ],
          },
        ],
      },
      {
        id: "prices",
        h2: "Prices",
        blocks: [
          {
            table: {
              head: ["", "Price"],
              rows: [
                ["One jacket", "{individual} IQD"],
                ["Each jacket in a group order of {groupMin}+", "{group} IQD"],
                ["Paid sleeve embroidery positions", "{surcharge} IQD each"],
                ["Delivery", "{delivery} IQD per order"],
              ],
            },
          },
        ],
      },
      {
        id: "pay",
        h2: "Paying the deposit",
        blocks: [],
        sub: [
          {
            id: "cash",
            h3: "Cash at the payment point",
            blocks: [
              { p: "After you confirm your order you get your own payment QR code. Take it to the payment point, Book Center (Baghdad, Al-Jamia district, Al-Rabee Street, near the Al-Sahafa tunnel), and pay the deposit shown. The cashier scans the QR and confirms your payment immediately." },
            ],
          },
          {
            id: "qi",
            h3: "Qi Card transfer",
            blocks: [{ p: "Transfer the deposit to the Qi Card wallet shown at checkout and upload a screenshot of the transfer. We check it and confirm your deposit; until then the order shows as under review." }],
          },
        ],
      },
    ],
    faqTitle: "Ordering questions",
    faq: [
      { q: "Can I change my design before ordering?", a: "Yes. Until you check out, you can edit the jackets in your cart and change the size." },
      { q: "When do I pay the rest?", a: "The remaining balance is paid when your jacket is delivered." },
    ],
    cta: { label: "Start designing", to: "/design" },
    relatedTitle: "Related",
    related: [
      { label: "Group orders", to: "/group-orders" },
      { label: "FAQ", to: "/faq" },
    ],
  },

  faq: {
    h1: "Frequently asked questions",
    lead: "Short answers about JACKETEK jackets, ordering and delivery. Each answer links to the page with the details.",
    sections: [],
    faqTitle: "Questions",
    faq: [
      { q: "What is JACKETEK?", a: "JACKETEK is an online service for designing and ordering custom senior and graduation jackets in the varsity style, for students in Iraq. See [about JACKETEK](/about)." },
      { q: "What is a senior jacket?", a: "A jacket a graduating class wears in its final year, usually varsity-style with names, the class year and school crests. See [senior jackets](/senior-jackets)." },
      { q: "How much does a jacket cost?", a: "{individual} IQD for one jacket, or {group} IQD each when {groupMin} or more are ordered together in a [group order](/group-orders). Some sleeve embroidery positions add {surcharge} IQD each, and delivery is {delivery} IQD per order." },
      { q: "Can I order just one jacket?", a: "Yes, as a guest, without an account." },
      { q: "Can my whole class order together?", a: "Yes. One person starts a [group order](/group-orders) and shares the link, and everyone designs their own jacket." },
      { q: "What is the jacket made of?", a: "A wool melton body, leather sleeves, a striped rib-knit collar, cuffs and waistband, and pressed snaps. See [materials](/materials)." },
      { q: "Which colours are available?", a: "Burgundy, Dark Navy, Black, Gray and Soya Milk, chosen separately for the body, the sleeves and the rib trim." },
      { q: "Can I add my name, numbers or my school logo?", a: "Yes: text in Arabic or English, your own uploaded logo or image, ready-made designs and front letters, in {zones} areas. See [embroidery](/embroidery)." },
      { q: "What sizes are there and how do I choose?", a: "{sizes}, in one relaxed fit. Use the [size guide](/size-guide) and the size finder in the designer." },
      { q: "How long does it take?", a: "About 1–1.5 months from your order. It is an estimate, not a fixed date." },
      { q: "How do I pay?", a: "A {deposit}% deposit when you order (cash at the payment point with your QR code, or a Qi Card transfer) and the rest on delivery. See [how it works](/how-it-works)." },
      { q: "How does delivery work?", a: "Delivery is {delivery} IQD per order. We call the phone number you give at checkout to arrange it." },
      { q: "Can I change my design before ordering?", a: "Yes. You can edit the jackets in your cart until you check out." },
      { q: "How do I contact JACKETEK?", a: "Use the chat on any page of the site, or message us on Instagram. See [contact](/contact)." },
    ],
    cta: { label: "Design your jacket", to: "/design" },
  },

  about: {
    h1: "About JACKETEK",
    lead:
      "JACKETEK is an online service for designing and ordering custom senior and graduation jackets in the varsity style, for students in Iraq. You design your jacket on a 3D model on jacketek.com, and the jacket is made to order with your embroidery.",
    sections: [
      {
        id: "facts",
        h2: "JACKETEK at a glance",
        blocks: [
          {
            dl: [
              ["Brand", "JACKETEK"],
              ["What we make", "Custom senior, graduation and varsity jackets, made to order."],
              ["The jacket", "Wool melton body, leather sleeves, rib-knit collar, cuffs and waistband, pressed snaps; one relaxed varsity cut in sizes {sizes}."],
              ["Customisation", "{colours} colours for the body, sleeves and trim; black or silver snaps; embroidery in {zones} areas (text in Arabic or English, your own logo, ready-made designs, front letters)."],
              ["Who it is for", "Graduating students and classes, ordering one jacket or as a group."],
              ["Where", "Online, for customers in Iraq. Orders are delivered to the address given at checkout."],
              ["How to order", "Design online, pay a {deposit}% deposit (cash at the payment point or Qi Card), the rest on delivery."],
              ["Prices", "{individual} IQD per jacket; {group} IQD each in a group order of {groupMin}+; delivery {delivery} IQD per order."],
              ["Website", "jacketek.com"],
              ["Instagram", "[@jacketek.iq](https://www.instagram.com/jacketek.iq/)"],
            ],
          },
        ],
      },
      {
        id: "why",
        h2: "Why JACKETEK",
        blocks: [
          { p: "Graduation is a moment worth keeping. JACKETEK lets each student design a jacket around their own name, year and school, and lets a class order together at a group price. The whole design happens on the website, on a 3D jacket, so you can see it before you order." },
        ],
      },
    ],
    cta: { label: "Design your jacket", to: "/design" },
    relatedTitle: "More about ordering",
    related: [
      { label: "How it works", to: "/how-it-works" },
      { label: "FAQ", to: "/faq" },
      { label: "Contact", to: "/contact" },
    ],
  },

  contact: {
    h1: "Contact JACKETEK",
    lead: "The quickest way to reach the JACKETEK team is the chat button on every page of this website. You can also message us on our official Instagram account.",
    sections: [
      {
        id: "ways",
        h2: "Ways to reach us",
        blocks: [
          {
            dl: [
              ["Website chat", "Open the chat button at the bottom of any page and write to us. If you have an order, you can pick it in the chat so we can see it."],
              ["Instagram", "[@jacketek.iq](https://www.instagram.com/jacketek.iq/), the official JACKETEK account."],
            ],
          },
          { p: "JACKETEK is an online business and has no shop to visit. Deposits can be paid in cash at our payment point; see [how it works](/how-it-works)." },
        ],
      },
    ],
    relatedTitle: "Answers that may help",
    related: [
      { label: "FAQ", to: "/faq" },
      { label: "Size guide", to: "/size-guide" },
    ],
  },

  privacy: {
    draftNotice: "DRAFT — OWNER REVIEW REQUIRED. Not a published policy.",
    h1: "Privacy policy",
    lead: "This page will explain what personal information jacketek.com collects, why, and how it is used.",
    sections: [
      {
        id: "collect",
        h2: "What the site collects (as built today)",
        blocks: [
          {
            ul: [
              "**Orders:** your full name, two phone numbers, governorate/city, area, full address and delivery notes, used to make and deliver your order.",
              "**Designs:** your jacket choices and any artwork you upload for embroidery.",
              "**Payments:** for Qi Card deposits, the transfer screenshot you upload.",
              "**Accounts:** the details you sign up with, if you create an account (needed for group orders).",
              "**Support:** the messages you send through the website chat.",
              "**Browser storage:** your cart, your saved design and your language choice, kept in your browser.",
              "**Advertising measurement:** the Meta Pixel records page views and shopping events on public pages.",
            ],
          },
        ],
      },
      {
        id: "owner",
        h2: "To be completed by the owner",
        blocks: [{ ul: ["Data retention periods.", "Who can access order data.", "How customers can ask for their data to be deleted.", "Legal entity name and contact for privacy questions."] }],
      },
    ],
  },

  terms: {
    draftNotice: "DRAFT — OWNER REVIEW REQUIRED. Not published terms.",
    h1: "Terms of use and ordering",
    lead: "These terms will describe how ordering from JACKETEK works.",
    sections: [
      {
        id: "order",
        h2: "Ordering (as the site works today)",
        blocks: [
          {
            ul: [
              "Jackets are made to order from the design you confirm.",
              "Prices are shown in IQD before you order: {individual} IQD per jacket, {group} IQD each in a group of {groupMin}+, and {delivery} IQD delivery per order.",
              "A {deposit}% deposit confirms the order; the rest is paid on delivery.",
              "Production time is an estimate of about 1–1.5 months from the order, not a fixed date.",
              "Uploaded artwork must be yours to use.",
            ],
          },
        ],
      },
      {
        id: "owner",
        h2: "To be completed by the owner",
        blocks: [{ ul: ["Cancellation rules and deadlines.", "What happens to the deposit if an order is cancelled.", "Defects and remakes.", "Liability, governing law and the legal entity."] }],
      },
    ],
  },

  returns: {
    draftNotice: "DRAFT — OWNER REVIEW REQUIRED. No returns or refund policy has been approved yet.",
    h1: "Returns and refund policy",
    lead: "Every JACKETEK jacket is made to order for one customer. The rules for returns, exchanges and refunds have not been decided yet.",
    sections: [
      {
        id: "owner",
        h2: "Decisions needed from the owner",
        blocks: [
          {
            ul: [
              "Can a made-to-order jacket be returned or exchanged, and in which cases?",
              "Is the deposit refundable, and until when?",
              "What happens with a defective jacket or a wrong size?",
              "How a customer starts a request, and how long it takes.",
            ],
          },
        ],
      },
    ],
  },
};

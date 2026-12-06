/**
 * English source: hero — the homepage's opening frame (sections/Hero.tsx)
 * and the story's chrome (chapter rail, counter).
 */
const hero = {
  storyAria: "The Jacketek story",
  jacketAria: "A JACKETEK graduation jacket: navy wool melton with off-white leather sleeves",
  side: {
    series: "Series 01 — Varsity",
    class: "Class / 2027",
  },
  eyebrow: "Premium custom graduation jackets",
  wordmarkAlt: "JACKETEK",
  /** Two-colour headline: <accent> is line 2 (crimson). */
  headline: "Custom graduation jackets, <accent>made around you.</accent>",
  lede: "Wool melton, leather and your name in raised thread — designed by you, made to order for your year.",
  /** The scroll cue under the opening (replaces the old "Design your jacket" button): leads down to prices and delivery. */
  discover: "Discover more",
  discoverAria: "Scroll down to prices and delivery",
  /** Shown over the hero while the 3D jacket loads. */
  preparingJacket: "Preparing your jacket",
  jacketName: "The Varsity — 01",
  colourwayAria: "Colourway",
  /** The opening frame's colourways (three/heroLayout HERO_COLOURWAYS ids). */
  colourway: {
    navyOffWhite: "Navy / Off-white",
    navyIvory: "Navy / Ivory",
    maroonIvory: "Maroon / Ivory",
    forestCamel: "Forest / Camel",
  },
  chaptersAria: "Story chapters",
  /** Phones. */
  compact: {
    eyebrow: "Embroidered — Class of 2027",
    counter: "[ {current} / {total} ]",
  },
};

export default hero;

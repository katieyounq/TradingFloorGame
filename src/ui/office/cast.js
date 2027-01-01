/**
 * The cast: who each Thing in the building is (name, job title) and what they look like. Keyed by Thing id from
 * OFFICE. Looks use the avatar option ids from AVATAR plus a few that only staff wear (hair: 'long', 'crop',
 * 'bald'; outfit: 'uniform', 'apron'); `tint` recolours the outfit's main piece and `cap` the cap. `extra` may
 * set body and headwear. A stall keeper's title is the name of their business.
 */

function look(skin, hair, hairColor, outfit, accessory = 'none', extra = {}) {
  return { body: 'nonbinary', skin, hair, hairColor, outfit, accessory, headwear: 'none', ...extra };
}

const WOMAN = { body: 'woman' };
const MAN = { body: 'man' };

export const CAST = {
  security: { name: 'Otis', title: 'Security',
    look: look('skin-5', 'crop', 'black', 'uniform', 'none', { ...MAN, headwear: 'cap', cap: '#1e2a44' }) },
  recruiter: { name: 'Dana', title: 'Recruiter',
    look: look('skin-2', 'bob', 'auburn', 'blazer', 'lanyard', { ...WOMAN, tint: '#a23b62' }) },
  shop: { name: 'Rosa', title: 'The Spare Button',
    look: look('skin-3', 'bun', 'silver', 'apron', 'glasses', WOMAN) },
  barber: { name: 'Sal', title: 'The Sharp Ratio',
    look: look('skin-2', 'quiff', 'black', 'apron', 'none', { ...MAN, tint: '#f4f1e6' }) },
  accessories: { name: 'Yuki', title: 'Tick & Tie',
    look: look('skin-1', 'bob', 'black', 'blazer', 'scarf', { headwear: 'flower-clip', tint: '#5b4a8a' }) },
  merch: { name: 'Nell', title: 'The Wren\'s Nest',
    look: look('skin-4', 'curly', 'brown', 'tw-hoodie', 'tw-lanyard', { ...WOMAN, headwear: 'tw-cap' }) },
  coach: { name: 'Mo', title: 'Floor trainer',
    look: look('skin-4', 'bald', 'black', 'tw-fleece', 'glasses', MAN) },
  'colleague-lobby-1': { name: 'Bea', title: 'Operations',
    look: look('skin-1', 'curly', 'blonde', 'blouse', 'coffee', WOMAN) },
  'colleague-lobby-2': { name: 'Hugo', title: 'Applicant',
    look: look('skin-4', 'short', 'black', 'suit-grey', 'tie', MAN) },

  'mentor-1': { name: 'Priya', title: 'Bond trader',
    look: look('skin-4', 'ponytail', 'black', 'blouse', 'headset', { ...WOMAN, tint: '#1f8f8a' }) },
  'mentor-2': { name: 'Marcus', title: 'Credit trader', look: look('skin-5', 'crop', 'black', 'vest', 'glasses', MAN) },
  'mentor-3': { name: 'Ingrid', title: 'Rates trader',
    look: look('skin-1', 'bob', 'blonde', 'sweater', 'none', WOMAN) },
  'mentor-4': { name: 'Tomasz', title: 'Senior bond trader',
    look: look('skin-2', 'quiff', 'silver', 'suit-navy', 'tie', MAN) },
  'colleague-bonds-1': { name: 'Joon', title: 'Bond sales',
    look: look('skin-2', 'short', 'black', 'shirt', 'coffee') },
  'colleague-bonds-2': { name: 'Farah', title: 'Bond analyst',
    look: look('skin-3', 'long', 'brown', 'blazer', 'lanyard', WOMAN) },
  'colleague-bonds-3': { name: 'Leo', title: 'Junior bond trader',
    look: look('skin-1', 'curly', 'auburn', 'vest', 'headset') },

  'mentor-5': { name: 'Noor', title: 'Options trader',
    look: look('skin-3', 'long', 'black', 'sweater', 'glasses', { ...WOMAN, tint: '#7a4fb0' }) },
  'mentor-6': { name: 'Felix', title: 'Options market maker',
    look: look('skin-1', 'quiff', 'brown', 'shirt', 'tie', MAN) },
  'mentor-7': { name: 'Chiara', title: 'Volatility trader',
    look: look('skin-2', 'bun', 'brown', 'blazer', 'none', { ...WOMAN, tint: '#2f7f5f' }) },
  'mentor-8': { name: 'Kwame', title: 'Senior options trader',
    look: look('skin-5', 'bald', 'black', 'vest', 'headset', MAN) },
  'colleague-options-1': { name: 'Pilar', title: 'Volatility analyst',
    look: look('skin-4', 'bob', 'teal', 'sweater', 'scarf', { tint: '#c9843a' }) },
  'colleague-options-2': { name: 'Dmitri', title: 'Options sales',
    look: look('skin-1', 'short', 'blonde', 'suit-grey', 'none', MAN) },
  'colleague-options-3': { name: 'Tess', title: 'Junior options trader',
    look: look('skin-3', 'ponytail', 'auburn', 'shirt', 'lanyard', WOMAN) },

  head: { name: 'Gwen', title: 'Head of trading', look: look('skin-4', 'bob', 'silver', 'pinstripe', 'scarf', WOMAN) },
  'colleague-executive-1': { name: 'Emil', title: 'Assistant to the head of trading',
    look: look('skin-2', 'short', 'brown', 'suit-navy', 'glasses') },
  'colleague-executive-2': { name: 'Vikram', title: 'Risk manager',
    look: look('skin-4', 'crop', 'black', 'suit-grey', 'lanyard', MAN) },
  compliance: { name: 'Ines', title: 'Compliance officer',
    look: look('skin-3', 'bun', 'black', 'suit-navy', 'glasses', WOMAN) },

  mailroom: { name: 'Walt', title: 'Mail room',
    look: look('skin-1', 'crop', 'silver', 'sweater', 'none', { ...MAN, headwear: 'beanie', tint: '#7a6a4a' }) },
  'analyst-roof': { name: 'Mateo', title: 'First-year options analyst',
    look: look('skin-3', 'curly', 'black', 'shirt', 'tie', { ...MAN, headwear: 'headphones' }) },
};

/** The first name of the person (or shopkeeper) a Thing id stands for. */
export function nameOf(id) {
  return CAST[id].name;
}

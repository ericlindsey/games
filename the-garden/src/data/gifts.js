// Gifts: as the garden grows, friends send plants that cannot be found in the
// woods round about, each with a letter. Pure data; all text our own.
//
//   at      the garden's worth (systems/garden.js worth) at which it comes
//   when    instead of `at`, a test of the state ('pool': the pool cleared)
//   from    who sends it (shown under the letter)

export const GIFTS = [
  {
    id: 'kingsfoil', at: 8, from: 'The Warden of the Houses of Healing',
    letter: 'Lady, word reached the Houses that you have taken up a spade in Ithilien, and we are glad of it. Here is a root of athelas from our own beds. It is a plain-looking thing until it is needed. Set it near the door where a hand can find it quickly.',
  },
  {
    id: 'evermind', at: 18, from: 'Éomer, your brother',
    letter: 'Sister, they tell me in Edoras that you are digging. I did not believe it until Elfhelm swore to it. These bulbs were lifted from the mounds below the town, with leave, and with care. Plant them where you will see them every day. They flower in every season, as you know, and they will remind you of home.',
  },
  {
    id: 'whiteRose', at: 30, from: 'Faramir',
    letter: 'I have begged a cutting from the oldest rose in the Citadel, the one that climbs the wall by the Steward\'s door. The gardener grumbled, but he gave it. It was my mother\'s favourite. I would like to see it grow where you are making something new.',
  },
  {
    id: 'alfirin', at: 44, from: 'Imrahil of Dol Amroth',
    letter: 'Kinswoman, the meadows of Lebennin are white and gold with these just now, and the bells ring as the wind passes. Faramir writes that your pool is coming clear. Set them where the sun lies longest. They like their feet dry and their faces warm.',
  },
  {
    id: 'waterLily', when: 'pool', from: 'Damrod, of the Rangers of Ithilien',
    letter: 'My lady, we saw from the hill that the old pool shines again. There is a lily in a still reach of the Anduin that I have watched since I was a boy. I have brought you one root of it, wrapped in moss. Set it in the water and leave it be; it will know what to do.',
  },
  {
    id: 'niphredil', at: 60, from: 'Legolas, of the Elves of Ithilien',
    letter: 'Those of my people who have come to these woods send greeting to the Lady of the Garden. We have brought this from far away, and we do not give it lightly. It wants a cool place, shaded at noon, and patience. It will repay you.',
  },
  {
    id: 'elanor', at: 78, from: 'Legolas, of the Elves of Ithilien',
    letter: 'A second gift, and the last we have to give. It is a small gold star of a flower, and it does not fade. Gimli says a garden is only a quarry with ideas above its station. I have told him he must come and see yours.',
  },
  {
    id: 'pipeweed', at: 95, from: 'Peregrin Took, of the Guard of the Citadel',
    letter: 'Dear Lady Éowyn, Merry says it is not a proper garden without some leaf in it, and I agree. These seedlings came from a tub on the sixth circle, grown from Shire seed, so mind them. They want sun and a sheltered wall. If they do well, I shall come and help you smoke them. That is a promise.',
  },
];

export const GIFT = Object.fromEntries(GIFTS.map((g) => [g.id, g]));

/** The next gift due, given the garden's worth and the pool, or null. */
export function giftDue(state, worth, poolClear) {
  for (const g of GIFTS) {
    if (state.gifts.includes(g.id)) continue;
    if (g.when === 'pool' ? poolClear >= 1 : worth >= g.at) return g;
  }
  return null;
}

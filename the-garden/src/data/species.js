// Every plant in the game: what it is called, what the herbal says of it, how
// it grows and what it looks like. Pure data (colours are sRGB hex numbers).
//
//   kind     'herb' | 'flower' | 'shrub' | 'tree' | 'fern' | 'weed'
//   form     the generator in plants/forms.js
//   home     where it grows wild (world/wild.js): stones, meadow, wood, brake,
//            slope, water, thicket, glade; empty for gifts and the garden's weeds
//   grow     seconds of tending (game time) from seed to full grown
//   size     [height, spread] full grown, metres
//   take     what can be taken from a wild one: 'plant' (dug up whole) and/or 'seed'
//   gift     given, never found
//   clear    weeds: how many pulls to clear it; `prune` ones are tamed, not removed
//   p        the generator's own parameters
//
// All names follow the books or plain English; every note is our own writing.

export const SPECIES = {
  // ---------------------------------------------------------------- herbs
  thyme: {
    name: 'Thyme', kind: 'herb', form: 'mat', home: ['stones', 'slope'], grow: 260, size: [0.1, 0.55], take: ['plant', 'seed'],
    note: 'Creeps over warm stones in a close, woody mat. Tread on it and the air fills with its scent. Bees will not leave it alone.',
    p: { cell: 'thyme', sprigs: 70, sprigLen: 0.07, leaf: 0x5e6e44, leaf2: 0x7a7a50, flower: 0xc9a2cf, bloom: 'tiny', bloomSize: 0.02, blooms: 40 },
  },
  stonecrop: {
    name: 'Stonecrop', kind: 'herb', form: 'mat', home: ['stones'], grow: 200, size: [0.07, 0.35], take: ['plant'],
    note: 'Plump little leaves that keep water like a cistern, so it can live in a crack with no soil to speak of. Stars of yellow in early summer.',
    p: { cell: 'sedum', sprigs: 40, sprigLen: 0.05, leaf: 0x7c9a4a, leaf2: 0xa0a050, flower: 0xf2d23a, bloom: 'tiny', bloomSize: 0.022, blooms: 30, upright: 0.85 },
  },
  saxifrage: {
    name: 'Saxifrage', kind: 'herb', form: 'cushion', home: ['stones'], grow: 240, size: [0.16, 0.3], take: ['plant'],
    note: 'Its name means stone-breaker. It sits in a tight cushion in the joints of old walls and sends up sprays of tiny white stars.',
    p: { leaf: 0x5f7f3e, flower: 0xfafaf2, rosettes: 7, stalks: 9 },
  },
  blueSage: {
    name: 'Blue sage', kind: 'herb', form: 'herb', home: ['slope', 'stones'], grow: 360, size: [0.55, 0.65], take: ['plant', 'seed'],
    note: 'Soft grey leaves, pebbled like a toad\'s back, and whorls of blue flowers on upright spikes. A tea of it eases a sore throat.',
    p: { mound: true, stems: 24, spread: 0.75, leafy: 0.62, leafCell: 'sage', leaf: 0x8a9a7a, leafLen: 0.085, leafWid: 0.036, pairs: 6, woody: 0.25,
      bloom: 'whorls', flower: 0x6a6ad0, flower2: 0x8c84e0, whorls: 6, floret: 0.014, spikeLen: 0.22 },
  },
  redSage: {
    name: 'Red sage', kind: 'herb', form: 'herb', home: ['slope', 'thicket'], grow: 360, size: [0.7, 0.6], take: ['plant', 'seed'],
    note: 'A sage with fresh green leaves and flowers of a red bright enough to stop you on the path. Small birds come to it for the nectar.',
    p: { mound: true, stems: 18, spread: 0.6, leafy: 0.55, leafCell: 'heart', leaf: 0x5a7a3a, leafLen: 0.085, leafWid: 0.06, pairs: 5,
      bloom: 'whorls', flower: 0xd0282a, flower2: 0xe84030, whorls: 5, floret: 0.022, spikeLen: 0.25 },
  },
  paleSage: {
    name: 'Pale sage', kind: 'herb', form: 'herb', home: ['brake', 'thicket'], grow: 380, size: [0.8, 0.6], take: ['plant', 'seed'],
    note: 'Tall and a little sticky, with hooded flowers the colour of new cream and leaf-light. It prefers the dappled edge of a wood.',
    p: { mound: true, stems: 16, spread: 0.55, leafy: 0.55, leafCell: 'heart', leaf: 0x6a8a44, leafLen: 0.1, leafWid: 0.07, pairs: 5,
      bloom: 'whorls', flower: 0xe2e6b0, flower2: 0xf0eec8, whorls: 6, floret: 0.024, spikeLen: 0.28 },
  },
  marjoram: {
    name: 'Marjoram', kind: 'herb', form: 'herb', home: ['slope', 'meadow'], grow: 300, size: [0.45, 0.45], take: ['plant', 'seed'],
    note: 'Small soft leaves, warm and sweet when crushed, and loose heads of pink flowers that butterflies love. Good in any pot.',
    p: { mound: true, stems: 30, spread: 0.65, leafy: 0.7, leafCell: 'ovate', leaf: 0x5c7a3c, leafLen: 0.034, leafWid: 0.024, pairs: 9, flowerEvery: 2,
      bloom: 'heads', flower: 0xd8a0c0, flower2: 0xc07aa8, head: 0.03 },
  },
  lavender: {
    name: 'Lavender', kind: 'herb', form: 'herb', home: ['slope'], grow: 420, size: [0.6, 0.7], take: ['plant', 'seed'],
    note: 'A grey mound of narrow leaves, and above it in summer a haze of purple spikes on long bare stalks. Laid among linen, it keeps the moth away.',
    p: { mound: true, stems: 40, spread: 0.85, leafy: 0.45, sprig: 'rosemary', sprigLen: 0.1, leaf: 0x8a9c80, leafLen: 0.045, leafWid: 0.006, pairs: 9, woody: 0.3, flowerEvery: 1,
      bloom: 'spike', flower: 0x7a5ab8, flower2: 0x9a7ad0, spikeLen: 0.06, stalk: 0.25 },
  },
  rosemary: {
    name: 'Rosemary', kind: 'herb', form: 'shrub', home: ['slope', 'stones'], grow: 520, size: [0.9, 0.9], take: ['plant'],
    note: 'Dew of the sea, they call it in the south. Dark needle leaves, pale blue flowers along the stems, and a clean sharp scent that clears the head.',
    p: { stems: 9, height: 0.9, spread: 0.9, bark: 'stringy', barkColor: 0x8a7a68, levels: [6, 5], leafMode: 'card', leafCell: 'rosemary', leaf: 0x3c5a3e, leafLen: 0.16, leafWid: 0.07, leafDensity: 22,
      flower: 0xa8b8e8, bloom: 'tiny', bloomSize: 0.015, blooms: 60, upright: 0.8 },
  },
  parsley: {
    name: 'Parsley', kind: 'herb', form: 'rosette', home: ['meadow', 'water'], grow: 220, size: [0.3, 0.3], take: ['plant', 'seed'],
    note: 'Bright, flat-leaved and new-sprouting in the spring. Every cook wants it; it is slow to come from seed, so be patient.',
    p: { leaves: 16, leafCell: 'parsley', leaf: 0x4a8a2e, leafLen: 0.12, leafWid: 0.09, petiole: 0.12, tilt: 0.55, curl: 0.4,
      bloom: 'umbel', flower: 0xe0e090, scapes: 2, scape: 0.4, bloomSize: 0.07 },
  },
  // ---------------------------------------------------------------- flowers
  primerole: {
    name: 'Primerole', kind: 'flower', form: 'rosette', home: ['brake', 'wood'], grow: 240, size: [0.15, 0.28], take: ['plant', 'seed'],
    note: 'The first rose of the year, the old name says, though it is no rose. Pale yellow flowers in a nest of crinkled leaves under the hazels.',
    p: { leaves: 11, leafCell: 'obovate', leaf: 0x5e8a3a, leafLen: 0.13, leafWid: 0.055, tilt: 1.0, curl: 0.6,
      bloom: 'star', flower: 0xf0de68, flower2: 0xf6e890, eye: 0xe0a020, petals: 5, petalCell: 'p_notch', bloomSize: 0.032, scapes: 7, scape: 0.1, open: 1.4 },
  },
  woodAnemone: {
    name: 'Wood anemone', kind: 'flower', form: 'herb', home: ['brake', 'wood'], grow: 200, size: [0.15, 0.2], take: ['plant'],
    note: 'Windflower. White stars, flushed pink underneath, that open in the sun and close and nod when cloud comes over. They carpet the ground under the filberts.',
    p: { stems: 4, spread: 0.3, leafCell: 'palmate', leaf: 0x4e7a34, leafLen: 0.05, leafWid: 0.06, pairs: 0, whorl: 3, stemLen: 0.14,
      bloom: 'star', flower: 0xf8f6f0, flower2: 0xfafaf8, eye: 0xf0d860, petals: 6, petalCell: 'p_point', bloomSize: 0.03, open: 1.3 },
  },
  crownAnemone: {
    name: 'Crown anemone', kind: 'flower', form: 'herb', home: ['meadow', 'slope'], grow: 260, size: [0.28, 0.2], take: ['plant', 'seed'],
    note: 'A wide cup of scarlet with a dark eye, standing up out of the turf on a single stem. Some are purple, some blue; red is commonest here.',
    p: { stems: 3, spread: 0.2, leafCell: 'palmate', leaf: 0x4e7a34, leafLen: 0.06, leafWid: 0.06, pairs: 0, whorl: 3, stemLen: 0.26, basal: 6,
      bloom: 'star', flower: 0xd8202a, flower2: 0xe83040, eye: 0x241c30, eyeCell: 'disc', petals: 6, petalCell: 'p_round', bloomSize: 0.06, open: 1.0, cup: 0.35, colours: [0xd8202a, 0x8a3ab0, 0x4a5ad0] },
  },
  asphodel: {
    name: 'Asphodel', kind: 'flower', form: 'bulb', home: ['meadow', 'glade'], grow: 380, size: [1.0, 0.45], take: ['plant', 'seed'],
    note: 'A fountain of narrow leaves and a tall spire of white star flowers, each petal with a brown thread down its middle. It nods in the long grass.',
    p: { leaves: 18, leafCell: 'linear', leaf: 0x587a40, leafLen: 0.45, leafWid: 0.018, arch: 1.2,
      bloom: 'raceme', flower: 0xf6f2ea, flower2: 0xfaf8f2, petals: 6, petalCell: 'p_tepal', bloomSize: 0.035, scapes: 2, scape: 1.0, florets: 22, open: 1.35, branchy: 1 },
  },
  lily: {
    name: 'White lily', kind: 'flower', form: 'lily', home: ['glade', 'water'], grow: 460, size: [1.2, 0.3], take: ['plant'],
    note: 'Tall, with leaves all the way up the stem, and great white trumpets that scent the whole garden at dusk. Half-opened, they nod in the grass.',
    p: { leaf: 0x5a8a3a, leafLen: 0.12, leafWid: 0.02, flower: 0xfbfaf4, flower2: 0xfafaf0, flowers: 5, bloomSize: 0.14, stemLen: 1.15, recurve: 1.0, cell: 'p_point' },
  },
  martagon: {
    name: 'Martagon lily', kind: 'flower', form: 'lily', home: ['wood', 'brake'], grow: 460, size: [1.0, 0.3], take: ['plant'],
    note: 'Leaves in rings up the stem and many nodding flowers of dusky pink, their petals curled right back like a turban. Found in the shade of the woods.',
    p: { leaf: 0x4e7a34, leafLen: 0.12, leafWid: 0.03, whorled: true, flower: 0xc07890, flower2: 0xd890a8, flowers: 9, bloomSize: 0.07, stemLen: 1.0, recurve: 2.6, nod: true, cell: 'p_lily' },
  },
  flag: {
    name: 'Yellow flag', kind: 'flower', form: 'iris', home: ['water'], grow: 400, size: [0.9, 0.5], take: ['plant'],
    note: 'An iris of the waterside, with leaves like swords and flowers of clear yellow. It will stand with its feet in the pool.',
    p: { leaf: 0x557a3c, leafLen: 0.85, leafWid: 0.035, fans: 3, flower: 0xf2d22a, flower2: 0xf8e060, flowers: 3, bloomSize: 0.09 },
  },
  iris: {
    name: 'Blue iris', kind: 'flower', form: 'iris', home: ['slope', 'stones'], grow: 400, size: [0.7, 0.4], take: ['plant'],
    note: 'Grey-green swords and great ruffled flowers of blue and violet. It likes a dry, warm bank and its roots half out of the soil.',
    p: { leaf: 0x6e8a74, leafLen: 0.55, leafWid: 0.035, fans: 2, flower: 0x6a5ad0, flower2: 0x8a7ae0, flowers: 2, bloomSize: 0.1 },
  },
  poppy: {
    name: 'Poppy', kind: 'flower', form: 'herb', home: ['meadow'], grow: 220, size: [0.5, 0.25], take: ['seed'],
    note: 'Silky scarlet, a black blotch at the heart, gone in a day and followed by another. It springs up wherever the ground has been broken.',
    p: { stems: 4, spread: 0.3, leafCell: 'thistle', leaf: 0x5e7a44, leafLen: 0.07, leafWid: 0.035, pairs: 2, stemLen: 0.45, basal: 7, hairy: true,
      bloom: 'star', flower: 0xe0201a, flower2: 0xf0301c, eye: 0x30303a, eyeCell: 'disc', petals: 4, petalCell: 'p_poppy', bloomSize: 0.075, open: 1.05, cup: 0.45 },
  },
  violet: {
    name: 'Sweet violet', kind: 'flower', form: 'rosette', home: ['wood', 'brake'], grow: 220, size: [0.1, 0.2], take: ['plant'],
    note: 'Heart-shaped leaves close to the ground and small purple flowers with a scent you notice only once; after that it hides from you.',
    p: { leaves: 10, leafCell: 'violet', leaf: 0x3e6a2a, leafLen: 0.05, leafWid: 0.05, petiole: 0.06, tilt: 0.9, curl: 0.3,
      bloom: 'star', flower: 0x6040a0, flower2: 0x8060c0, eye: 0xf0f0f0, petals: 5, petalCell: 'p_round', bloomSize: 0.022, scapes: 6, scape: 0.09, open: 1.2, nod: 0.9 },
  },
  cyclamen: {
    name: 'Cyclamen', kind: 'flower', form: 'rosette', home: ['wood'], grow: 300, size: [0.12, 0.2], take: ['plant'],
    note: 'Marbled leaves and pink flowers whose petals sweep straight back, as if blown by a wind only they can feel. It grows from a round tuber under the pines.',
    p: { leaves: 8, leafCell: 'cyclamen', leaf: 0x3a5a2a, leafLen: 0.05, leafWid: 0.05, petiole: 0.06, tilt: 1.1, curl: 0.2,
      bloom: 'swept', flower: 0xe080a8, flower2: 0xf0a0c0, petals: 5, petalCell: 'p_point', bloomSize: 0.025, scapes: 6, scape: 0.13 },
  },
  daisy: {
    name: 'Daisy', kind: 'flower', form: 'rosette', home: ['meadow', 'glade'], grow: 160, size: [0.1, 0.15], take: ['plant', 'seed'],
    note: 'The eye of the day: it opens at sunrise and shuts at evening. White rays, tipped pink, round a golden heart.',
    p: { leaves: 12, leafCell: 'obovate', leaf: 0x4e7a34, leafLen: 0.045, leafWid: 0.02, tilt: 1.35, curl: 0.2,
      bloom: 'daisy', flower: 0xfafaf8, flower2: 0xf0b0c0, petals: 22, bloomSize: 0.025, scapes: 4, scape: 0.08 },
  },
  foxglove: {
    name: 'Foxglove', kind: 'flower', form: 'rosette', home: ['brake', 'wood'], grow: 480, size: [1.3, 0.4], take: ['seed'],
    note: 'A rosette of soft leaves for a year, then a tall spire hung all down one side with pink bells, freckled inside. Handsome and poisonous.',
    p: { leaves: 14, leafCell: 'lanceolate', leaf: 0x587a44, leafLen: 0.24, leafWid: 0.08, tilt: 1.15, curl: 0.5,
      bloom: 'bells', flower: 0xc880b0, flower2: 0xd898c0, petalCell: 'p_lily', bloomSize: 0.04, scapes: 1, scape: 1.25, florets: 26 },
  },
  hyacinth: {
    name: 'Grape hyacinth', kind: 'flower', form: 'bulb', home: ['meadow', 'slope'], grow: 180, size: [0.15, 0.12], take: ['plant'],
    note: 'Tiny bells packed tight on a short spike, the deep blue of a storm cloud, with a rim of white. They smell faintly of plums.',
    p: { leaves: 6, leafCell: 'linear', leaf: 0x4e7a34, leafLen: 0.16, leafWid: 0.008, arch: 1.6,
      bloom: 'grape', flower: 0x3a3ab0, flower2: 0x5a5ad0, bloomSize: 0.008, scapes: 2, scape: 0.13, florets: 26 },
  },
  fern: {
    name: 'Fern', kind: 'fern', form: 'fern', home: ['wood', 'water', 'brake'], grow: 420, size: [0.8, 0.9], take: ['plant'],
    note: 'In spring the new fronds come up through the moss tightly coiled, like a bishop\'s staff, and unroll a little more each day.',
    p: { fronds: 12, len: 0.8, wid: 0.28, leaf: 0x4e8030, young: 4 },
  },
  // ---------------------------------------------------------------- shrubs
  myrtle: {
    name: 'Myrtle', kind: 'shrub', form: 'shrub', home: ['thicket', 'slope'], grow: 700, size: [1.6, 1.4], take: ['plant', 'seed'],
    note: 'Small, glossy, dark leaves that smell of spice when rubbed, and white flowers that are nearly all stamens, like little bursts of light.',
    p: { stems: 6, height: 1.6, spread: 1.4, bark: 'smooth', barkColor: 0x8a7464, levels: [6, 5], leafMode: 'card', leafCell: 'cl_bay', leaf: 0x34502a, leafLen: 0.2, leafWid: 0.16, leafDensity: 16,
      bloom: 'star', flower: 0xfaf8f0, eye: 0xf8f0d0, petals: 5, petalCell: 'p_round', bloomSize: 0.022, blooms: 40, centreSize: 0.8 },
  },
  bay: {
    name: 'Bay', kind: 'shrub', form: 'shrub', home: ['thicket'], grow: 900, size: [3.2, 2.2], take: ['plant'],
    note: 'Dark, leathery, aromatic leaves for the pot and, of old, for crowns of victory. It grows slowly into a dense small tree.',
    p: { stems: 4, height: 3.2, spread: 2.2, bark: 'smooth', barkColor: 0x6a6258, levels: [6, 5], leafMode: 'card', leafCell: 'cl_bay', leaf: 0x2e4a24, leafLen: 0.42, leafWid: 0.34, leafDensity: 9, upright: 0.6 },
  },
  juniper: {
    name: 'Juniper', kind: 'shrub', form: 'shrub', home: ['stones', 'slope'], grow: 900, size: [1.8, 1.4], take: ['plant'],
    note: 'Prickly blue-green sprays and dusty blue berries that take two years to ripen. Burnt, its wood smells clean and sweet.',
    p: { stems: 5, height: 1.8, spread: 1.4, bark: 'stringy', barkColor: 0x7a5e4c, levels: [6, 5], leafMode: 'card', leafCell: 'juniper', leaf: 0x3e5a48, leafLen: 0.22, leafWid: 0.14, leafDensity: 9, upright: 0.7, core: 0x1c2a20 },
  },
  broom: {
    name: 'Broom', kind: 'shrub', form: 'shrub', home: ['slope', 'thicket'], grow: 600, size: [1.5, 1.4], take: ['seed'],
    note: 'Green switches, nearly leafless, that light up gold all over in spring with pea-flowers. The pods crack open in the heat with a sound like tiny fingers snapping.',
    p: { stems: 10, height: 1.5, spread: 1.4, bark: 'green', barkColor: 0x5a7a3a, levels: [7, 0], leafMode: 'single', leafCell: 'lanceolate', leaf: 0x4a6a2e, leafLen: 0.012, leafWid: 0.005, leafDensity: 40, upright: 0.9, twiggy: true,
      bloom: 'lipped', flower: 0xf4cc1a, flower2: 0xf8dc40, bloomSize: 0.018, blooms: 180 },
  },
  wildRose: {
    name: 'Wild rose', kind: 'shrub', form: 'shrub', home: ['thicket', 'brake'], grow: 800, size: [1.8, 1.8], take: ['plant'],
    note: 'Arching thorny stems and simple pink roses with five petals and a golden boss. In autumn the hips are red and good for a winter syrup.',
    p: { stems: 7, height: 1.8, spread: 1.8, bark: 'green', barkColor: 0x6a5a3a, levels: [5, 4], arch: 0.9, leafMode: 'single', leafCell: 'rose', leaf: 0x3e6a2e, leafLen: 0.11, leafWid: 0.09, leafDensity: 34,
      bloom: 'rose', flower: 0xf0a8b8, flower2: 0xfac8d0, bloomSize: 0.055, blooms: 18 },
  },
  filbert: {
    name: 'Filbert', kind: 'shrub', form: 'shrub', home: ['brake'], grow: 1100, size: [4.0, 3.2], take: ['plant', 'seed'],
    note: 'A hazel of many stems, its round soft leaves just opening, still hung with yellow catkins. Squirrels will have the nuts unless you are quick.',
    p: { stems: 9, height: 4.0, spread: 3.2, bark: 'smooth', barkColor: 0x7a6a5a, levels: [6, 5], leafMode: 'card', leafCell: 'cl_hazel', leaf: 0x6a9a3a, leafLen: 0.42, leafWid: 0.36, leafDensity: 7, upright: 0.65,
      bloom: 'catkin', flower: 0xd8c870, bloomSize: 0.06, blooms: 40 },
  },
  tamarisk: {
    name: 'Tamarisk', kind: 'shrub', form: 'shrub', home: ['thicket', 'water'], grow: 900, size: [3.2, 3.0], take: ['plant'],
    note: 'Feathery, salt-tolerant, with sprays of tiny pink flowers that look like smoke from a distance. It loves a sunny bank by water.',
    p: { stems: 6, height: 3.2, spread: 3.0, bark: 'furrowed', barkColor: 0x6a4e40, levels: [5, 5], arch: 0.5, leafMode: 'card', leafCell: 'tamarisk', leaf: 0x7a9a6a, leafLen: 0.4, leafWid: 0.22, leafDensity: 5, droop: 0.6,
      flowerTint: 0xe8b0c0 },
  },
  terebinth: {
    name: 'Terebinth', kind: 'shrub', form: 'shrub', home: ['thicket', 'stones'], grow: 1200, size: [4.0, 3.6], take: ['plant', 'seed'],
    note: 'A low tree with compound leaves that come up red in spring, and a resin with a sharp clean smell, like pine and lemon.',
    p: { stems: 3, height: 4.0, spread: 3.6, bark: 'smooth', barkColor: 0x6a5a50, levels: [6, 5], leafMode: 'card', leafCell: 'cl_terebinth', leaf: 0x6a5a30, leaf2: 0xa04a30, leafLen: 0.42, leafWid: 0.4, leafDensity: 5 },
  },
  olive: {
    name: 'Olive', kind: 'shrub', form: 'tree', home: ['slope'], grow: 1500, size: [5.0, 4.5], take: ['plant'],
    note: 'Silver-backed leaves that flicker grey and green in the wind, on a trunk that twists as it ages. An olive planted now will feed your grandchildren.',
    p: { tree: 'olive', height: 5, spread: 4.5, trunkR: 0.12 },
  },
  // ---------------------------------------------------------------- great trees (wild only: their seed may be taken)
  fir: {
    name: 'Silver fir', kind: 'tree', form: 'conifer', home: ['wood'], grow: 4000, size: [30, 9], take: ['seed'],
    note: 'Straight as a spear and very tall, with flat sprays of needles silvered underneath and upright cones that fall apart on the tree.',
    p: { type: 'fir', height: 30, spread: 9, trunkR: 0.55, leaf: 0x2c4a2c },
  },
  cedar: {
    name: 'Cedar', kind: 'tree', form: 'conifer', home: ['wood', 'glade'], grow: 5000, size: [26, 22], take: ['seed'],
    note: 'A great tree of level, layered boughs, flat as the floors of a house, dark and fragrant. The oldest here were planted when Gondor was young.',
    p: { type: 'cedar', height: 26, spread: 22, trunkR: 0.9, leaf: 0x2e4630 },
  },
  cypress: {
    name: 'Cypress', kind: 'tree', form: 'conifer', home: ['wood', 'glade'], grow: 3500, size: [22, 3.4], take: ['seed'],
    note: 'A tall dark flame of a tree, narrow and pointed, planted in rows by those who made the old gardens. Its wood does not rot.',
    p: { type: 'cypress', height: 22, spread: 3.4, trunkR: 0.4, leaf: 0x263e26 },
  },
  larch: {
    name: 'Larch', kind: 'tree', form: 'conifer', home: ['wood', 'brake'], grow: 3500, size: [24, 8], take: ['seed'],
    note: 'Bare all winter; in spring every twig puts out soft tufts of bright green, as if the tree had grown green fingers overnight.',
    p: { type: 'larch', height: 24, spread: 8, trunkR: 0.45, leaf: 0x7aaa3c },
  },
  pine: {
    name: 'Stone pine', kind: 'tree', form: 'conifer', home: ['slope', 'glade'], grow: 4000, size: [18, 14], take: ['seed'],
    note: 'A tall bare trunk and a wide, flat crown like a parasol. Its cones hold sweet nuts, if you can get them out.',
    p: { type: 'pine', height: 18, spread: 14, trunkR: 0.5, leaf: 0x3a5a30 },
  },
  ilex: {
    name: 'Holm oak', kind: 'tree', form: 'tree', home: ['wood', 'thicket'], grow: 5000, size: [18, 16], take: ['seed'],
    note: 'An evergreen oak, dark and dense, with small hard leaves that are prickly when young. Under it the shade is deep and cool all summer.',
    p: { tree: 'ilex', height: 18, spread: 16, trunkR: 0.7 },
  },
  oldOlive: {
    name: 'Old olive', kind: 'tree', form: 'tree', home: [], grow: 9000, size: [8, 9], take: [],
    note: 'Hollow, twisted and older than anyone can tell. Half of it is dead wood and the other half is still bearing.',
    p: { tree: 'olive', height: 8, spread: 9, trunkR: 0.5, old: true },
  },
  // ---------------------------------------------------------------- the garden's weeds
  bramble: {
    name: 'Bramble', kind: 'weed', form: 'bramble', home: [], grow: 600, size: [1.3, 2.6], take: [], clear: 3,
    note: 'Arching canes that root wherever they touch the ground. Given a few years it will bury anything.',
    p: { canes: 14, leaf: 0x3a5a2a, flower: 0xf4e8f0 },
  },
  nettle: {
    name: 'Nettle', kind: 'weed', form: 'herb', home: [], grow: 300, size: [0.9, 0.5], take: [], clear: 1,
    note: 'Stings, but means rich soil. Young tops make a good soup; the rest wants pulling.',
    p: { stems: 8, spread: 0.4, leafCell: 'nettle', leaf: 0x3e6a2a, leafLen: 0.1, leafWid: 0.06, pairs: 9, stemLen: 0.9 },
  },
  ivy: {
    name: 'Ivy', kind: 'weed', form: 'ivy', home: [], grow: 600, size: [0.25, 2.0], take: [], clear: 2,
    note: 'A dark carpet over everything. On the walls it may stay; on the paths and beds it smothers.',
    p: { leaf: 0x24401e, runners: 12 },
  },
  dock: {
    name: 'Dock', kind: 'weed', form: 'rosette', home: [], grow: 300, size: [0.8, 0.6], take: [], clear: 2,
    note: 'Big coarse leaves and a root like a carrot that goes down to the cellar. Rub a leaf on a nettle sting.',
    p: { leaves: 12, leafCell: 'dock', leaf: 0x4a6a2a, leafLen: 0.32, leafWid: 0.12, tilt: 0.6, curl: 0.6, petiole: 0.08,
      bloom: 'seedspike', flower: 0x8a5a3a, scapes: 2, scape: 0.8 },
  },
  thistle: {
    name: 'Thistle', kind: 'weed', form: 'rosette', home: [], grow: 300, size: [1.0, 0.6], take: [], clear: 2,
    note: 'Handsome enough, and the goldfinches love the down, but it seeds itself by the thousand.',
    p: { leaves: 14, leafCell: 'thistle', leaf: 0x5a7a50, leafLen: 0.25, leafWid: 0.1, tilt: 0.7, curl: 0.3,
      bloom: 'thistle', flower: 0xb050a0, scapes: 3, scape: 0.9, bloomSize: 0.04 },
  },
  rankGrass: {
    name: 'Rank grass', kind: 'weed', form: 'grass', home: [], grow: 200, size: [0.8, 0.5], take: [], clear: 1,
    note: 'Coarse, tussocky and full of seed. It grows over the edges of the paving and hides the stones.',
    p: { blades: 40, len: 0.7, leaf: 0x6a8a3a, heads: 6 },
  },
  elder: {
    name: 'Self-sown elder', kind: 'weed', form: 'shrub', home: [], grow: 900, size: [2.6, 2.0], take: [], clear: 3,
    note: 'Sprung from a seed a bird dropped, and now pushing the paving up. Its flowers make a cordial, but not here.',
    p: { stems: 4, height: 2.6, spread: 2.0, bark: 'furrowed', barkColor: 0x8a7a6a, levels: [5, 4], leafMode: 'card', leafCell: 'pinnate', leaf: 0x4a7a2e, leafLen: 0.22, leafWid: 0.16, leafDensity: 9,
      bloom: 'umbel', flower: 0xf4f0d8, bloomSize: 0.16, blooms: 9 },
  },
  oldRose: {
    name: 'Old rose', kind: 'weed', form: 'shrub', home: [], grow: 800, size: [2.2, 2.6], take: [], clear: 3, prune: 'gardenRose',
    note: 'Someone planted this long ago and it has run wild into a thicket. Cut it back hard and it may flower again.',
    p: { stems: 12, height: 2.2, spread: 2.6, bark: 'green', barkColor: 0x5a4e34, levels: [6, 5], arch: 1.1, leafMode: 'single', leafCell: 'rose', leaf: 0x3a5a2a, leafLen: 0.11, leafWid: 0.09, leafDensity: 30, dead: 0.35 },
  },
  gardenRose: {
    name: 'Garden rose', kind: 'shrub', form: 'shrub', home: [], grow: 600, size: [1.4, 1.3], take: ['plant'],
    note: 'The old rose, cut back and given air. Its flowers are full and many-petalled, deep pink, with a scent of honey and spice.',
    p: { stems: 7, height: 1.4, spread: 1.3, bark: 'green', barkColor: 0x5a4e34, levels: [5, 4], leafMode: 'single', leafCell: 'rose', leaf: 0x34582a, leafLen: 0.11, leafWid: 0.09, leafDensity: 36,
      bloom: 'rose', double: true, flower: 0xd04a78, flower2: 0xe87098, bloomSize: 0.08, blooms: 16 },
  },
  // ---------------------------------------------------------------- gifts
  kingsfoil: {
    name: 'Kingsfoil', kind: 'herb', form: 'rosette', home: [], gift: true, grow: 300, size: [0.25, 0.35], take: ['plant'],
    note: 'Long leaves with a sweet green smell that clears a room of sorrow. The healers of the City know what it can do in the right hands.',
    p: { leaves: 12, leafCell: 'lanceolate', leaf: 0x4a7a3a, leafLen: 0.16, leafWid: 0.045, tilt: 0.65, curl: 0.45,
      bloom: 'heads', flower: 0xf4f4f0, scapes: 3, scape: 0.25, bloomSize: 0.025 },
  },
  evermind: {
    name: 'Evermind', kind: 'flower', form: 'bulb', home: [], gift: true, grow: 300, size: [0.2, 0.18], take: ['plant'],
    note: 'Small white flowers like stars that bloom in every season. In the Mark they grow thick on the mounds where the kings sleep.',
    p: { leaves: 8, leafCell: 'linear', leaf: 0x587a44, leafLen: 0.18, leafWid: 0.008, arch: 1.4,
      bloom: 'nodding', flower: 0xfafaf6, flower2: 0xffffff, petals: 6, petalCell: 'p_point', bloomSize: 0.03, scapes: 5, scape: 0.18 },
  },
  whiteRose: {
    name: 'White rose', kind: 'shrub', form: 'shrub', home: [], gift: true, grow: 700, size: [1.5, 1.3], take: ['plant'],
    note: 'From the terraced gardens of the City. Many-petalled, ivory white, opening from buds faintly touched with green.',
    p: { stems: 7, height: 1.5, spread: 1.3, bark: 'green', barkColor: 0x5a4e34, levels: [5, 4], leafMode: 'single', leafCell: 'rose', leaf: 0x34582a, leafLen: 0.11, leafWid: 0.09, leafDensity: 36,
      bloom: 'rose', double: true, flower: 0xfaf6ee, flower2: 0xfffcf6, bloomSize: 0.085, blooms: 14 },
  },
  alfirin: {
    name: 'Alfirin', kind: 'flower', form: 'bulb', home: [], gift: true, grow: 320, size: [0.35, 0.2], take: ['plant'],
    note: 'Golden bells that ring, so the southern songs say, in the wind off the sea. They grow in the green fields of Lebennin.',
    p: { leaves: 8, leafCell: 'linear', leaf: 0x4e7a34, leafLen: 0.28, leafWid: 0.012, arch: 1.2,
      bloom: 'nodding', flower: 0xf0c020, flower2: 0xf8d850, petals: 6, petalCell: 'p_round', bloomSize: 0.035, scapes: 4, scape: 0.32, bell: true },
  },
  niphredil: {
    name: 'Niphredil', kind: 'flower', form: 'bulb', home: [], gift: true, grow: 300, size: [0.18, 0.15], take: ['plant'],
    note: 'A pale flower of the Golden Wood, white as the first snow and faintly green at the heart. It flowers in the cold.',
    p: { leaves: 6, leafCell: 'linear', leaf: 0x5a8a6a, leafLen: 0.15, leafWid: 0.009, arch: 1.3,
      bloom: 'nodding', flower: 0xf8fbf6, flower2: 0xe4f0e0, petals: 6, petalCell: 'p_round', bloomSize: 0.028, scapes: 4, scape: 0.15, bell: true },
  },
  elanor: {
    name: 'Elanor', kind: 'flower', form: 'rosette', home: [], gift: true, grow: 300, size: [0.1, 0.25], take: ['plant'],
    note: 'A small golden flower shaped like a star, from the Golden Wood. Its name means sun-star, and it is well named.',
    p: { leaves: 14, leafCell: 'elliptic', leaf: 0x4e7a34, leafLen: 0.03, leafWid: 0.014, tilt: 1.35, curl: 0.15,
      bloom: 'star', flower: 0xf8c820, flower2: 0xfad850, eye: 0xd09020, petals: 5, petalCell: 'p_point', bloomSize: 0.028, scapes: 12, scape: 0.07, open: 1.5 },
  },
  waterLily: {
    name: 'Water lily', kind: 'flower', form: 'waterlily', home: [], gift: true, water: true, grow: 400, size: [0.05, 1.2], take: ['plant'],
    note: 'Round leaves flat on the water and white flowers that open in the sun and close at evening. It needs clear, still water.',
    p: { pads: 9, flower: 0xfaf8f2, flower2: 0xf6e8f0, flowers: 3, bloomSize: 0.12 },
  },
  pipeweed: {
    name: 'Pipe-weed', kind: 'herb', form: 'herb', home: [], gift: true, grow: 500, size: [1.1, 0.6], take: ['plant'],
    note: 'Broad sticky leaves and clusters of pale pink trumpets. The halflings dry the leaves and smoke them, which they call an art.',
    p: { stems: 1, spread: 0.1, leafCell: 'elliptic', leaf: 0x5a8a3a, leafLen: 0.3, leafWid: 0.15, pairs: 0, alt: 10, stemLen: 1.0,
      bloom: 'trumpets', flower: 0xf0c0d0, flower2: 0xf8e0e8, bloomSize: 0.03 },
  },
};

export const SPECIES_IDS = Object.keys(SPECIES);

/** Whether a species is planted by the player (not a weed, not a great tree). */
export const plantable = (id) => { const s = SPECIES[id]; return !!s && s.kind !== 'weed' && s.kind !== 'tree'; };

/** Trees can be grown from seed in the garden, but only to a sapling's size in this life. */
export const SAPLING_CAP = 0.22;

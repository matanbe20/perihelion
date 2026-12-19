import type { App } from '../app';
import { utc } from '../astro/time';
import { findEclipse, geometry } from '../astro/eclipses';
import { toWorld } from '../render/bodyview';

export interface Stop { title: string; text: string; go: (a: App) => void; secs: number }
export interface Tour { id: string; name: string; about: string; stops: Stop[] }
export interface EventDef { id: string; name: string; when: string; about: string; run: (a: App) => void }
const DAY = 86400;

/** stand where the Moon's shadow axis meets Earth and look at the Sun */
export function totality(a: App, t: number, rate: number, fov = 2.6) { a.jump(() => { a.time(t, rate); a.e.rig.observe(a.body('earth'), a.body('sun'), fov, eclipseSpot(t), 1.0); }); }
/** direction from Earth's centre to the point under the Moon's shadow, world axes */
export function eclipseSpot(t: number) { const g = geometry(t), f = g.miss < 6378 ? Math.sqrt(6378 ** 2 - g.miss ** 2) : 0; return toWorld([g.foot[0] - g.ax[0] * f, g.foot[1] - g.ax[1] * f, g.foot[2] - g.ax[2] * f]).normalize(); }

export const TOURS: Tour[] = [
  { id: 'grand', name: 'The grand tour', about: 'Sun to Kuiper Belt in twelve stops', stops: [
    { title: 'A star', text: 'Everything here orbits this. The Sun is 1.4 million km wide and converts 4 million tonnes of itself into light every second.', secs: 13, go: (a) => { a.time(a.now(), 60); a.fly('sun', { zoom: 1.45, phase: 0.6, pitch: 0.12 }); } },
    { title: 'Mercury', text: 'The innermost planet, baked and battered. From noon to midnight its surface swings by 600 degrees.', secs: 13, go: (a) => { a.time(a.now(), 3600); a.fly('mercury', { zoom: 1.35, phase: 0.95, pitch: 0.12 }); } },
    { title: 'Venus', text: 'Sulphuric acid clouds hide a surface hot enough to melt lead. A warning about greenhouse gases the size of a planet.', secs: 13, go: (a) => { a.time(a.now(), 3600); a.fly('venus', { zoom: 1.35, phase: 1.15, pitch: 0.1 }); } },
    { title: 'Home', text: 'Every human who has ever lived, on one wet rock. The atmosphere is that thin blue line, no thicker than the skin of an apple.', secs: 15, go: (a) => { a.time(a.now(), 900); a.fly('earth', { zoom: 1.1, phase: 1.25, pitch: 0.28 }); } },
    { title: 'The edge of night', text: 'City lights mark where we live. Along the boundary between day and night, someone is watching every sunrise at once.', secs: 14, go: (a) => { a.time(a.now(), 300); a.fly('earth', { zoom: 0.62, phase: 2.25, pitch: 0.3 }); } },
    { title: 'Mars', text: 'Once it had rivers and perhaps an ocean. Valles Marineris, the scar across its middle, would stretch from New York to Los Angeles.', secs: 13, go: (a) => { a.time(a.now(), 1800); a.fly('mars', { zoom: 1.2, phase: 0.9, pitch: 0.08 }); } },
    { title: 'The asteroid belt', text: 'Every dot follows its own orbit. The belt has gaps where Jupiter’s pull clears asteroids away, and two swarms share Jupiter’s path ahead of it and behind it.', secs: 15, go: (a) => { a.time(a.now(), DAY * 20); a.fly('sun', { zoom: Math.log(2250), phase: 0.4, pitch: 0.82 }); } },
    { title: 'Jupiter', text: 'Eleven Earths wide. The Great Red Spot is a storm that has outlived everyone who ever first saw it.', secs: 15, go: (a) => { a.time(a.now(), 900); a.fly('jupiter', { zoom: 1.25, phase: 0.7, pitch: 0.05 }); } },
    { title: 'Io', text: 'Jupiter’s tides knead this moon until it melts. More than 400 volcanoes keep repaving it.', secs: 12, go: (a) => { a.time(a.now(), 300); a.fly('io', { zoom: 1.5, phase: 0.9, pitch: 0.05 }); } },
    { title: 'Saturn', text: 'The rings are wider than 20 Earths and about as thick as a house. Look for the planet’s shadow falling across them.', secs: 16, go: (a) => { a.time(a.now(), 900); a.fly('saturn', { zoom: 1.75, phase: 1.0, pitch: 0.36 }); } },
    { title: 'Uranus and Neptune', text: 'The ice giants. Uranus rolls around the Sun on its side. Neptune, so far out that it was discovered by calculation, is next.', secs: 13, go: (a) => { a.time(a.now(), 900); a.fly('uranus', { zoom: 1.7, phase: 0.7, pitch: 0.2 }); } },
    { title: 'Pluto and beyond', text: 'A small world with glaciers of nitrogen and a blue haze. Past it lie thousands of icy bodies, and two Voyagers still travelling.', secs: 14, go: (a) => { a.time(a.now(), 1800); a.fly('pluto', { zoom: 1.5, phase: 2.2, pitch: 0.14 }); } },
    { title: 'All of it', text: 'From out here the planets are sparks and the Sun is one star among many. Where to next is up to you.', secs: 14, go: (a) => { a.time(a.now(), DAY * 60); a.fly('sun', { zoom: Math.log(14500), phase: 0.2, pitch: 0.6 }); } }] },
  { id: 'ocean', name: 'Worlds with oceans', about: 'Where life might hide', stops: [
    { title: 'Earth', text: 'Our ocean covers 71% of the surface, yet all of it gathered up would make a ball only 1,400 km wide.', secs: 12, go: (a) => { a.time(a.now(), 900); a.fly('earth', { zoom: 1.2, phase: 0.6, pitch: 0.1 }); } },
    { title: 'Europa', text: 'Under these cracks lies a salty ocean that may be 100 km deep, warmed by the same tides that melt Io.', secs: 14, go: (a) => { a.fly('europa', { zoom: 1.25, phase: 0.8, pitch: 0.1 }); } },
    { title: 'Ganymede', text: 'Bigger than Mercury, with an ocean sandwiched between layers of ice, and a magnetic field of its own.', secs: 13, go: (a) => { a.fly('ganymede', { zoom: 1.3, phase: 0.8, pitch: 0.1 }); } },
    { title: 'Enceladus', text: 'Only 500 km across, yet its ocean sprays into space through cracks at the south pole. Cassini flew through the spray and tasted salt and organic molecules.', secs: 15, go: (a) => { a.fly('enceladus', { zoom: 1.3, phase: 0.9, pitch: -0.35 }); } },
    { title: 'Titan', text: 'Seas of liquid methane on the surface and probably a water ocean beneath. The thick orange haze hides both.', secs: 14, go: (a) => { a.fly('titan', { zoom: 1.4, phase: 1.5, pitch: 0.1 }); } }] },
  { id: 'scale', name: 'How big is space?', about: 'A sense of true scale', stops: [
    { title: 'Earth and Moon, to scale', text: 'Both are drawn at their true size and true distance. All the other planets would fit side by side in the gap.', secs: 14, go: (a) => { a.scale('true'); a.time(a.now(), 3600); a.fly('earth', { zoom: Math.log(170), phase: 1.2, pitch: 0.5 }); } },
    { title: 'Eight light-minutes', text: 'From here to the Sun is 150 million km. A jet airliner would need about 19 years.', secs: 13, go: (a) => { a.time(a.now(), DAY * 2); a.fly('sun', { zoom: Math.log(900), phase: 0.3, pitch: 0.5 }); } },
    { title: 'If we enlarge the planets', text: 'This is how posters show it. The sizes are exaggerated hundreds of times so that you can see them at all.', secs: 15, go: (a) => { a.scale('big'); a.time(a.now(), DAY * 6); } },
    { title: 'Side by side', text: 'Now the planets stand in a row at their true relative sizes, next to the edge of the Sun.', secs: 17, go: (a) => { a.scale('lineup'); } },
    { title: 'Back to the real thing', text: 'True scale again. Space is mostly space.', secs: 12, go: (a) => { a.scale('true'); } }] },
];

export const EVENTS: EventDef[] = [
  { id: 'e2027', name: 'Total solar eclipse, Luxor', when: '2 Aug 2027', about: 'Stand under the Moon’s shadow for one of the longest totalities of the century, over six minutes.', run: (a) => totality(a, utc(2027, 8, 2, 10, 4, 0), 30) },
  { id: 'e2024', name: 'Moon’s shadow crosses America', when: '8 Apr 2024', about: 'Watch from space as the umbra races from Mexico to Newfoundland.', run: (a) => a.jump(() => { a.time(utc(2024, 4, 8, 16, 40), 900); a.e.rig.place(a.body('earth'), { zoom: 0.95, phase: -0.18, pitch: 0.42 }); }) },
  { id: 'l2025', name: 'Blood Moon', when: '14 Mar 2025', about: 'Earth’s shadow turns the Moon copper red with the light of every sunset on Earth.', run: (a) => a.jump(() => { const e = findEclipse(utc(2025, 3, 1), 'lunar')!; a.time(e.t - 0.072, 600); a.e.rig.place(a.body('moon'), { zoom: 1.25, phase: 0.12, pitch: 0.05 }); }) },
  { id: 'gc2020', name: 'The great conjunction', when: '21 Dec 2020', about: 'Jupiter and Saturn, a tenth of a degree apart, through a telescope on Earth.', run: (a) => a.jump(() => { a.time(utc(2020, 12, 21, 12), 3600); a.e.rig.observe(a.body('earth'), a.body('jupiter'), 0.34); }) },
  { id: 'v2012', name: 'Transit of Venus', when: '6 Jun 2012', about: 'Venus crosses the face of the Sun as seen from Earth. The next one is in 2117.', run: (a) => a.jump(() => { a.time(utc(2012, 6, 5, 22, 20), 1200); a.e.rig.observe(a.body('earth'), a.body('sun'), 0.72); }) },
  { id: 'jup', name: 'Shadows on Jupiter', when: '24 Jan 2015', about: 'Galilean moons drag their shadows across Jupiter’s clouds.', run: (a) => a.jump(() => { a.time(utc(2015, 1, 24, 4, 50), 600); a.e.rig.place(a.body('jupiter'), { zoom: 1.2, phase: 0.25, pitch: 0.05 }); }) },
  { id: 'halley', name: 'Halley’s Comet returns', when: 'Jul 2061', about: 'Follow the comet through perihelion as its tail swings around the Sun.', run: (a) => a.jump(() => { a.time(utc(2061, 6, 20), DAY * 1.5); a.e.rig.place(a.body('halley'), { zoom: Math.log(1.1e7), phase: 1.5, pitch: 0.35 }); }) },
  { id: 'hb', name: 'Comet Hale–Bopp', when: 'Apr 1997', about: 'The great comet at its brightest, with separate blue ion and golden dust tails.', run: (a) => a.jump(() => { a.time(utc(1997, 3, 28), DAY / 2); a.e.rig.place(a.body('halebopp'), { zoom: Math.log(1.9e6), phase: 1.4, pitch: 0.25 }); }) },
  { id: 'vgr', name: 'Voyager 2 at Neptune', when: '25 Aug 1989', about: 'Humanity’s only visit to the eighth planet.', run: (a) => a.jump(() => { a.time(utc(1989, 8, 24, 22), 900); a.e.rig.place(a.body('neptune'), { zoom: 1.35, phase: 0.9, pitch: 0.2 }); }) },
  { id: 'nh', name: 'New Horizons at Pluto', when: '14 Jul 2015', about: 'Nine and a half years of flight for a few hours at Pluto.', run: (a) => a.jump(() => { a.time(utc(2015, 7, 14, 6), 600); a.e.rig.place(a.body('pluto'), { zoom: 1.5, phase: 0.6, pitch: 0.2 }); }) },
  { id: 'iss', name: 'Ride with the Space Station', when: 'Now', about: 'Sixteen sunrises a day, 420 km above the ground.', run: (a) => a.jump(() => { // begin mid-morning on the daylight side
    let t = a.now(), best = -9; const s = a.e.sim, e = s.get('earth'), i = a.body('iss'); for (let k = 0; k < 93; k++) { const q = a.now() + k / 1440; s.update(q); const d = -(i.rel[0] * e.pos[0] + i.rel[1] * e.pos[1] + i.rel[2] * e.pos[2]); if (d > best) { best = d; t = q; } }
    a.time(t - 14 / 1440, 30); a.e.rig.place(i, a.defaultView(i)); }) },
  { id: 'pulse', name: 'Race a beam of light', when: 'Now', about: 'Release a flash from the Sun and watch how slow light is. It needs 8 minutes to reach Earth and 4 hours to reach Neptune.', run: (a) => { a.scale('true'); a.time(a.now(), 60); a.e.pulse = a.now(); a.fly('sun', { zoom: Math.log(560), phase: 0.3, pitch: 0.75 }); } },
];

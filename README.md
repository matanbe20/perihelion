# Perihelion

A real-time model of the Solar System in Three.js: true sizes, true distances, real dates.

    npm install
    npm run dev      # http://localhost:5205
    npm test         # astronomy checks
    npm run build    # static site in dist/

## What is real
- Planets: JPL approximate elements (Standish), 3000 BC to 3000 AD. Moon: Meeus lunar theory (120 terms).
- Saturn and Jupiter moons, axial tilts and rotation from Lieske, Meeus and IAU models.
- Eclipse shadows, phases, transits and conjunctions come out of the geometry. Tested against published NASA eclipse times (within about a minute).
- 5,000 naked-eye stars from a catalogue. The belts follow the real gaps and resonances, but the individual rocks are statistical.

## What is approximate
- Spacecraft paths are gravity-assist arcs fitted between real encounter dates, not flight data. Spacecraft models are enlarged.
- The Space Station has the right height and tilt, but its position along the orbit is not live.
- Small moons use mean orbits. Close-up craters, cloud motion, Sun surface, aurora and Milky Way dust are procedural.
- Some maps fill in areas no probe has photographed, and Eris, Haumea, Makemake and Sedna are artist's impressions.

## Credits
Planet maps: Solar System Scope, CC BY 4.0 (some recoloured or edited). Moon and Pluto maps: NASA 3D Resources.
Music: made with Suno, see `music/`.
Stars and constellations: d3-celestial (BSD). Earth relief: three.js examples.

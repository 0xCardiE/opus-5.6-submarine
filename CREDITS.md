# Credits

Silent Killer is a non-commercial demo. It uses ideas and code from the sources in this table.
Some sources have a licence that does not permit commercial use. Do not sell this game.

| Source | Author | Licence | Used for |
|---|---|---|---|
| [Eternal Patrol: Adriatic](https://github.com/0xCardiE/submarine) | 0xCardiE | own work of the project owner | Sound engine, boat cues and crew voices; air raids and flak gun; breaking ships, fires, oil and survivors; outside camera and repair crew (adapted) |
| [U-441 patrols and losses](https://uboat.net/boats/u441.htm) | uboat.net | facts only, no text copied | Dates, aircraft and casualties of the sixth mission |
| [German submarine U-441](https://en.wikipedia.org/wiki/German_submarine_U-441) | Wikipedia contributors | CC BY-SA 4.0; facts only, no text copied | Flak boat conversion and the action of 12 July 1943 |
| [Aircraft losses to U-boats](https://uboat.net/history/aircraft_losses.htm) | uboat.net | facts only, no text copied | Aircraft types that attacked U-boats in the Bay of Biscay |
| [Auroras](https://www.shadertoy.com/view/XtGGRt) | nimitz (@stormoid) | unknown in the ports read; Shadertoy default is CC BY-NC-SA 3.0 | Aurora curtains: triNoise2d footprint, march and colour ramp. Read through the ports https://gist.github.com/makisho/cfe20d80537384af26fa67bf76189576 and https://godotshaders.com/shader/aurora-sky-shader/ |
| [Aurora sky shader (Godot port)](https://godotshaders.com/shader/aurora-sky-shader/) | BluePhoenix1 | CC0 | Idea of fewer, jittered steps in the aurora march |
| [three.js Sky.js (cloud slab)](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js) | three.js authors | MIT | Curved cloud shell intersection, dual-lobe phase, powder and multiple-scatter terms, limb-darkened sun disc |
| [Real-time dreamy Cloudscapes with Volumetric Raymarching](https://blog.maximeheckel.com/posts/real-time-cloudscapes-with-volumetric-raymarching/) | Maxime Heckel | unknown | Structure of the cloud march: Beer-Lambert light march and dithered start offset |
| [Better Fog](https://iquilezles.org/articles/fog/) | Inigo Quilez | unknown | Sun-tinted haze idea in skSky |
| [Designing Sound, Practical 31: Explosions (Pure Data patches)](https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/8375/designing_sound.zip/practical31.html) | Andy Farnell | unknown | Layered explosion structure (blast, fireball, shockwave, pressure wave) re-implemented in JavaScript in src/audio/bank.js |
| [reverbGen](https://github.com/adelespinasse/reverbGen) | adelespinasse | Apache-2.0 | Idea for generated impulse responses: decaying noise, fade-in and a low-pass that closes along the tail (own code in src/audio/dsp.js) |
| [engine-sound-generator](https://github.com/Antonio-R1/engine-sound-generator) | Antonio-R1 | MIT | Idea of an engine built from individual ignition pulses that feed exhaust resonances (own code for the diesel loop in src/audio/bank.js) |
| [Kokoro-82M text-to-speech](https://huggingface.co/hexgrad/Kokoro-82M) | hexgrad | Apache-2.0 | Computer-generated crew voices in assets/voice, taken from Eternal Patrol: Adriatic |
| [three.js](https://github.com/mrdoob/three.js) | three.js authors | MIT | WebGL renderer |
| [Heartfelt (rain on glass)](https://www.shadertoy.com/view/ltffzl) | Martijn Steinrucken (BigWings) | CC BY-NC-SA 3.0 | Water drops on the periscope lens |
| [ACES filmic fit](https://github.com/TheRealMJP/BakingLab/blob/master/BakingLab/ACES.hlsl) | Stephen Hill | MIT | Tone mapping |
| [Realistic smoke lighting with 6-way lighting in VFX Graph](https://unity.com/blog/engine-platform/realistic-smoke-with-6-way-lighting-in-vfx-graph) | Mathieu Muller (Unity) | unknown | Channel layout of the baked six-way lit smoke and spray flipbooks (src/fx/bake.js); method only, no code |
| [fBM](https://iquilezles.org/articles/fbm/) | Inigo Quilez | unknown | Octave gain and detuned lacunarity advice for the procedural noise (src/fx/bake.js, src/fx/surface.js); method only, no code |
| [In-scattering for spot lights](https://umbc1ok.github.io/posts/my-first-post) | Hubert Olejnik, after Miles Macklin | unknown | Idea of closed-form in-scattering for the searchlight beams (src/fx/surface.js); own derivation, no code |
| [The Effects of Nuclear Weapons, chapter II (online copy)](https://abomb1.org/nukeffct/enw77b2.html) | S. Glasstone, P. J. Dolan | unknown | Order of spray dome, column and fall-back surge in the water columns (src/fx/effects.js) |
| [Simple fog shader (closed-form point light in-scattering)](https://ijdykeman.github.io/graphics/simple_fog_shader) | Isaac Dykeman | unknown | Analytic haze around the cabin lamps (inscat in src/models/interior/material.js) |
| [Distance functions](https://iquilezles.org/articles/distfunctions/) | Inigo Quilez | unknown | Ellipsoid and capsule distance fields that shape the crew figures (src/models/interior/crew.js) |
| [Reflector.js (three.js examples)](https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/jsm/objects/Reflector.js) | three.js authors | MIT | Mirror camera with oblique near plane for the bilge water (src/models/interior/water.js) |
| [Importance Sampling of Area Lights in Participating Media (equi-angular sampling)](https://fpsunflower.github.io/ckulla/data/sketch01_importance_sampling_v2.pdf) | Christopher Kulla, Marcos Fajardo | unknown | Equiangular samples for the shadowed light shaft of the hanging lamp |
| [Value noise derivatives (erosion-style terrain fbm)](https://iquilezles.org/articles/morenoise/) | Inigo Quilez | unknown | Slope-damped fbm for the hills of Orkney and Namkwan (src/world/terrain.js) |
| [Biplanar mapping](https://iquilezles.org/articles/biplanar/) | Inigo Quilez | unknown | Two-plane noise projection on rocks, moor, buildings and boats (src/world/landscape/shading.js) |
| [Real-time Realistic Ocean Lighting using Seamless Transitions from Geometry to BRDF (lecture slides on the paper)](https://cgg.mff.cuni.cz/~jaroslav/teaching/2012-npgr031/prezentace/Realtime Realistic Ocean Lighting.pdf) | Eric Bruneton, Fabrice Neyret, Nicolas Holzschuch | unknown | Slope-variance filtering, Gaussian-slope sun glitter and mean Fresnel in the sea shader |
| [Real-time Animation and Rendering of Ocean Whitecaps](https://liris.cnrs.fr/Documents/Liris-5812.pdf) | Jonathan Dupuy, Eric Bruneton | unknown | Idea of whitecap coverage from the wave jacobian against a threshold, softened by its unresolved variance |
| [GodotOceanWaves](https://github.com/2Retr0/GodotOceanWaves) | 2Retr0 | MIT | Roughness-aware Fresnel formula, layered wave cascades, crest scattering tint |
| [three.js Reflector](https://github.com/mrdoob/three.js/blob/master/examples/jsm/objects/Reflector.js) | three.js authors | MIT | Mirror camera and oblique clip plane for ship reflections |
| [Pristine Major Minor Grid (filtered line technique)](https://gist.github.com/bgolus/3a561077c86b5bfead0d6cc521097bae) | Ben Golus | Unlicense / CC0 (as stated by the author) | Anti-aliased plate seams, rivets, planks and rails that fade to average coverage |
| [Shokaku-class aircraft carrier](https://en.wikipedia.org/wiki/Sh%C5%8Dkaku-class_aircraft_carrier) | Wikipedia contributors | CC BY-SA 4.0 | Reference dimensions and layout |
| [HMS Royal Oak (08)](https://en.wikipedia.org/wiki/HMS_Royal_Oak_(08)) | Wikipedia contributors | CC BY-SA 4.0 | Reference dimensions and layout |
| [SS Conte Rosso](https://en.wikipedia.org/wiki/SS_Conte_Rosso) | Wikipedia contributors | CC BY-SA 4.0 | Reference dimensions |
| [Flower-class corvette](https://en.wikipedia.org/wiki/Flower-class_corvette) | Wikipedia contributors | CC BY-SA 4.0 | Reference layout |
| [Water drop 3b - Physically based wet surfaces](https://seblagarde.wordpress.com/2013/04/14/water-drop-3b-physically-based-wet-surfaces/) | Sebastien Lagarde | unknown | Porosity-driven darkening and gloss change of wet paint, wood and steel on the player submarine |
| [three.js bumpmap_pars_fragment (perturbNormalArb, after Morten Mikkelsen 2010)](https://raw.githubusercontent.com/mrdoob/three.js/dev/src/renderers/shaders/ShaderChunk/bumpmap_pars_fragment.glsl.js) | three.js authors | MIT | Screen-space bump from procedural height (weld seams, planks, rivets) |

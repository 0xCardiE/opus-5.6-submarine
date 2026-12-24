# Silent Killer

Silent Killer is a submarine game set in World War II. It runs in a web browser. You command one submarine in seven missions from history. In six missions, you must sink the target and stay hidden from the escorts (the warships that protect the target). In the mission Stay Up and Fight, you fight aircraft on the surface.

This is a non-commercial demo. Claude Opus 5.6 made it. All models and textures come from code, and most sounds do too. The game contains small audio files for the crew voices and for four boat sounds.

Some sounds and ideas come from [Eternal Patrol: Adriatic](https://github.com/0xCardiE/submarine), a different submarine game by the same owner. A computer program made the crew voices.

**[Play the game](https://sillent-killer.cardie.games/)**

![The main menu with the missions](docs/images/menu.jpg)

| Periscope | Control room | Scapa Flow |
|---|---|---|
| ![A troop liner in the periscope](docs/images/periscope.jpg) | ![The control room of the submarine](docs/images/control-room.jpg) | ![Northern lights above Scapa Flow](docs/images/scapa-flow.jpg) |

## Missions

| Mission | Date | Place | Your boat |
|---|---|---|---|
| Inside the Columns | 18 October 1940 | North Atlantic | U-99 |
| The Crane Falls | 19 June 1944 | Philippine Sea | USS Cavalla |
| The Bull of Scapa Flow | 14 October 1939 | Scapa Flow, Orkney | U-47 |
| Galloping Ghost | 23 January 1945 | Namkwan Harbor, China | USS Barb |
| Red Count at Sunset | 24 May 1941 | Off Sicily | HMS Upholder |
| Stay Up and Fight | 12 July 1943 | Bay of Biscay | U-441 |
| The Whale in the Storm | 13 October 1942 | North Atlantic, south of Greenland | U-221 |

The missions follow real events. Some escorts, ship names, aircraft, and positions are not historical. They make the missions playable.

The Whale in the Storm is a night attack in heavy rain. The rain hides the ships from you, and it hides you from the escorts. Lightning shows all ships for a short moment, but the escorts also see your boat. The sea runs over the deck, so you cannot use the guns.

## Play the game on your computer

You need Node.js, a program that runs JavaScript outside the browser.

1. Open a terminal in this folder.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open `http://localhost:8123` in your browser.

## Put the game on a website

1. Run `npm run build`.
2. Copy all files from the `dist` folder to your web host.

The public game is at [sillent-killer.cardie.games](https://sillent-killer.cardie.games/). A push to this repository does not update that site. The owner copies the `dist` folder to the web server.

The game does not need a server program. It does not work if you open `index.html` directly from the disk, because browsers block script modules there.

## How to sink a ship

1. Find the ship on the sonar dial, the round green instrument. Sonar is a system that finds ships with sound. The top of the dial is your bow (the front of the boat). Each contact shows the direction of its bow.
2. Press `Tab` to release the mouse cursor. Click the contact on the dial. The boat turns to that direction.
3. Press `C` to go to periscope depth. The periscope rises.
4. Point the periscope at the ship and press `L` to lock it.
5. Hold the ship in view until the firing solution is high. The solution is the computed aim point.
6. Press `Space` to fire one torpedo. The next torpedo is available after 2.5 seconds.
7. Press `V` to dive deep. Press `N` for silent running, which decreases the noise of the boat.

## Two types of torpedo

Most boats carry two types of torpedo. Press `1` for the steam torpedo and `2` for the electric torpedo. The steam torpedo is fast and has a long range, but it leaves a trail of bubbles. By day, a ship can see the trail and turn away. The electric torpedo is slower and has a shorter range, but it leaves no trail.

Some torpedoes fail. A torpedo can hit the ship and not explode, explode too early, or run too deep below the ship.

## How to hide from the escorts

Escorts send a short sound, a ping, and listen for the echo from your boat. Do these steps when they attack:

1. Press `V` to dive deep.
2. Stay below the cold layer when the crew reports it. A cold layer is a depth where the water gets colder suddenly. It makes the echo weak.
3. Press `N` for silent running.
4. Press `J` to release a decoy, a cloud of bubbles that gives the same echo as a boat.
5. Steer away from the bubbles and decrease your speed.

Two escorts work together: one listens while the other attacks. When the propellers of an escort stop, stay silent. Its crew listens for your noise. Only the missions in deep water have a cold layer.

## Depth charges

A depth charge is a bomb that sinks and explodes at a set depth. You hear the propellers of the escort above you, then the splashes, then a silence, then the explosions. Near explosions break pipes and stop the lights. A crew member repairs each broken pipe with a hammer, but the enemy can hear the hammer. In silent running, the repair is slower and more water enters the boat.

## When a ship sinks

A ship that carries ammunition does not always explode at once. Small explosions run along her deck first, and then a large one breaks her. When a ship leans too far, the cargo on her deck slides into the sea. Under water, you see the wreck sink, and you hear the steel groan. Wood, crates, boats, and a thin film of oil stay on the sea for some minutes.

After your torpedo sinks a ship, the game can show the shot again in a short film. The mission stops during the film. Press any key to skip it. To stop all films, open the pause page and set "Shot replay" to off.

## The bridge

The bridge is the open platform on top of the tower. Lookouts stand there. A lookout points at each new ship or aircraft that he sees. The men crouch when shells fall near the boat. In a dive, they go one after the other through the hatch, the round door into the boat.

Gulls fly near the coast, and dolphins swim at the bow. Gunfire and explosions drive the animals away.

## Aircraft

Aircraft attack a boat on the surface in daylight. Do these steps when the crew reports an aircraft:

1. Press `K` to go to the flak gun, the small fast gun against aircraft. The view turns to the nearest aircraft.
2. Aim at the small ring in front of the aircraft.
3. Hold `Space` and fire in short bursts.
4. Press `R` to change the drum (the round magazine) when the aircraft goes away.

You can also press `V` to dive. The aircraft cannot find you in deep water.

## Damage and survivors

A hit can damage six systems, such as the engines or the pumps. One repair crew does one job at a time. Press `R` to select the first job.

Lifeboats appear after a ship sinks. To help the people, surface near them and decrease your speed to less than 3 knots.

## Controls

| Key | Action |
|---|---|
| `W` `S` | Increase or decrease the engine order |
| `A` `D` | Turn to port (left) or starboard (right) |
| `Q` `E` | Go 5 metres up or down |
| `X` `C` `V` | Surface, periscope depth, deep dive |
| `P` `B` `G` | Periscope, bridge, deck gun. At the deck gun, hold `Space` to fire after each reload |
| Mouse | Look around. Click the sea first |
| Wheel, right button | Zoom |
| `L` `F` `Space` | Lock the target, change the salvo (1, 2 or 4 torpedoes for each shot), fire |
| `1` `2` | Select the steam torpedo or the electric torpedo |
| `U` | Steer to the direction of your view |
| `N` | Silent running: less noise, slower repairs |
| `J` | Release a decoy |
| `K` | Flak gun. Hold `Space` to fire |
| `R` | Select the first repair. At the flak gun: change the drum |
| `O` | Outside camera. Press `O` again for the next view and `Esc` to go back |
| `M` | Chart |
| `T` | Faster time: ×2, ×4, ×8. Press `T` again at ×8 to go back to ×1 |
| `,` `.` | Slower or faster time |
| `Tab` | Release or capture the mouse cursor |
| `H` `Esc` | Help, pause |

## Folders

| Folder | Contents |
|---|---|
| `src/render` | Ocean, sky, weather, and lens |
| `src/models` | Ships, submarine, and control room |
| `src/fx` | Explosions, smoke, and fire |
| `src/sim` | Physics, weapons, and enemy decisions |
| `src/world` | Missions, coasts, and harbours |
| `src/ui` | Instruments, chart, and menus |
| `src/audio` | Sound and music |
| `assets` | Audio files: crew voices and boat sounds |
| `test` | Tests and one test page for each asset |

Run `npm test` for the simulation tests and the mission tests.

## Credits

The file `CREDITS.md` lists all sources and their licences. Some licences do not permit commercial use.

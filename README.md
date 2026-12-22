# Silent Killer

Silent Killer is a submarine game set in World War II. It runs in a web browser. You command one submarine in five missions from history. You must sink the target and stay hidden from the escorts (the warships that protect the target).

This is a non-commercial demo. Claude Opus 5.6 made it. All models, textures, and sounds come from code. The game does not contain image, model, or audio files.

**[Play the game](https://0xcardie.github.io/opus-5.6-submarine/)**

![The main menu with the five missions](docs/images/menu.jpg)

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

The missions follow real events. Some escorts, ship names, and positions are not historical. They make the missions playable.

## Play the game on your computer

You need Node.js, a program that runs JavaScript outside the browser.

1. Open a terminal in this folder.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open `http://localhost:8123` in your browser.

## Put the game on a website

1. Run `npm run build`.
2. Copy all files from the `dist` folder to your web host.

GitHub Pages, the free web host of GitHub, publishes the game from this repository. Each push to the `main` branch starts the tests, builds the game, and updates the site.

The game does not need a server program. It does not work if you open `index.html` directly from the disk, because browsers block script modules there.

## How to sink a ship

1. Find the ship on the sonar dial, the round green instrument. The top of the dial is your bow (the front of the boat). Each contact shows the direction of its bow.
2. Press `Tab` to release the mouse cursor. Click the contact on the dial. The boat turns to that direction.
3. Press `C` to go to periscope depth. The periscope rises.
4. Point the periscope at the ship and press `L` to lock it.
5. Hold the ship in view until the firing solution is high. The solution is the computed aim point.
6. Press `Space` to fire.
7. Press `V` to dive deep. Press `N` for silent running, which decreases the noise of the boat.

## Controls

| Key | Action |
|---|---|
| `W` `S` | Increase or decrease the engine order |
| `A` `D` | Turn to port (left) or starboard (right) |
| `Q` `E` | Go 5 metres up or down |
| `X` `C` `V` | Surface, periscope depth, deep dive |
| `P` `B` `G` | Periscope, bridge, deck gun |
| Mouse | Look around. Click the sea first |
| Wheel, right button | Zoom |
| `L` `F` `Space` | Lock the target, change the salvo (torpedoes for each shot), fire |
| `T` | Steer to the direction of your view |
| `N` | Silent running |
| `M` | Chart |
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
| `test` | Tests and one test page for each asset |

Run `npm test` for the simulation tests and the mission tests.

## Credits

The file `CREDITS.md` lists all sources and their licences. Some licences do not permit commercial use.

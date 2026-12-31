# The Bell

A 3D game of hide-and-seek and rescue for four players, in an old estate garden at blue hour.
One Seeker in a mask, three Hiders, and a bronze bell that sets everybody free.

## Play

```
npm install
npm start            # http://localhost:8080
```

- **Play alone, with bots**: the whole game runs in your browser.
- **Play with friends**: one person opens a garden and gets a four-letter name; the others type it in.
  Everyone needs to reach the same server (same Wi-Fi, or put it on any host that runs Node 20+;
  set `PORT`, and use HTTPS if it's public). Bots fill the empty places.

| | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Move / look | WASD / mouse | left thumb / right thumb | sticks |
| Run | Shift | push to the rim | full stick or right trigger |
| Crouch | C | arrow button | B |
| Door, bell rope | E (hold at the bell) | button | A or X |
| Tag | click | button | A |
| Giggle, call for help, or hum | Q | face button | Y |

## The rules that make it a game

- **Three of the four outer gardens are railed off each evening**, a different three each time. The whole
  estate is too big for four; this keeps people crossing paths.
- **Giggle** to tease the Seeker or draw them off. When the Seeker is very close a laugh rises by itself;
  keep still and you can hold it in for eight seconds or so.
- **Home** opens after 45 seconds. A Hider who has been out in the garden and touches the bell post uncaught
  wins a point, once a round, and everybody hears it.
- **The story**: each round ends with a map of where everyone went and the closest shaves.

## The website

Every push to `main` is tested, built and put on GitHub Pages by `.github/workflows/deploy.yml`:
https://picklepantss.github.io/the-bell-multiplayer-hide-and-seek-game/

```
npm run build                  # dist/, for any static host; stops if a file is missing
node tools/check-site.mjs      # plays dist/ in a browser under a sub-path (needs Playwright)
```

GitHub Pages only serves files, so that site is for playing with bots. To let friends meet there, run
`npm start` on a host with HTTPS and set the repository variable `BELL_SERVER` (Settings > Secrets and
variables > Actions > Variables) to its address, such as `wss://my-server.example/ws`.

## How it fits together

```
shared/   the game itself: rules, map plan, movement, line of sight, bots. No graphics.
server/   Node + ws. Runs shared/ and is the authority online.
client/   drawing, camera, sound, input, prediction, menus.
blender/  Python that builds, paints and bakes everything in assets/.
tools/    balance runs, map checks, screenshots.   tests/  the rules, and cheating.
```

`shared/garden.js` is the single plan of the garden. Collision, bots, line of sight **and** the Blender
build all read it, so what you see is what you bump into.

**What the authority decides.** Clients send wishes ("forward, running, hand out"). The server moves
everybody, limits how much time a client may spend, judges tags (reach, facing, line of sight, with up to
0.2 s of lag compensation), runs the rope and the score. It only tells a client about players their
*character* could see, so swinging the camera round a corner, or reading the traffic, shows nothing extra.

## Tuning

Every number is in `shared/config.js`: round length, speeds, tag reach, ring time, scatter time, hearing,
how many gardens are shut (`wingsShut`), when home opens and how fast a laugh rises.

```
npm test                                             # rules, cheating, a real 4-socket game
node tools/garden.mjs 12                             # is the garden helping? distances, exits, meetings, close shaves
node tools/analyse.mjs --map                         # is every place reachable? can the bell be camped?
node tools/playtest.mjs 12 5 seekerRun=4.8 roundTime=210   # 48 bot rounds, seed 5, two settings changed
node tools/online.mjs socket                         # two real browsers (needs Playwright)
```

## Rebuilding the art in Blender

`blender/garden.blend` and `blender/characters.blend` open in Blender 5. They are generated, so make
lasting changes in the scripts:

```
pip install bpy==5.0.1 pillow scipy numpy     # Python 3.11
node tools/export-map.mjs
python blender/textures.py        # painted textures
python blender/world.py --fast    # quick light bake; leave off --fast for the real one
python blender/characters.py      # the four children and the Moon Hare mask
```

three.js (MIT) and the Almendra typeface (OFL) are in `vendor/` with their licences. Everything else
was made for this game: no stock models, textures or recordings, and no AI-generated images.

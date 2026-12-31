// Every number worth arguing about after a playtest lives here.
export const CFG = {
  hideTime: 20,          // seconds of head start
  roundTime: 240,        // seconds of seeking
  roundEndTime: 15,      // pause between rounds, long enough for the story
  matchEndTime: 30,
  rounds: 4,             // everyone seeks once
  wingsShut: 3,          // how many of the four outer gardens are railed off each evening

  // metres per second
  walk: 2.3, run: 4.7, crouch: 1.35,
  seekerWalk: 2.5, seekerRun: 4.5,  seekerCrouch: 1.35,
  accel: 30, friction: 24, gravity: 15,

  radius: 0.28, standH: 1.36, crouchH: 0.78, step: 0.42,

  tagReach: 1.15,        // centre to centre
  tagArc: Math.cos(1.15),// generous: about 66 degrees either side
  tagCooldown: 0.65,
  tagPause: 1.2,         // the Seeker savours it (and everyone else runs)
  caughtTime: 1.5,       // leaves whirl, then the aviary
  ringTime: 1.1,         // seconds of pulling rope
  ringReach: 1.75,
  ringCooldown: 3,
  scatterTime: 4,        // freed players can't be tagged this long
  actReach: 1.5,
  rewindMax: 0.2,        // lag compensation ceiling, seconds

  // calling out, on purpose
  callCooldown: 1.3, hearGiggle: 17, hearRattle: 22, hearHum: 19,
  // and not on purpose: the Seeker is so close that a laugh starts to rise
  tickleReach: 4.2, tickleStill: 0.17, tickleMove: 0.5, tickleFade: 0.3, hearSnort: 6.5,

  homeAfter: 45,         // seconds of seeking before home opens
  homeAway: 11,          // you must have been at least this far from the bell this round
  homePoints: 1,         // for touching the bell post once home is open, once a round

  // how far a footstep carries, before the surface has its say
  hear: { crouch: 1.6, walk: 5, run: 16 },
  surface: { grass: 0.72, stone: 1, gravel: 1.25, wood: 1.15, leaves: 1.3, dirt: 0.8, puddle: 1.35 },
  hearDoor: 13, hearLand: 12, hearRustle: 5,
};

// Every number worth arguing about after a playtest lives here.
export const CFG = {
  hideTime: 20,          // seconds of head start
  roundTime: 240,        // seconds of seeking
  roundEndTime: 9,       // pause between rounds
  matchEndTime: 30,
  rounds: 4,             // everyone seeks once

  // metres per second
  walk: 2.3, run: 4.7, crouch: 1.35,
  seekerWalk: 2.5, seekerRun: 5.0, seekerCrouch: 1.35,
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

  // how far a footstep carries, before the surface has its say
  hear: { crouch: 1.6, walk: 5, run: 16 },
  surface: { grass: 0.72, stone: 1, gravel: 1.25, wood: 1.15, leaves: 1.3, dirt: 0.8, puddle: 1.35 },
  hearDoor: 13, hearLand: 12, hearRustle: 5,
};

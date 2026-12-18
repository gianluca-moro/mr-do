'use strict';
window.BB = window.BB || {};

BB.COLS = 13;
BB.ROWS = 11;

// Legend: '#' dirt, '=' tunnel, 'g' gem (buried), 'o' boulder, 'P' player start, 'N' beetle nest
BB.MAPS = [
  [
    '##gg##o###gg#',
    '##gg######gg#',
    '#o####=####o#',
    '######=######',
    'gg####=####gg',
    'gg====N====gg',
    '######=######',
    '#o####=###o##',
    '##gg##=##gg##',
    '##gg##=##gg##',
    '######P######',
  ],
  [
    '#o###gggg###o',
    '#####gggg####',
    'gg#########gg',
    'gg=========gg',
    '##=###=###=##',
    '##=o##N##o=##',
    '##=###=###=##',
    '##=========##',
    '#gg###=###gg#',
    '#gg###=###gg#',
    'o#####P#####o',
  ],
  [
    '####o###o####',
    '#gg#######gg#',
    '#gg###=###gg#',
    '######=######',
    'o#ggg#=#ggg#o',
    '##ggg=N=ggg##',
    '######=######',
    '#o####=####o#',
    '#####===#####',
    'gggg#=P=#gggg',
    'gggg#####gggg',
  ],
  [
    'gg####o####gg',
    'gg#o#####o#gg',
    '#############',
    '#gggg#=#gggg#',
    '######=######',
    '#o#===N===#o#',
    '######=######',
    '#gggg#=#gggg#',
    '######=######',
    'o##gg#=#gg##o',
    '###gg#P#gg###',
  ],
  [
    'gg###o###o#gg',
    'gg#########gg',
    '###=======###',
    '#o#=##g##=#o#',
    '###=#ggg#=###',
    'gg#===N===#gg',
    'gg###ggg###gg',
    '######g######',
    '#o#########o#',
    '##====P====##',
    'ggg#######ggg',
  ],
];

BB.PALETTES = [
  { dirt: ['#c9772f', '#a85a24', '#87431d', '#6a3318'], rim: '#3b1d0e', tunnel: '#1a0d08', floor: '#2a1710', gem: '#36e0ff', pebble: '#5e3a22' },
  { dirt: ['#d0643c', '#b04e30', '#8e3b27', '#6d2c1f'], rim: '#3d150d', tunnel: '#1c0906', floor: '#2d120c', gem: '#7dff6a', pebble: '#5a2418' },
  { dirt: ['#c9a24a', '#a8833a', '#86672d', '#664d22'], rim: '#3a2b10', tunnel: '#1a1307', floor: '#2b200e', gem: '#ff5ad1', pebble: '#5b4520' },
  { dirt: ['#6f7fb8', '#58679c', '#455280', '#343e63'], rim: '#1b2038', tunnel: '#0c0f1c', floor: '#161b2e', gem: '#ffd23a', pebble: '#2c3456' },
  { dirt: ['#9c6fc1', '#7f58a0', '#654481', '#4c3262'], rim: '#2a1a38', tunnel: '#130b1a', floor: '#21152b', gem: '#7dffc8', pebble: '#40295a' },
];
